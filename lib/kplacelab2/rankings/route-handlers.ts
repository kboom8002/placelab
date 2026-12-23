// lib/kplacelab2/rankings/route-handlers.ts
// KRWP01 HTTP 핸들러 (route.ts 는 HTTP 메서드만 export)

import crypto from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, parseAppRoles, type AppRole } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import { consumeRateLimit, extractTrustedClientIp } from '@/lib/security/rate-limit';
import { authenticateServiceCaller, ServiceAuthError } from '@/lib/security/service-caller-auth';
import { createClient } from '@/lib/supabase/server';
import {
  AI_PERCEPTION_PROFILE_CONSUMERS,
  validateAiPerceptionProfileV11,
} from './ai-perception-profile';
import { assertCustomerReadAllowed } from './approval-gate';
import { calculateRankingChartWithEvents } from './chart-engine';
import { receiveSharedContractV11Record } from './contract-v1-1-adapter';
import { fileRankingCorrection, resolveRankingCorrection } from './corrections-ledger';
import {
  buildPublicInputsManifest,
  guardPublicRankingFileGeneration,
} from './inputs-manifest';
import {
  buildGate0DecisionTable,
  buildGate0ReadyOpsEvent,
  getJanPilotReadinessChecklist,
  planDiagnosticPilotSlots,
  planJanPilotRankingSlots,
  type Gate0AreaMetricInput,
} from './jan-pilot';
import {
  buildNewcomerChart,
  evaluateNewcomer8WeekProof,
  type NewcomerPairSnapshotInput,
} from './newcomer-proof';
import { recordPrenoticeReplyAsCorrection } from './prenotice';
import { generatePublicChartExportBundle } from './public-export';
import { getQuestionBankCutoverConfig } from './question-bank-cutover';
import { isKaiRankingOutputUnlocked } from './scope-guard';
import { planSlotsForParcelSet, type RankingEngineTarget } from './slot-planner';
import { computeGate0Stability, type QuestionFlipCandidate } from './stability-gate';
import { createSupabaseRankingStore, type RankingLedgerStore } from './store';
import {
  AgencyAccessForbiddenError,
  AiPerceptionProfileSchemaError,
  ApprovalTokenError,
  CertificationOrAwardForbiddenError,
  CompositeScoreForbiddenError,
  ConsumerNotAllowedError,
  CustomerReadForbiddenError,
  FreezeConflictError,
  IncompleteChartMetadataError,
  JanPilotPlanError,
  KAI_RANKING_KINDS,
  LegacyQuestionPathReadOnlyError,
  MinorIndividualRankingForbiddenError,
  NewcomerProofError,
  OpsEventSchemaError,
  ParcelSetSchemaError,
  PrenoticeMissingError,
  ProhibitedRankingTopicError,
  PublicInputContaminationError,
  PublicScopeLeakError,
  RankingPolicyLockedError,
  RevisionMismatchError,
  TruthJudgmentForbiddenError,
  type BrandCitationDomainSummary,
  type CalculatedChartRecord,
  type ChartMetricObservation,
  type ControlTowerPublicKeyInput,
  type KaiRankingKind,
  type NewcomerChartCandidate,
  type PrenoticeRecord,
  type PublicChartMetadata,
  type QuestionBankCutoverConfig,
  type RankingParcelSetRecord,
  type SponsorBlockInput,
} from './types';

export interface RankingsHandlerDeps {
  store?: RankingLedgerStore;
  rolesOverride?: readonly AppRole[];
  skipAuthForTest?: boolean;
  skipRateLimitForTest?: boolean;
  policyOverride?: boolean;
  approvalPublicKeys?: ControlTowerPublicKeyInput | null;
}

