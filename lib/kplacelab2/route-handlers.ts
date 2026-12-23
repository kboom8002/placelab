// lib/kplacelab2/route-handlers.ts
// KPlaceLab 2.0 내부 HTTP API 핵심 핸들러 (02_ARCHITECTURE.md)
// - 202 접수, 409 충돌/동결변경, 422 의미오류, 403 권한/의료/HOLD/테넌트 차단, 503 원장 장애
// - 장애 시 가상 성공 절대 금지.

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  CLIENT_ROLES,
  LAB_ROLES,
  OPS_ROLES,
  REVIEW_AND_DESK_ROLES,
} from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import { ApiAuthError, resolveKpl2Actor, type Kpl2ActorContext } from './api-auth';
import { getKpl2Store, StorePersistenceError, type FileKpl2Store, type Kpl2StoredStudy } from './store';
import {
  expandQuestionsToSlots,
  freezeStudyPlan,
  parseFieldCsv,
  parseIdentityCsv,
  parseQuestionsCsv,
  parseSkuCsv,
  StudyFreezeError,
  type StudyAudience,
  type StudyVertical,
} from './study-freeze';
import {
  cancelStudyRun,
  enqueueFrozenStudyRun,
  executeStudyRunWorker,
  ExecutionPolicyError,
  summarizeRunCounts,
  type WorkerProviderExecutor,
} from './execution-engine';
import { BlindReviewLedger, ReviewPolicyError, TemporalFactStore } from './facts-and-review';
import {
  applyDualSignOff,
  buildServerAllowlistedExport,
  ExportPolicyError,
  sealSnapshotFromLedger,
  type ExportAudience,
} from './exports';
import {
  buildBswReturnPackage,
  evaluatePrePostRemeasurement,
  RemeasurementPolicyError,
  retractAndSupersedeSnapshot,
} from './remeasurement';
import { buildOpsAlertsSummary, cloneRegionTemplate } from './ops-governance';
import { classifyMedicalScope, enforceMedicalPolicy, MedicalPolicyError } from '@/lib/governance/medical-policy';
import { OriginIsolationError } from './origin-guard';
import { isKaiRankingOutputUnlocked } from './rankings/scope-guard';
import { computeStratifiedRate, type Kpl2MetricId, type Kpl2Packet } from './stats-engine';

export interface HandlerRuntimeDeps {
  store?: FileKpl2Store;
  actorOverride?: Kpl2ActorContext | null;
  workerExecutor?: WorkerProviderExecutor;
}

const READ_ROLES = [
  ...LAB_ROLES,
  ...OPS_ROLES,
  ...CLIENT_ROLES,
  ...REVIEW_AND_DESK_ROLES,
];
const WRITE_ROLES = [
  ...LAB_ROLES,
  ...OPS_ROLES,
  'client_owner' as const,
  'client_editor' as const,
  ...REVIEW_AND_DESK_ROLES,
];

function handleError(err: unknown): NextResponse {
  if (err instanceof ApiAuthError) {
    return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof StorePersistenceError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: 503 });
  }
  if (err instanceof MedicalPolicyError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof StudyFreezeError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof ExecutionPolicyError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof ReviewPolicyError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof OriginIsolationError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: 403 });
  }
  if (err instanceof ExportPolicyError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof RemeasurementPolicyError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: 422 });
  }
  const msg = err instanceof Error ? err.message : 'Internal error';
  return NextResponse.json({ ok: false, error: msg }, { status: 422 });
}

function getStudyWithTenantGuard(
  store: FileKpl2Store,
  studyId: string,
  actor: Kpl2ActorContext
): Kpl2StoredStudy {
  const study = store.findStudyByIdAnyWorkspace(studyId);
  if (!study) {
    throw new StudyFreezeError('STUDY_NOT_FOUND', `연구(${studyId})를 찾을 수 없습니다`, 404);
  }
  if (!actor.isOps && study.workspaceId !== actor.workspaceId) {
    throw new ExportPolicyError(
      'CROSS_WORKSPACE_FORBIDDEN',
      `권한 밖 프로젝트(${studyId}) 조회가 차단되었습니다`,
      403
    );
  }
  return study;
}