function mapRankingsError(err: unknown): NextResponse {
  if (err instanceof ServiceAuthError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof ConsumerNotAllowedError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof RankingPolicyLockedError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof FreezeConflictError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof ApprovalTokenError) {
    return NextResponse.json(
      { ok: false, code: err.code, violationCode: err.violationCode, error: err.message },
      { status: err.statusCode }
    );
  }
  if (err instanceof CustomerReadForbiddenError || err instanceof AgencyAccessForbiddenError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof LegacyQuestionPathReadOnlyError) {
    return NextResponse.json(
      { ok: false, code: err.code, reason: err.reason, error: err.message },
      { status: err.statusCode }
    );
  }
  if (
    err instanceof ParcelSetSchemaError ||
    err instanceof RevisionMismatchError ||
    err instanceof PublicScopeLeakError ||
    err instanceof CompositeScoreForbiddenError ||
    err instanceof ProhibitedRankingTopicError ||
    err instanceof IncompleteChartMetadataError ||
    err instanceof OpsEventSchemaError ||
    err instanceof MinorIndividualRankingForbiddenError ||
    err instanceof TruthJudgmentForbiddenError ||
    err instanceof PrenoticeMissingError ||
    err instanceof CertificationOrAwardForbiddenError ||
    err instanceof JanPilotPlanError ||
    err instanceof NewcomerProofError ||
    err instanceof AiPerceptionProfileSchemaError
  ) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof PublicInputContaminationError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  const msg = err instanceof Error ? err.message : 'rankings request failed';
  return NextResponse.json({ ok: false, error: msg }, { status: 422 });
}