export async function handleStudiesGet(req: NextRequest, deps?: HandlerRuntimeDeps) {
  try {
    const actor = await resolveKpl2Actor(req, READ_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const list = store.listStudiesForWorkspace(actor.workspaceId, actor.isOps).map((s) => ({
      workspaceId: s.workspaceId,
      studyId: s.studyId,
      title: s.title,
      vertical: s.vertical,
      audience: s.audience,
      origin: s.origin,
      region: s.region,
      ownerId: s.ownerId,
      latestRevision: s.versions.length > 0 ? s.versions[s.versions.length - 1].revision : 0,
      latestState: s.versions.length > 0 ? s.versions[s.versions.length - 1].state : 'DRAFT',
      questionsCount: s.questions.length,
      runsCount: s.runs.length,
      snapshotsCount: s.snapshots.length,
      updatedAt: s.updatedAt,
    }));
    return NextResponse.json({ ok: true, workspaceId: actor.workspaceId, studies: list });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudiesPost(req: NextRequest, deps?: HandlerRuntimeDeps) {
  try {
    const actor = await resolveKpl2Actor(req, WRITE_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const body = await req.json();

    const vertical = body?.vertical as StudyVertical;
    const audience = body?.audience as StudyAudience;
    const origin = (body?.origin ?? 'live') as Kpl2StoredStudy['origin'];
    if (!['A_STAR', 'B_BEAUTY', 'C_PLACE', 'M_MEDICAL'].includes(vertical)) {
      throw new StudyFreezeError('INVALID_VERTICAL', `지원하지 않는 업종: ${vertical}`, 422);
    }

    const title = String(body?.title ?? '').trim();
    if (!title) {
      throw new StudyFreezeError('MISSING_TITLE', '연구 제목이 필요합니다', 422);
    }

    // M01 조기 차단: 의료 분류 시 audience=medical_private 필수
    const medClass = classifyMedicalScope({ vertical, entityName: title });
    if (medClass !== 'non_medical' && audience !== 'medical_private') {
      enforceMedicalPolicy({
        classification: medClass,
        audience,
        action: 'private_quality_audit',
      });
    }

    const studyId =
      String(body?.studyId ?? '').trim() ||
      `kpl2-${vertical.toLowerCase()}-${Date.now()}`;
    const workspaceId = actor.isOps && body?.workspaceId ? String(body.workspaceId) : actor.workspaceId;

    const existing = store.getStudy(workspaceId, studyId);
    if (existing) {
      throw new StudyFreezeError('STUDY_ALREADY_EXISTS', `동일 studyId(${studyId})가 이미 존재합니다`, 409);
    }

    const questions = body?.questionsCsv ? parseQuestionsCsv(String(body.questionsCsv)) : [];
    const identities = body?.identityCsv ? parseIdentityCsv(String(body.identityCsv)) : [];
    const skus = body?.skuCsv ? parseSkuCsv(String(body.skuCsv)) : [];
    const fieldFacts = body?.fieldCsv ? parseFieldCsv(String(body.fieldCsv)) : [];

    const now = new Date().toISOString();
    const study: Kpl2StoredStudy = {
      workspaceId,
      studyId,
      title,
      vertical,
      audience,
      origin,
      region: String(body?.region ?? 'KR'),
      ownerId: actor.userId,
      budgetLimitUsd: Number(body?.budgetLimitUsd ?? 10),
      currency: body?.currency === 'KRW' ? 'KRW' : 'USD',
      pricingVersion: String(body?.pricingVersion ?? 'KPL2-PRICE-2026-12'),
      preregHash:
        String(body?.preregHash ?? '') ||
        crypto.createHash('sha256').update(`prereg:${studyId}`).digest('hex'),
      policyHash:
        String(body?.policyHash ?? '') ||
        crypto.createHash('sha256').update(`policy:${vertical}:${audience}`).digest('hex'),
      targetDifferencePp:
        typeof body?.targetDifferencePp === 'number' ? body.targetDifferencePp : null,
      questions,
      identities,
      skus,
      fieldFacts,
      medicalApproval: body?.medicalApproval ?? null,
      versions: [],
      runs: [],
      facts: [],
      reviewItems: [],
      snapshots: [],
      createdAt: now,
      updatedAt: now,
    };

    store.saveStudy(study);
    return NextResponse.json({ ok: true, study }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyDetailGet(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, READ_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);
    // 비권한자에게 기대값(expectedAnswerKey) 노출 차단 (P06)
    const sanitizedReviews = study.reviewItems.map((item) => {
      if (actor.roles.includes('rater_independent') && item.finalStatus !== 'resolved') {
        const { expectedAnswerKey: _omit, rater2: _r2, ...rest } = item;
        return rest;
      }
      return item;
    });
    return NextResponse.json({
      ok: true,
      study: {
        ...study,
        reviewItems: sanitizedReviews,
      },
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyFreezePost(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, WRITE_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);
    const body = await req.json();

    if (body?.questionsCsv) {
      study.questions = parseQuestionsCsv(String(body.questionsCsv));
    }
    if (body?.identityCsv) {
      study.identities = parseIdentityCsv(String(body.identityCsv));
    }
    if (body?.skuCsv) {
      study.skus = parseSkuCsv(String(body.skuCsv));
    }
    if (body?.fieldCsv) {
      study.fieldFacts = parseFieldCsv(String(body.fieldCsv));
    }
    if (body?.medicalApproval) {
      study.medicalApproval = body.medicalApproval;
    }

    const services = Array.isArray(body?.services) && body.services.length > 0
      ? body.services
      : [{ surface: 'api_websearch', model: 'mock-replay' }];
    const repeats = Number(body?.repeats ?? 1);
    const windowStr = String(body?.window ?? '2026-12-18T00:00Z/2026-12-18T23:59Z');
    const searchPolicy = String(body?.searchPolicy ?? 'default');

    const slots =
      Array.isArray(body?.slots) && body.slots.length > 0
        ? body.slots
        : expandQuestionsToSlots({
            studyId: study.studyId,
            questions: study.questions,
            services,
            searchPolicy,
            window: windowStr,
            repeats,
          });

    const frozen = freezeStudyPlan(
      {
        workspaceId: study.workspaceId,
        studyId: study.studyId,
        title: study.title,
        vertical: study.vertical,
        audience: study.audience,
        origin: study.origin,
        region: study.region,
        ownerId: study.ownerId,
        periodStart: String(body?.periodStart ?? '2026-12-18'),
        periodEnd: String(body?.periodEnd ?? '2026-12-25'),
        markets: Array.isArray(body?.markets) ? body.markets : ['KR'],
        services,
        searchPolicy,
        budgetLimitUsd: Number(body?.budgetLimitUsd ?? study.budgetLimitUsd),
        currency: study.currency,
        pricingVersion: study.pricingVersion,
        targetDifferencePp: study.targetDifferencePp,
        judgingPolicyVersion: String(body?.judgingPolicyVersion ?? 'KPL2-JUDGE-1.0'),
        preregHash: study.preregHash,
        policyHash: study.policyHash,
        approvedPanelRefs: body?.approvedPanelRefs,
        requiredPanelRefs: body?.requiredPanelRefs,
        knownEntityRefs: body?.knownEntityRefs,
        medicalApproval: study.medicalApproval,
        slots,
      },
      study.versions
    );

    if (!frozen.idempotentReplay) {
      study.versions.push(frozen);
    }
    store.saveStudy(study);

    return NextResponse.json(
      {
        ok: true,
        revision: frozen.revision,
        planSHA: frozen.planSHA,
        state: frozen.state,
        idempotentReplay: frozen.idempotentReplay,
        slotsCount: frozen.input.slots.length,
      },
      { status: frozen.idempotentReplay ? 200 : 201 }
    );
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyRunsPost(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, WRITE_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);
    const db = store.readAll();
    const body = await req.json();

    const planSHA = String(body?.planSHA ?? '').trim();
    const idempotencyKey =
      (req.headers.get('idempotency-key') ?? String(body?.idempotencyKey ?? '')).trim();
    const action = String(body?.action ?? 'enqueue');

    if (!planSHA || !idempotencyKey) {
      throw new StudyFreezeError(
        'MISSING_PLAN_SHA_OR_IDEMPOTENCY_KEY',
        '실행 접수는 승인된 planSHA와 Idempotency-Key가 모두 필요합니다 (02_ARCHITECTURE.md)',
        422
      );
    }

    const frozen = study.versions.find((v) => v.planSHA === planSHA);
    if (!frozen) {
      throw new StudyFreezeError(
        'PLAN_SHA_NOT_FOUND',
        `동결된 계획(${planSHA})을 찾을 수 없습니다`,
        409
      );
    }

    if (action === 'cancel') {
      const targetRun = study.runs.find((r) => r.runId === String(body?.runId ?? ''));
      if (!targetRun) {
        throw new ExecutionPolicyError('RUN_NOT_FOUND', '취소할 실행을 찾을 수 없습니다', 404);
      }
      const cancelled = cancelStudyRun(targetRun);
      const idx = study.runs.findIndex((r) => r.runId === targetRun.runId);
      study.runs[idx] = cancelled;
      store.saveStudy(study);
      return NextResponse.json({
        ok: true,
        runId: cancelled.runId,
        state: cancelled.state,
        summary: summarizeRunCounts(cancelled),
      });
    }

    const enqueued = enqueueFrozenStudyRun({
      frozen,
      idempotencyKey,
      existingRuns: study.runs,
      killSwitchEnabled: db.killSwitch.dispatchEnabled,
    });

    if (enqueued.httpStatus === 202 && !study.runs.some((r) => r.runId === enqueued.run.runId)) {
      study.runs.push(enqueued.run);
      store.saveStudy(study);
    }

    if (action === 'enqueue') {
      // 202 접수와 완료를 엄격히 분리: 즉시 완료를 위장하지 않음
      return NextResponse.json(
        {
          ok: true,
          runId: enqueued.run.runId,
          state: enqueued.run.state,
          summary: summarizeRunCounts(enqueued.run),
        },
        { status: enqueued.httpStatus }
      );
    }

    if (action === 'execute_offline_replay' || action === 'resume') {
      // 오프라인 대역(replay) 실행 (실제 외부 유료 API 호출 금지)
      if (frozen.input.origin === 'live' && !deps?.workerExecutor) {
        throw new ExecutionPolicyError(
          'LIVE_EXECUTION_BLOCKED_NO_APPROVAL',
          '실측(live) 외부 유료 호출은 승인된 키·한도·대상이 있는 비공개 환경에서만 허용됩니다 (BLOCKED)',
          403
        );
      }
      const targetRun =
        action === 'resume' && body?.runId
          ? study.runs.find((r) => r.runId === String(body.runId)) ?? enqueued.run
          : enqueued.run;

      const defaultReplayExecutor: WorkerProviderExecutor = async ({ slot }) => {
        const mockEvidence = JSON.stringify({
          slotId: slot.slotId,
          origin: 'replay',
          text: `[REPLAY-MOCK] ${slot.question}`,
          ts: new Date().toISOString(),
        });
        return {
          httpStatus: 200,
          terminal: 'answer',
          returnedModel: slot.requestedModel,
          searchUsed: 'used',
          evidenceRef: `replay://${study.studyId}/${slot.slotId}`,
          evidenceBytes: mockEvidence,
          costUsd: 0.005,
        };
      };

      const executed = await executeStudyRunWorker({
        run: targetRun,
        pricingVersion: frozen.input.pricingVersion,
        executor: deps?.workerExecutor ?? defaultReplayExecutor,
        onlyFailedOrUnattempted: action === 'resume',
        killSwitchCheck: () => store.readAll().killSwitch.dispatchEnabled,
      });

      const idx = study.runs.findIndex((r) => r.runId === executed.runId);
      if (idx >= 0) study.runs[idx] = executed;
      else study.runs.push(executed);

      // 판독 대기 항목 자동 생성 (답변자/저작자와 분리)
      const defaultMetricId =
        study.vertical === 'A_STAR'
          ? 'A02'
          : study.vertical === 'B_BEAUTY'
            ? 'B01'
            : study.vertical === 'C_PLACE'
              ? 'C01'
              : 'M01';
      for (const s of executed.slots) {
        if (s.adoptedAttemptNo !== null && !study.reviewItems.some((ri) => ri.slotId === s.slotId)) {
          study.reviewItems.push({
            itemKey: `${s.slotId}::${s.adoptedAttemptNo}::${defaultMetricId}::TARGET`,
            slotId: s.slotId,
            attemptNo: s.adoptedAttemptNo,
            metricId: defaultMetricId,
            entityId: 'TARGET',
            questionAuthorId: study.ownerId,
            evidenceSpan: `[MASKED_SPAN:${s.slotId}:a${s.adoptedAttemptNo}]`,
            expectedAnswerKey: { expected: 'canonical_match_required' },
            factExpired: false,
            factContradicted: false,
            finalStatus: 'open',
            finalOutcome: 'pending',
          });
        }
      }

      store.saveStudy(study);
      return NextResponse.json(
        {
          ok: true,
          runId: executed.runId,
          state: executed.state,
          summary: summarizeRunCounts(executed),
        },
        { status: 200 }
      );
    }

    throw new ExecutionPolicyError('UNSUPPORTED_RUN_ACTION', `미지원 action: ${action}`, 422);
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyRunStatusGet(
  req: NextRequest,
  studyId: string,
  runId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, READ_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);
    const run = study.runs.find((r) => r.runId === runId);
    if (!run) {
      throw new ExecutionPolicyError('RUN_NOT_FOUND', `실행(${runId})을 찾을 수 없습니다`, 404);
    }
    return NextResponse.json({
      ok: true,
      runId: run.runId,
      studyId: run.studyId,
      revision: run.revision,
      origin: run.origin,
      state: run.state,
      summary: summarizeRunCounts(run),
      slots: run.slots.map((s) => ({
        slotId: s.slotId,
        language: s.language,
        market: s.market,
        requestedModel: s.requestedModel,
        status: s.status,
        adoptedAttemptNo: s.adoptedAttemptNo,
        unattemptedReason: s.unattemptedReason,
      })),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyReviewGet(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, READ_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);

    const ledger = new BlindReviewLedger();
    for (const item of study.reviewItems) {
      const registered = ledger.registerItem({
        slotId: item.slotId,
        attemptNo: item.attemptNo,
        metricId: item.metricId,
        entityId: item.entityId,
        questionAuthorId: item.questionAuthorId,
        evidenceSpan: item.evidenceSpan,
        expectedAnswerKey: item.expectedAnswerKey,
        factExpired: item.factExpired,
        factContradicted: item.factContradicted,
      });
      registered.rater1 = item.rater1;
      registered.rater2 = item.rater2;
      registered.adjudication = item.adjudication;
      registered.finalStatus = item.finalStatus;
      registered.finalOutcome = item.finalOutcome;
    }

    const requestExpected = req.nextUrl.searchParams.get('includeExpected') === '1';
    const requestOther = req.nextUrl.searchParams.get('includeOtherRater') === '1';
    const roleParam = req.nextUrl.searchParams.get('asRole') as
      | 'rater_1'
      | 'rater_2'
      | 'adjudicator'
      | null;

    if (roleParam && (requestExpected || requestOther) && study.reviewItems.length > 0) {
      ledger.readForReviewer({
        itemKey: study.reviewItems[0].itemKey,
        actorId: actor.userId,
        actorRole: roleParam,
        requestExpectedAnswer: requestExpected,
        requestOtherRater: requestOther,
      });
    }

    const sanitized = study.reviewItems.map((it) => {
      if (roleParam === 'rater_1' && !it.rater1) {
        return {
          itemKey: it.itemKey,
          slotId: it.slotId,
          metricId: it.metricId,
          evidenceSpan: it.evidenceSpan,
          finalStatus: it.finalStatus,
        };
      }
      return it;
    });

    return NextResponse.json({
      ok: true,
      items: sanitized,
      performance: ledger.computeReviewPerformance(),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyReviewPost(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, WRITE_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);
    const body = await req.json();

    if (body?.action === 'withdraw_fact') {
      const factStore = new TemporalFactStore();
      for (const f of study.facts) factStore.addFact(f);
      const res = factStore.withdrawFact(String(body.factId), String(body.reason ?? 'withdrawn'));
      study.facts = study.facts.map((f) =>
        f.factId === body.factId
          ? { ...f, withdrawnAt: new Date().toISOString(), withdrawReason: String(body.reason ?? 'withdrawn') }
          : f
      );
      store.saveStudy(study);
      return NextResponse.json({ ok: true, withdrawal: res });
    }

    const itemKey = String(body?.itemKey ?? '');
    const target = study.reviewItems.find((i) => i.itemKey === itemKey);
    if (!target) {
      throw new ReviewPolicyError('REVIEW_ITEM_NOT_FOUND', `검수 항목(${itemKey}) 없음`, 404);
    }

    const ledger = new BlindReviewLedger();
    const reg = ledger.registerItem({
      slotId: target.slotId,
      attemptNo: target.attemptNo,
      metricId: target.metricId,
      entityId: target.entityId,
      questionAuthorId: target.questionAuthorId,
      evidenceSpan: target.evidenceSpan,
      expectedAnswerKey: target.expectedAnswerKey,
      factExpired: target.factExpired,
      factContradicted: target.factContradicted,
    });
    reg.rater1 = target.rater1;
    reg.rater2 = target.rater2;
    reg.adjudication = target.adjudication;
    reg.finalStatus = target.finalStatus;
    reg.finalOutcome = target.finalOutcome;

    const updated = ledger.submitVerdict({
      itemKey,
      actorId: actor.userId,
      role: body.role,
      outcome: body.outcome,
      rationale: String(body.rationale ?? ''),
      reviewRef: body.reviewRef,
    });

    const idx = study.reviewItems.findIndex((i) => i.itemKey === itemKey);
    study.reviewItems[idx] = updated;
    store.saveStudy(study);

    return NextResponse.json({
      ok: true,
      item: updated,
      performance: ledger.computeReviewPerformance(),
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyExportsPost(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, WRITE_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const db = store.readAll();
    if (!db.killSwitch.exportEnabled) {
      throw new ExportPolicyError('KILL_SWITCH_EXPORT_DISABLED', '운영 중단 플래그로 신규 내보내기가 정지되었습니다 (P10)', 403);
    }
    const study = getStudyWithTenantGuard(store, studyId, actor);
    const body = await req.json();

    const latestVersion = study.versions[study.versions.length - 1];
    if (!latestVersion) {
      throw new StudyFreezeError('NO_FROZEN_VERSION', '먼저 연구 계획을 동결해야 합니다', 409);
    }

    const latestRun = study.runs[study.runs.length - 1];
    const planned = latestVersion.input.slots.length;
    const validSlots = latestRun ? latestRun.slots.filter((s) => s.adoptedAttemptNo !== null) : [];

    const passCount = study.reviewItems.filter((i) => i.finalOutcome === 'pass').length;
    const failCount = study.reviewItems.filter((i) => i.finalOutcome === 'fail').length;
    const pendingCount = Math.max(0, validSlots.length - passCount - failCount);

    const rateCalc = computeStratifiedRate({
      families: latestVersion.input.slots.map((s) => {
        const rev = study.reviewItems.find((i) => i.slotId === s.slotId);
        const out =
          rev?.finalOutcome === 'pass'
            ? 'success'
            : rev?.finalOutcome === 'fail'
              ? 'failed'
              : 'unknown';
        return {
          stratum: s.stratum,
          familyId: s.family,
          plannedCount: 1,
          outcomes: [out],
        };
      }),
    });

    const metricId: Kpl2MetricId =
      study.vertical === 'A_STAR'
        ? 'A02'
        : study.vertical === 'B_BEAUTY'
          ? 'B01'
          : study.vertical === 'C_PLACE'
            ? 'C01'
            : 'M01';

    const packet: Kpl2Packet = {
      version: 'KPL2-1',
      study: study.studyId,
      planSHA: latestVersion.planSHA,
      revision: String(latestVersion.revision),
      origin: study.origin,
      audience: study.origin !== 'live' ? 'audit' : study.audience,
      metric: metricId,
      cell: `all/${study.region}`,
      planned,
      valid: validSlots.length,
      unknown: pendingCount,
      ineligible: 0,
      success: passCount,
      failed: failCount,
      estimate: passCount + failCount === 0 ? null : rateCalc.standardizedEstimate,
      unit: 'fraction',
      interval: null,
      evidence: validSlots.map((s) => `slot:${s.slotId}:a${s.adoptedAttemptNo}`),
      decision: 'HOLD',
      reasons: [
        ...(study.origin !== 'live' ? [`NON_LIVE_${study.origin.toUpperCase()}`] : []),
        ...(validSlots.length === 0 ? ['NO_VALID_OBSERVATIONS'] : []),
        ...(pendingCount > 0 ? ['PENDING_REVIEW'] : []),
      ],
    };
    if (packet.reasons.length === 0) packet.reasons.push('AWAITING_HUMAN_SIGNOFF');

    const snapshot = sealSnapshotFromLedger({
      snapshotId: `snap_${study.studyId}_r${latestVersion.revision}_${Date.now()}`,
      workspaceId: study.workspaceId,
      studyId: study.studyId,
      revision: latestVersion.revision,
      vertical: study.vertical,
      origin: study.origin,
      audience: study.audience,
      codeVersion: 'kplacelab-2.0',
      estimator: 'KPL2-STATS-1.0',
      packets: [packet],
      recalculatedLedger: [
        {
          metric: packet.metric,
          cell: packet.cell,
          planned: packet.planned,
          valid: packet.valid,
          success: packet.success,
          failed: packet.failed,
          unknown: packet.unknown,
          ineligible: packet.ineligible,
          estimate: packet.estimate,
          evidenceRefs: packet.evidence,
        },
      ],
      holdReasons: packet.reasons,
      publicEvidenceRefs: packet.evidence,
      internalAuditRefs: latestRun ? latestRun.attempts.map((a) => a.deliveryId) : [],
    });

    study.snapshots.push(snapshot);
    store.saveStudy(study);

    const requestedAudience = (body?.exportAudience ?? 'audit') as ExportAudience;
    const exported = buildServerAllowlistedExport({
      snapshot,
      audience: requestedAudience,
      actorWorkspaceId: actor.workspaceId,
      actorRoles: actor.roles,
    });

    return NextResponse.json({ ok: true, snapshot, export: exported }, { status: 201 });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyExportsGet(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, READ_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);

    const audience = (req.nextUrl.searchParams.get('audience') ?? 'audit') as ExportAudience;
    const snapshotId = req.nextUrl.searchParams.get('snapshotId');
    const snapshot = snapshotId
      ? study.snapshots.find((s) => s.snapshotId === snapshotId)
      : study.snapshots[study.snapshots.length - 1];

    if (!snapshot) {
      throw new ExportPolicyError('SNAPSHOT_NOT_FOUND', '봉인된 스냅샷이 없습니다', 404);
    }

    const exported = buildServerAllowlistedExport({
      snapshot,
      audience,
      actorWorkspaceId: actor.workspaceId,
      actorRoles: actor.roles,
    });
    return NextResponse.json({ ok: true, export: exported });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleStudyRemeasurePost(
  req: NextRequest,
  studyId: string,
  deps?: HandlerRuntimeDeps
) {
  try {
    const actor = await resolveKpl2Actor(req, WRITE_ROLES, deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const study = getStudyWithTenantGuard(store, studyId, actor);
    const body = await req.json();
    const mode = String(body?.mode ?? 'did');

    if (mode === 'clone_region') {
      const cloned = cloneRegionTemplate({
        sourceStudyId: study.studyId,
        newWorkspaceId: study.workspaceId,
        newStudyId: String(body?.newStudyId ?? `${study.studyId}-clone-${Date.now()}`),
        targetRegion: String(body?.targetRegion ?? 'BUSAN'),
        strata: Array.from(new Set(study.questions.map((q) => q.stratum))),
        questionTemplates: study.questions.map((q) => q.question),
        fieldSchemaKeys: Array.from(new Set(study.fieldFacts.map((f) => f.claim))),
      });
      const db = store.readAll();
      db.clonedTemplates.push(cloned);
      store.writeAll(db);
      return NextResponse.json({ ok: true, cloned }, { status: 201 });
    }

    if (mode === 'bsw_return') {
      const pkg = buildBswReturnPackage({
        studyId: study.studyId,
        workspaceId: study.workspaceId,
        targetPool: body?.targetPool ?? 'client_improvement_only',
        clientQuestionIds: body?.clientQuestionIds ?? [],
        errorCauses: body?.errorCauses ?? [],
        followupTasks: body?.followupTasks ?? [],
        controlCohortRefs: body?.controlCohortRefs ?? [],
      });
      return NextResponse.json({ ok: true, bswReturnPackage: pkg });
    }

    if (mode === 'retract_snapshot') {
      const snap = study.snapshots.find((s) => s.snapshotId === String(body?.snapshotId ?? ''));
      if (!snap) throw new ExportPolicyError('SNAPSHOT_NOT_FOUND', '대상 스냅샷 없음', 404);
      const res = retractAndSupersedeSnapshot({
        oldSnapshot: snap,
        newSnapshotId: String(body?.newSnapshotId ?? `${snap.snapshotId}-corr`),
        reason: String(body?.reason ?? 'source_withdrawn'),
      });
      const idx = study.snapshots.findIndex((s) => s.snapshotId === snap.snapshotId);
      study.snapshots[idx] = res.oldSnapshotUpdated;
      store.saveStudy(study);
      return NextResponse.json({ ok: true, retraction: res });
    }

    const did = evaluatePrePostRemeasurement({
      prePanelKeys: body?.prePanelKeys ?? [],
      postPanelKeys: body?.postPanelKeys ?? [],
      preTreatedRate: Number(body?.preTreatedRate ?? 0),
      postTreatedRate: Number(body?.postTreatedRate ?? 0),
      preControlRate: Number(body?.preControlRate ?? 0),
      postControlRate: Number(body?.postControlRate ?? 0),
      preTrendTreatedDelta: body?.preTrendTreatedDelta,
      preTrendControlDelta: body?.preTrendControlDelta,
      interventionStartIso: String(body?.interventionStartIso ?? '2026-12-01T00:00:00Z'),
      interventionEndIso: String(body?.interventionEndIso ?? '2026-12-15T00:00:00Z'),
      confounders: body?.confounders ?? [],
      indexingLagHours: Number(body?.indexingLagHours ?? 0),
      proposedNarrative: body?.proposedNarrative,
    });
    return NextResponse.json({ ok: true, remeasurement: did });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleOpsKpl2Get(req: NextRequest, deps?: HandlerRuntimeDeps) {
  try {
    const actor = await resolveKpl2Actor(req, [...OPS_ROLES], deps?.actorOverride);
    const store = deps?.store ?? getKpl2Store();
    const db = store.readAll();
    const allStudies = Object.values(db.studies);
    const runs = allStudies.flatMap((s) => s.runs);
    const facts = allStudies.flatMap((s) => s.facts);
    return NextResponse.json({
      ok: true,
      actor: actor.userId,
      killSwitch: db.killSwitch,
      alerts: buildOpsAlertsSummary({ runs, facts }),
      studiesCount: allStudies.length,
    });
  } catch (err) {
    return handleError(err);
  }
}

export async function handleOpsKpl2Patch(req: NextRequest, deps?: HandlerRuntimeDeps) {
  try {
    const actor = await resolveKpl2Actor(
      req,
      [...OPS_WRITE_ROLES, 'desk_reviewer'],
      deps?.actorOverride
    );
    const store = deps?.store ?? getKpl2Store();
    const db = store.readAll();
    const body = await req.json();

    if (body?.action === 'kill_switch') {
      if (body.dispatchEnabled !== undefined) {
        db.killSwitch.dispatchEnabled = Boolean(body.dispatchEnabled);
      }
      if (body.exportEnabled !== undefined) {
        db.killSwitch.exportEnabled = Boolean(body.exportEnabled);
      }
      db.killSwitch.updatedBy = actor.userId;
      db.killSwitch.updatedAt = new Date().toISOString();
      store.writeAll(db);
      return NextResponse.json({ ok: true, killSwitch: db.killSwitch });
    }

    if (body?.action === 'sign_off') {
      const study = getStudyWithTenantGuard(store, String(body.studyId), actor);
      const snapIdx = study.snapshots.findIndex((s) => s.snapshotId === String(body.snapshotId));
      if (snapIdx < 0) throw new ExportPolicyError('SNAPSHOT_NOT_FOUND', '대상 스냅샷 없음', 404);
      const updated = applyDualSignOff({
        snapshot: study.snapshots[snapIdx],
        actorId: actor.userId,
        actorRoles: actor.roles,
        signOffAs: body.signOffAs,
        targetDecision: body.targetDecision,
        rankingPolicyApproved: Boolean(body.rankingPolicyApproved) && isKaiRankingOutputUnlocked(),
      });
      study.snapshots[snapIdx] = updated;
      store.saveStudy(study);
      return NextResponse.json({ ok: true, snapshot: updated });
    }

    throw new ExportPolicyError('UNSUPPORTED_OPS_ACTION', `미지원 ops action`, 422);
  } catch (err) {
    return handleError(err);
  }
}