export async function handleV1RankingsIngestPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const isNonProd = process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production';

  try {
    const ip = extractTrustedClientIp(req);
    if (!(deps?.skipRateLimitForTest && isNonProd)) {
      const rl = await consumeRateLimit({
        scope: 'v1_rankings_ingest',
        subject: ip,
        maxHits: 60,
        windowSec: 600,
      });
      if (!rl.allowed) {
        return NextResponse.json({ ok: false, error: 'Rate limit exceeded' }, { status: 429 });
      }
    }

    if (!(deps?.skipAuthForTest && isNonProd)) {
      authenticateServiceCaller(req, ip);
    }

    const body = (await req.json()) as Record<string, unknown>;
    const headerKind = req.headers.get('x-atlas-record-kind')?.trim();
    const bodyKind = typeof body?.record_kind === 'string' ? body.record_kind.trim() : '';
    const recordKind = headerKind || bodyKind || 'ranking_parcel_set';
    const requestId =
      req.headers.get('x-request-id')?.trim() ||
      `req_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
    const producer = typeof body?.producer === 'string' ? body.producer : undefined;
    const store = deps?.store ?? createSupabaseRankingStore();

    const result = await receiveSharedContractV11Record({
      recordKind,
      record: body,
      requestId,
      producer,
      store,
    });

    const engines = Array.isArray(body?.engines)
      ? (body.engines as RankingEngineTarget[])
      : [];
    const repeats = typeof body?.repeats === 'number' ? body.repeats : 0;
    let plannedSlotsCount = 0;

    if (result.outcome === 'created' && result.record && engines.length > 0 && repeats >= 1) {
      const slots = planSlotsForParcelSet({
        parcelSet: result.record,
        engines,
        repeats,
      });
      await store.savePlannedSlots(slots);
      plannedSlotsCount = slots.length;
    }

    return NextResponse.json(
      {
        ok: true,
        outcome: result.outcome,
        recordKind: result.recordKind,
        plannedSlotsCount,
      },
      { status: result.outcome === 'replayed' ? 200 : 201 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsInputsManifestPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const isNonProd = process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production';

  if (deps?.rolesOverride && isNonProd) {
    if (!hasAnyRole([...deps.rolesOverride], OPS_WRITE_ROLES)) {
      return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
    }
  } else {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }
      const roles = parseAppRoles(user.app_metadata);
      if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
        return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ ok: false, error: 'Auth unavailable' }, { status: 503 });
    }
  }

  try {
    const body = (await req.json()) as {
      cycleId?: string;
      parcelSetId?: string;
      revision?: number;
      freezeSha256?: string;
      entries?: Array<{
        recordKind: string;
        recordId: string;
        parcelSetId: string;
        revision: number;
      }>;
      requestPublicFile?: boolean;
    };

    const manifest = buildPublicInputsManifest({
      cycleId: String(body.cycleId ?? ''),
      parcelSetId: String(body.parcelSetId ?? ''),
      revision: Number(body.revision ?? 0),
      freezeSha256: String(body.freezeSha256 ?? ''),
      entries: Array.isArray(body.entries) ? body.entries : [],
    });

    const store = deps?.store ?? createSupabaseRankingStore();
    await store.savePublicInputManifest(manifest);

    if (body.requestPublicFile) {
      guardPublicRankingFileGeneration({
        manifest,
        policyOverride: deps?.policyOverride,
      });
    }

    return NextResponse.json(
      { ok: true, manifest, manifestSha256: manifest.manifestSha256 },
      { status: 201 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsChartCalculatePost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const isNonProd = process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production';

  if (deps?.rolesOverride && isNonProd) {
    if (!hasAnyRole([...deps.rolesOverride], OPS_WRITE_ROLES)) {
      return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
    }
  } else {
    try {
      const supabase = createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) {
        return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
      }
      const roles = parseAppRoles(user.app_metadata);
      if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
        return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
      }
    } catch {
      return NextResponse.json({ ok: false, error: 'Auth unavailable' }, { status: 503 });
    }
  }

  try {
    const body = (await req.json()) as {
      metadata: PublicChartMetadata;
      sortMetricId: string;
      sideMetricIds?: string[];
      topicTag?: string;
      observations: ChartMetricObservation[];
      previousModelVersions?: Record<string, string>;
      previousMonthStats?: Record<string, { previousRank: number; estimate: number }>;
      correlationId?: string;
      scopeId?: string;
      stability?: {
        top1FlipRate: number;
        questionFlipCandidates: QuestionFlipCandidate[];
      };
    };

    const store = deps?.store ?? createSupabaseRankingStore();
    const openEvents = await store.listOpenOpsEvents();

    const { chart, modelChangedEvent } = calculateRankingChartWithEvents({
      metadata: body.metadata,
      sortMetricId: body.sortMetricId,
      sideMetricIds: body.sideMetricIds,
      topicTag: body.topicTag,
      observations: Array.isArray(body.observations) ? body.observations : [],
      previousModelVersions: body.previousModelVersions,
      previousMonthStats: body.previousMonthStats,
      openEvents,
      correlationId: body.correlationId,
      scopeId: body.scopeId,
      policyOverride: deps?.policyOverride,
    });

    if (modelChangedEvent) {
      await store.saveOpsEvent(modelChangedEvent, 'open');
    }

    let stabilityReport = null;
    if (body.stability) {
      const stabilityRes = computeGate0Stability({
        cycleId: chart.metadata.cycleId,
        rankingKind: chart.metadata.rankingKind,
        chartId: chart.metadata.chartId,
        parcelSetId: chart.metadata.parcelSetId,
        revision: chart.metadata.revision,
        locale: chart.metadata.locale,
        market: chart.metadata.market,
        repeats: chart.metadata.repeats,
        top1FlipRate: body.stability.top1FlipRate,
        engineOverlapTop5: chart.engineOverlapTop5,
        correlationId: body.correlationId ?? `cyc-${chart.metadata.cycleId}`,
        scopeId: body.scopeId ?? 'k-ai-rankings',
        occurredAt: chart.metadata.updatedAt,
        questionFlipCandidates: Array.isArray(body.stability.questionFlipCandidates)
          ? body.stability.questionFlipCandidates
          : [],
      });
      if (stabilityRes.opsEvent) {
        await store.saveOpsEvent(stabilityRes.opsEvent, 'open');
      }
      await store.saveStabilityReport(stabilityRes.report);
      stabilityReport = stabilityRes.report;
    }

    await store.saveChartCalculation(chart);

    return NextResponse.json(
      { ok: true, chart, stabilityReport, modelChangedEvent },
      { status: 201 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handlePublicRankingChartGet(
  req: NextRequest,
  params: { kind: string; cycle: string },
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const kind = params.kind?.trim();
  const cycle = params.cycle?.trim();

  if (!kind || !(KAI_RANKING_KINDS as readonly string[]).includes(kind)) {
    return NextResponse.json(
      { ok: false, error: '지원하지 않는 K-AI 순위 종류입니다' },
      { status: 404 }
    );
  }
  if (!cycle) {
    return NextResponse.json(
      { ok: false, error: '회차 식별자가 필요합니다' },
      { status: 400 }
    );
  }

  // ADR-0046 미채택 기본 상태: 공개 순위 수치 대신 C08 HOLD 상태 반환 (흐림 처리 없음)
  if (!isKaiRankingOutputUnlocked(deps?.policyOverride)) {
    return NextResponse.json(
      {
        ok: true,
        state: 'hold',
        rankingKind: kind,
        cycleId: cycle,
        dataKind: 'not_measured',
        hold: {
          reason: 'ADR-0046 미채택으로 공개 순위 출력이 잠겨 있습니다.',
          owner: '편집위원회·측정 책임자',
          unblockCondition: 'ADR-0046 채택, 문턱 0 안정성 검사 통과, 이중 서명 완료',
        },
        chart: null,
      },
      { status: 200 }
    );
  }

  try {
    const store = deps?.store ?? createSupabaseRankingStore();
    const chartId = req.nextUrl.searchParams.get('chartId') ?? undefined;
    const latest = await store.getLatestChartCalculation(kind as KaiRankingKind, cycle, chartId);

    if (!latest) {
      return NextResponse.json(
        {
          ok: true,
          state: 'empty',
          rankingKind: kind,
          cycleId: cycle,
          chart: null,
        },
        { status: 200 }
      );
    }

    if (latest.status === 'retracted') {
      return NextResponse.json(
        {
          ok: true,
          state: 'retracted',
          rankingKind: kind,
          cycleId: cycle,
          retraction: {
            what: `${latest.metadata.chartId} 차트`,
            when: latest.metadata.updatedAt,
            why: latest.holdReasons[0] ?? '정정 요청 또는 검증 실패로 철회되었습니다.',
          },
          chart: null,
        },
        { status: 200 }
      );
    }

    if (latest.status === 'hold') {
      return NextResponse.json(
        {
          ok: true,
          state: 'hold',
          rankingKind: kind,
          cycleId: cycle,
          hold: {
            reason: latest.holdReasons.join(' · ') || '검수 보류 상태입니다.',
            owner: latest.metadata.owner,
            unblockCondition: latest.metadata.nextAction,
          },
          chart: null,
        },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { ok: true, state: 'ready', rankingKind: kind, cycleId: cycle, chart: latest },
      { status: 200 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}

async function resolveOpsRoles(deps?: RankingsHandlerDeps): Promise<{
  ok: true;
  roles: readonly AppRole[];
} | {
  ok: false;
  response: NextResponse;
}> {
  const isNonProd = process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production';
  if (deps?.rolesOverride && isNonProd) {
    return { ok: true, roles: deps.rolesOverride };
  }
  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return {
        ok: false,
        response: NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      };
    }
    return { ok: true, roles: parseAppRoles(user.app_metadata) };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Auth unavailable' }, { status: 503 }),
    };
  }
}

export async function handleOpsRankingsPublishPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      chart: CalculatedChartRecord;
      token: unknown;
      nowIso: string;
      sponsor?: SponsorBlockInput | null;
      badgeOrAwardTag?: string;
      prenoticeNotRequiredZeroTargets?: boolean;
      signatureB64?: string;
      signature_b64?: string;
    };
    const headerSignature =
      req.headers.get('x-ct-approval-signature')?.trim() ||
      req.headers.get('x-ct-signature')?.trim() ||
      undefined;
    const signatureB64 = body.signatureB64 ?? body.signature_b64 ?? headerSignature;
    const store = deps?.store ?? createSupabaseRankingStore();
    const result = await generatePublicChartExportBundle({
      chart: body.chart,
      token: body.token,
      nowIso: body.nowIso,
      store,
      sponsor: body.sponsor,
      badgeOrAwardTag: body.badgeOrAwardTag,
      prenoticeNotRequiredZeroTargets: body.prenoticeNotRequiredZeroTargets,
      signatureB64,
      publicKeys: deps?.approvalPublicKeys,
      policyOverride: deps?.policyOverride,
    });
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsPrenoticePost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action: 'record' | 'reply_as_correction';
      record?: PrenoticeRecord;
      reply?: {
        prenoticeId: string;
        cycleId: string;
        rankingKind: KaiRankingKind;
        chartId: string;
        cycleSequence: number;
        oldUrl: string;
        reason: string;
        nowIso?: string;
      };
    };
    const store = deps?.store ?? createSupabaseRankingStore();

    if (body.action === 'reply_as_correction' && body.reply) {
      const correction = await recordPrenoticeReplyAsCorrection({ ...body.reply, store });
      return NextResponse.json({ ok: true, correction }, { status: 201 });
    }
    if (!body.record) {
      return NextResponse.json({ ok: false, error: 'record가 필요합니다' }, { status: 422 });
    }
    await store.savePrenotice(body.record);
    return NextResponse.json({ ok: true, record: body.record }, { status: 201 });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsCorrectionsGet(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const store = deps?.store ?? createSupabaseRankingStore();
    const kindParam = req.nextUrl.searchParams.get('kind');
    const kind =
      kindParam && (KAI_RANKING_KINDS as readonly string[]).includes(kindParam)
        ? (kindParam as KaiRankingKind)
        : undefined;
    const list = await store.listCorrections(kind);
    return NextResponse.json({ ok: true, items: list, resolvedCount: list.filter((i) => i.status === 'resolved').length });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsCorrectionsPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action: 'file' | 'resolve';
      file?: {
        correctionId?: string;
        cycleId: string;
        cycleSequence: number;
        rankingKind: KaiRankingKind;
        chartId: string;
        oldUrl: string;
        reason: string;
        createdAt?: string;
      };
      resolve?: {
        correctionId: string;
        updatedSummary: string;
        occurredAt: string;
        correlationId: string;
        scopeId: string;
      };
    };
    const store = deps?.store ?? createSupabaseRankingStore();

    if (body.action === 'resolve' && body.resolve) {
      const result = await resolveRankingCorrection({ ...body.resolve, store });
      return NextResponse.json({ ok: true, ...result }, { status: 200 });
    }
    if (!body.file) {
      return NextResponse.json({ ok: false, error: 'file 정보가 필요합니다' }, { status: 422 });
    }
    const created = await fileRankingCorrection(body.file, store);
    return NextResponse.json({ ok: true, correction: created }, { status: 201 });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsCustomersGet(
  _req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;

  try {
    assertCustomerReadAllowed(auth.roles);
    return NextResponse.json(
      { ok: true, items: [], note: '영업·고객 계약 정보는 관제 시스템이 정본입니다.' },
      { status: 200 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsJanPilotGet(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const store = deps?.store ?? createSupabaseRankingStore();
    const cycleId = req.nextUrl.searchParams.get('cycleId') ?? '2027-01-test';
    const latestGate0 = await store.getLatestGate0Table(cycleId);
    return NextResponse.json({
      ok: true,
      checklist: getJanPilotReadinessChecklist(),
      latestGate0Table: latestGate0,
      liveApiCallsExecuted: 0,
    });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsJanPilotPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action: 'plan' | 'gate0';
      parcelSets?: RankingParcelSetRecord[];
      engines?: RankingEngineTarget[];
      repeats?: number;
      diagnostics?: Array<{ diagnosticSetId: string; questionIds: string[] }>;
      gate0?: {
        cycleId: string;
        areas: Gate0AreaMetricInput[];
        brandCitationSummary: BrandCitationDomainSummary;
        correlationId: string;
        scopeId: string;
        occurredAt: string;
      };
    };

    const store = deps?.store ?? createSupabaseRankingStore();

    if (body.action === 'gate0' && body.gate0) {
      const table = buildGate0DecisionTable({
        cycleId: body.gate0.cycleId,
        areas: body.gate0.areas,
        brandCitationSummary: body.gate0.brandCitationSummary,
        occurredAt: body.gate0.occurredAt,
      });
      const gateReadyEvent = buildGate0ReadyOpsEvent({
        table,
        correlationId: body.gate0.correlationId,
        scopeId: body.gate0.scopeId,
        occurredAt: body.gate0.occurredAt,
      });
      table.gateReadyEventId = gateReadyEvent.record_id;
      await store.saveOpsEvent(gateReadyEvent, 'open');
      await store.saveGate0Table(table);
      return NextResponse.json(
        { ok: true, table, gateReadyEvent, liveApiCallsExecuted: 0 },
        { status: 201 }
      );
    }

    const engines = body.engines ?? [];
    const repeats = body.repeats ?? 3;
    const rankingSlots = planJanPilotRankingSlots({
      parcelSets: body.parcelSets ?? [],
      engines,
      repeats,
    });
    await store.savePlannedSlots(rankingSlots);

    const diagnosticSlots = (body.diagnostics ?? []).flatMap((d) =>
      planDiagnosticPilotSlots({
        diagnosticSetId: d.diagnosticSetId,
        questionIds: d.questionIds,
        engines,
        repeats,
      })
    );
    await store.saveDiagnosticSlots(diagnosticSlots);

    return NextResponse.json(
      {
        ok: true,
        rankingSlotsCount: rankingSlots.length,
        diagnosticSlotsCount: diagnosticSlots.length,
        totalPlannedSlots: rankingSlots.length + diagnosticSlots.length,
        liveApiCallsExecuted: 0,
      },
      { status: 201 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsNewcomerGet(
  _req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const store = deps?.store ?? createSupabaseRankingStore();
    const studies = await store.listNewcomerStudies();
    return NextResponse.json({ ok: true, studies });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsNewcomerPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action: 'evaluate' | 'chart';
      studyId?: string;
      preregRef?: string;
      snapshots?: NewcomerPairSnapshotInput[];
      postHocNotes?: string[];
      nowIso?: string;
      cycleId?: string;
      candidates?: NewcomerChartCandidate[];
    };

    if (body.action === 'chart') {
      const chart = buildNewcomerChart({
        cycleId: body.cycleId ?? '2027-03',
        candidates: body.candidates ?? [],
        policyOverride: deps?.policyOverride,
      });
      return NextResponse.json({ ok: true, chart }, { status: 200 });
    }

    const study = evaluateNewcomer8WeekProof({
      studyId: body.studyId ?? '',
      preregRef: body.preregRef ?? '',
      snapshots: body.snapshots ?? [],
      postHocNotes: body.postHocNotes,
      nowIso: body.nowIso ?? new Date().toISOString(),
    });
    const store = deps?.store ?? createSupabaseRankingStore();
    await store.saveNewcomerStudy(study);
    return NextResponse.json({ ok: true, study }, { status: 201 });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsPerceptionProfilesGet(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const store = deps?.store ?? createSupabaseRankingStore();
    const kindParam = req.nextUrl.searchParams.get('kind');
    const kind =
      kindParam && (KAI_RANKING_KINDS as readonly string[]).includes(kindParam)
        ? (kindParam as KaiRankingKind)
        : undefined;
    const profiles = await store.listAiPerceptionProfiles(kind);
    const storedCutover = await store.getQuestionBankCutover();
    const cutover = storedCutover ?? getQuestionBankCutoverConfig();
    return NextResponse.json({ ok: true, profiles, cutover });
  } catch (err) {
    return mapRankingsError(err);
  }
}

export async function handleOpsRankingsPerceptionProfilesPost(
  req: NextRequest,
  deps?: RankingsHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsRoles(deps);
  if (!auth.ok) return auth.response;
  if (!hasAnyRole([...auth.roles], OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      action: 'emit_profile' | 'set_cutover';
      profile?: unknown;
      cutoverDate?: string | null;
      legacyReadOnly?: boolean;
      decisionRef?: string | null;
    };
    const store = deps?.store ?? createSupabaseRankingStore();

    if (body.action === 'set_cutover') {
      const next = getQuestionBankCutoverConfig({
        cutoverDate: body.cutoverDate ?? null,
        legacyReadOnly: body.legacyReadOnly ?? true,
        decisionRef: body.decisionRef ?? null,
      });
      const config: QuestionBankCutoverConfig = {
        ...next,
        updatedBy: 'ops',
        updatedAt: new Date().toISOString(),
      };
      await store.saveQuestionBankCutover(config);
      return NextResponse.json({ ok: true, cutover: config }, { status: 200 });
    }

    const validated = validateAiPerceptionProfileV11(body.profile);
    await store.saveAiPerceptionProfile(validated);
    return NextResponse.json(
      {
        ok: true,
        record: validated,
        consumers: [...AI_PERCEPTION_PROFILE_CONSUMERS],
      },
      { status: 201 }
    );
  } catch (err) {
    return mapRankingsError(err);
  }
}
