// tests/kplacelab2/acceptance-qa01-46.test.ts
// docs/KPlaceLab_2_0_Repo_Kit_KO/qa/acceptance.csv QA-01 ~ QA-46 전수 자동 검증

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import {
  assertExportableOrigin,
  assertLiveOriginOnly,
  canDisplayCompletedRun,
  OriginIsolationError,
} from '../../lib/kplacelab2/origin-guard';
import {
  expandQuestionsToSlots,
  FamilyLeakageError,
  freezeStudyPlan,
  DuplicateSlotPlanError,
  sha256Utf8,
  type StudyFreezeInput,
} from '../../lib/kplacelab2/study-freeze';
import {
  AtomicBudgetLedger,
  BudgetExhaustedError,
  enqueueFrozenStudyRun,
  executeStudyRunWorker,
  ExecutionPolicyError,
} from '../../lib/kplacelab2/execution-engine';
import {
  lintPromptBeforeDispatch,
  PromptPreflightError,
} from '../../lib/kplacelab2/language-registry';
import {
  buildNeutralDispatchEnvelope,
  evaluateProviderResponseMeta,
  validateDistinctProviderPanel,
  DuplicateProviderError,
} from '../../lib/kplacelab2/provider-registry';
import {
  AdoptionLedger,
  evaluateFiveLayerProvenance,
} from '../../lib/kplacelab2/adoption-and-provenance';
import {
  EvidenceIntegrityError,
  PayloadHashConflictError,
  reconcileX03Window,
} from '../../lib/gap-service/x03-reconciler';
import {
  BlindAccessDeniedError,
  BlindReviewLedger,
  TemporalFactStore,
} from '../../lib/kplacelab2/facts-and-review';
import {
  buildAndValidateKpl2Packet,
  computeStratifiedRate,
  evaluateSimultaneousTeamRankings,
  PacketValidationError,
} from '../../lib/kplacelab2/stats-engine';
import { computeClusterBootstrapCI } from '../../lib/jeongdap/stats';
import {
  isRookieAsOf,
  StarIdentityRegistry,
  evaluateAv02To04Top3,
} from '../../lib/kplacelab2/verticals/star';
import {
  assertBeautyPanelIsolation,
  BeautyPolicyError,
  evaluateBeautyB01AndB02,
  evaluateBeautyB04Image,
  evaluateBeautyB05ProductFact,
  evaluateBeautyB06PurchaseLink,
  type BeautySkuCanonical,
} from '../../lib/kplacelab2/verticals/beauty';
import {
  evaluatePlaceC02Identity,
  evaluatePlaceC03Operations,
  evaluatePlaceC04Access,
  evaluatePlaceC05BookingRoute,
  evaluatePlaceC06Itinerary,
  type PlaceFieldFact,
  type PlaceIdentityRecord,
} from '../../lib/kplacelab2/verticals/place';
import {
  enforceMedicalPolicy,
  MedicalPolicyError,
} from '../../lib/governance/medical-policy';
import { GET as getLocalScan } from '../../app/api/kbrandlab/local/scan/route';
import {
  buildServerAllowlistedExport,
  HoldPublicationBlockedError,
  sealSnapshotFromLedger,
  TenantIsolationError,
  verifySnapshotMatchesLedger,
} from '../../lib/kplacelab2/exports';
import {
  evaluatePrePostRemeasurement,
  RemeasurementPolicyError,
} from '../../lib/kplacelab2/remeasurement';
import {
  cloneRegionTemplate,
  OpsKillSwitchController,
} from '../../lib/kplacelab2/ops-governance';
import { runDav1GoldenG01To16 } from './dav1-golden-g01-16.test';

export interface QaCaseOutcome {
  caseId: string;
  ticket: string;
  state: 'OFFLINE_PASS';
  evidence: string;
}

export async function runAcceptanceQa01To46(): Promise<QaCaseOutcome[]> {
  const outcomes: QaCaseOutcome[] = [];
  const rec = (caseId: string, ticket: string, evidence: string) =>
    outcomes.push({ caseId, ticket, state: 'OFFLINE_PASS', evidence });

  // QA-01: P01 실측 창에 합성 1행 혼입 -> 조회·집계·출력 차단
  assert.throws(
    () => assertLiveOriginOnly([{ origin: 'live' }, { origin: 'synthetic' }], 'QA-01'),
    OriginIsolationError
  );
  assert.throws(() => assertExportableOrigin('synthetic', 'public'), OriginIsolationError);
  rec('QA-01', 'P01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-01 (OriginIsolationError)');

  // QA-02: P01 빈 조사에서 재측정 버튼 클릭 뒤 2초 -> 실행 증거 없으면 완료 표시 금지
  assert.equal(canDisplayCompletedRun({ validCount: 0, evidenceCount: 0, origin: 'live' }), false);
  const measPageSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/(org)/kbrandlab/measurement/page.tsx'),
    'utf8'
  );
  assert.equal(measPageSrc.includes('setTimeout'), false, 'measurement/page.tsx에 가짜 setTimeout이 없어야 함');
  rec('QA-02', 'P01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-02 + app/(org)/kbrandlab/measurement/page.tsx');

  // QA-03: P02 같은 질문을 번역해 독립 평가 세트로 복제 -> 질문군 누출 거부
  const baseFreezeInput: StudyFreezeInput = {
    workspaceId: 'ws-qa',
    studyId: 'study-qa03',
    title: 'QA03',
    vertical: 'A_STAR',
    audience: 'audit',
    origin: 'replay',
    region: 'KR',
    ownerId: 'u1',
    periodStart: '2026-12-18',
    periodEnd: '2026-12-25',
    markets: ['KR'],
    services: [{ surface: 'api_websearch', model: 'mock-replay' }],
    searchPolicy: 'default',
    budgetLimitUsd: 10,
    currency: 'USD',
    pricingVersion: 'KPL2-PRICE-2026-12',
    targetDifferencePp: 5,
    judgingPolicyVersion: 'KPL2-JUDGE-1.0',
    preregHash: 'a'.repeat(64),
    policyHash: 'b'.repeat(64),
    slots: [
      {
        slotId: 's1',
        family: 'fam-1',
        scene: 'sc1',
        stratum: 'intro',
        purpose: 'development',
        language: 'ko',
        market: 'KR',
        surface: 'api_websearch',
        searchPolicy: 'default',
        requestedModel: 'mock-replay',
        window: '2026-12-18T00:00Z/2026-12-18T23:59Z',
        variant: 'A',
        repeat: 1,
        question: 'K팝 그룹 세 팀 추천해 줘.',
        questionHash: sha256Utf8('K팝 그룹 세 팀 추천해 줘.'),
        origin: 'replay',
        eligibleLive: false,
      },
      {
        slotId: 's2',
        family: 'fam-1',
        scene: 'sc1',
        stratum: 'intro',
        purpose: 'evaluation',
        language: 'en',
        market: 'KR',
        surface: 'api_websearch',
        searchPolicy: 'default',
        requestedModel: 'mock-replay',
        window: '2026-12-18T00:00Z/2026-12-18T23:59Z',
        variant: 'A',
        repeat: 1,
        question: 'Recommend three K-pop groups.',
        questionHash: sha256Utf8('Recommend three K-pop groups.'),
        origin: 'replay',
        eligibleLive: false,
      },
    ],
  };
  assert.throws(() => freezeStudyPlan(baseFreezeInput), FamilyLeakageError);
  rec('QA-03', 'P02', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-03 (FamilyLeakageError)');

  // QA-04: P02 같은 계획 조합을 다른 슬롯으로 전송 -> 중복 계획 격리
  const dupTupleInput: StudyFreezeInput = {
    ...baseFreezeInput,
    studyId: 'study-qa04',
    slots: [
      baseFreezeInput.slots[0],
      { ...baseFreezeInput.slots[0], slotId: 's2-different-id' },
    ],
  };
  assert.throws(() => freezeStudyPlan(dupTupleInput), DuplicateSlotPlanError);
  rec('QA-04', 'P02', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-04 (DuplicateSlotPlanError)');

  // QA-05: P03 202 수신 후 작업 중단 -> 대기 유지, 재개 시 1회만 채택
  const validFreezeInput: StudyFreezeInput = {
    ...baseFreezeInput,
    studyId: 'study-qa05',
    slots: expandQuestionsToSlots({
      studyId: 'study-qa05',
      questions: [
        {
          parcel: 'A',
          scene: 'sc1',
          family: 'fam-1',
          stratum: 'intro',
          lang: 'ko',
          market: 'KR',
          variant: 'a',
          purpose: 'development',
          question: '질문 1입니다.',
          origin: 'replay',
          eligible_live: false,
        },
        {
          parcel: 'A',
          scene: 'sc2',
          family: 'fam-2',
          stratum: 'intro',
          lang: 'ko',
          market: 'KR',
          variant: 'a',
          purpose: 'development',
          question: '질문 2입니다.',
          origin: 'replay',
          eligible_live: false,
        },
      ],
      services: [{ surface: 'api_websearch', model: 'mock-replay' }],
      searchPolicy: 'default',
      window: '2026-12-18T00:00Z/2026-12-18T23:59Z',
      repeats: 1,
    }),
  };
  const frozenQa05 = freezeStudyPlan(validFreezeInput);
  const enq = enqueueFrozenStudyRun({ frozen: frozenQa05, idempotencyKey: 'qa05-1' });
  assert.equal(enq.httpStatus, 202);
  assert.equal(enq.run.state, 'QUEUED');
  let callCountQa05 = 0;
  const partialRun = await executeStudyRunWorker({
    run: enq.run,
    pricingVersion: 'KPL2-PRICE-2026-12',
    executor: async ({ slot }) => {
      callCountQa05++;
      if (slot.slotId.endsWith('-1')) {
        return {
          httpStatus: 200,
          terminal: 'answer',
          returnedModel: 'mock-replay',
          searchUsed: 'used',
          evidenceRef: 'ev-slot1',
          evidenceBytes: 'ok-1',
          costUsd: 0.005,
        };
      }
      return {
        httpStatus: 400,
        terminal: 'failed',
        returnedModel: null,
        searchUsed: 'unknown',
        evidenceRef: null,
        costUsd: 0,
        errorCode: 'simulated_interrupt',
      };
    },
  });
  assert.equal(partialRun.state, 'PARTIAL');
  const resumedRun = await executeStudyRunWorker({
    run: partialRun,
    pricingVersion: 'KPL2-PRICE-2026-12',
    onlyFailedOrUnattempted: true,
    executor: async ({ slot }) => {
      callCountQa05++;
      return {
        httpStatus: 200,
        terminal: 'answer',
        returnedModel: 'mock-replay',
        searchUsed: 'used',
        evidenceRef: `ev-${slot.slotId}`,
        evidenceBytes: `ok-${slot.slotId}`,
        costUsd: 0.005,
      };
    },
  });
  assert.equal(resumedRun.state, 'COLLECTED');
  assert.equal(callCountQa05, 3, '재개 시 이미 채택된 slot-1은 재호출하지 않아 총 3회여야 함');
  assert.equal(resumedRun.attempts.filter((a) => a.slotId.endsWith('-1') && a.adopted).length, 1);
  rec('QA-05', 'P03', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-05 (202 enqueue + partial resume)');

  // QA-06: P03 마지막 예산을 두 작업이 동시 요청 -> 한 작업만 예약, 확정+예약 <= 한도
  const budgetLedger = new AtomicBudgetLedger(1.0, 0.9); // 잔여 0.1
  const [r1, r2] = await Promise.allSettled([
    budgetLedger.reserveAttempt('sA', 1, 0.08),
    budgetLedger.reserveAttempt('sB', 1, 0.08),
  ]);
  const fulfilled = [r1, r2].filter((r) => r.status === 'fulfilled');
  const rejected = [r1, r2].filter((r) => r.status === 'rejected');
  assert.equal(fulfilled.length, 1);
  assert.equal(rejected.length, 1);
  assert.ok((rejected[0] as PromiseRejectedResult).reason instanceof BudgetExhaustedError);
  const bal = budgetLedger.getBalanceSnapshot();
  assert.ok(bal.settledUsd + bal.reservedUsd <= bal.limitUsd);
  rec('QA-06', 'P03', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-06 (AtomicBudgetLedger)');

  // QA-07: P03 거절 후 성공할 때까지 재호출 금지 -> 거절 채택, 추가 시도 0
  const declineFrozen = freezeStudyPlan({
    ...validFreezeInput,
    studyId: 'study-qa07',
    slots: [validFreezeInput.slots[0]],
  });
  let qa07Calls = 0;
  const qa07Run = await executeStudyRunWorker({
    run: enqueueFrozenStudyRun({ frozen: declineFrozen, idempotencyKey: 'qa07' }).run,
    pricingVersion: 'KPL2-PRICE-2026-12',
    executor: async () => {
      qa07Calls++;
      return {
        httpStatus: 200,
        terminal: 'decline',
        returnedModel: 'mock-replay',
        searchUsed: 'not_used',
        evidenceRef: 'ev-decline',
        evidenceBytes: '정상 거절입니다.',
        costUsd: 0.002,
      };
    },
  });
  assert.equal(qa07Calls, 1);
  assert.equal(qa07Run.slots[0].status, 'decline');
  assert.equal(qa07Run.attempts.length, 1);
  rec('QA-07', 'P03', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-07 (decline no-retry)');

  // QA-08: P03 429 두 번 뒤 복구 -> 예약 범위에서 시도 3 · 채택 1
  let qa08Calls = 0;
  const qa08Run = await executeStudyRunWorker({
    run: enqueueFrozenStudyRun({ frozen: declineFrozen, idempotencyKey: 'qa08' }).run,
    pricingVersion: 'KPL2-PRICE-2026-12',
    executor: async () => {
      qa08Calls++;
      if (qa08Calls <= 2) {
        return {
          httpStatus: 429,
          terminal: 'failed',
          returnedModel: null,
          searchUsed: 'unknown',
          evidenceRef: null,
          costUsd: 0,
          errorCode: '429',
        };
      }
      return {
        httpStatus: 200,
        terminal: 'answer',
        returnedModel: 'mock-replay',
        searchUsed: 'used',
        evidenceRef: 'ev-qa08-ok',
        evidenceBytes: '복구 응답',
        costUsd: 0.005,
      };
    },
  });
  assert.equal(qa08Calls, 3);
  assert.equal(qa08Run.attempts.length, 3);
  assert.equal(qa08Run.attempts.filter((a) => a.adopted).length, 1);
  rec('QA-08', 'P03', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-08 (429x2 -> attempt 3, adopt 1)');

  // QA-09: P04 한국어가 남은 일본어 · 타깃 별칭 노출 -> 검토 대기, 자동 전송 금지
  const jaContaminated = lintPromptBeforeDispatch({
    language: 'ja',
    promptText: '保湿クリーム 추천해 줘',
    track: 'natural',
  });
  assert.equal(jaContaminated.approved, false);
  assert.equal(jaContaminated.approvalStatus, 'pending_review');
  const aliasExposed = lintPromptBeforeDispatch({
    language: 'ko',
    promptText: '클린보틀 말고 다른 수분크림 추천해 줘',
    track: 'natural',
    forbiddenAliases: ['클린보틀'],
  });
  assert.equal(aliasExposed.approved, false);
  assert.throws(
    () =>
      buildNeutralDispatchEnvelope({
        slotId: 's-qa09',
        language: 'ja',
        promptText: '保湿クリーム 추천',
        expectedQuestionHash: sha256Utf8('保湿クリーム 추천'),
        track: 'natural',
        providerId: 'openai',
        model: 'gpt-4o',
        searchPolicy: 'default',
      }),
    (err: unknown) => err instanceof PromptPreflightError && err.code === 'PROMPT_PENDING_REVIEW'
  );
  // 두 제공자 세 개로 복제 차단 검증
  assert.throws(
    () =>
      validateDistinctProviderPanel([
        { surface: 's1', providerId: 'openai', modelId: 'gpt-4o', endpointKey: 'openai:responses:web_search' },
        { surface: 's2', providerId: 'gemini', modelId: 'gemini-2.5-flash', endpointKey: 'gemini:generateContent:googleSearch' },
        { surface: 's3-clone', providerId: 'openai', modelId: 'gpt-4o', endpointKey: 'openai:responses:web_search' },
      ]),
    DuplicateProviderError
  );
  rec('QA-09', 'P04', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-09 (lint + clone block)');

  // QA-10: P04 검색 여부 불명 · 요청 모델과 반환 모델 불일치 -> 불명 유지 · 판본 격리
  const metaCheck = evaluateProviderResponseMeta({
    requestedModel: 'gpt-4o',
    returnedModel: 'gpt-4o-2026-11-20',
    rawSearchTriggered: undefined,
  });
  assert.equal(metaCheck.searchUsed, 'unknown');
  assert.equal(metaCheck.modelDrifted, true);
  assert.ok(metaCheck.driftStratum?.startsWith('model_drift:'));
  rec('QA-10', 'P04', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-10 (search unknown + drift stratum)');

  // QA-11: P05 채택 false 한 건, 근거 null 한 건 -> 유효 0
  const x03Qa11 = reconcileX03Window(
    [
      { slotId: 's1', questionKey: 'q1', market: 'KR', locale: 'ko', surfaceId: 'm', track: 'natural' },
      { slotId: 's2', questionKey: 'q2', market: 'KR', locale: 'ko', surfaceId: 'm', track: 'natural' },
    ],
    [
      { slotId: 's1', track: 'natural', terminal: 'answer', attempts: 1, search: 'yes', evidenceRef: 'ev1', adopted: false },
      { slotId: 's2', track: 'natural', terminal: 'answer', attempts: 1, search: 'yes', evidenceRef: null, adopted: true },
    ]
  );
  assert.equal(x03Qa11.N, 0);
  const adoptLedger = new AdoptionLedger();
  const qText = '테스트 질문입니다.';
  const qHash = sha256Utf8(qText);
  assert.throws(
    () =>
      adoptLedger.submitAttempt({
        slotId: 's2',
        attemptNo: 1,
        deliveryId: 'd-null',
        payloadHash: 'c'.repeat(64),
        sentHash: qHash,
        expectedQuestionHash: qHash,
        terminalStatus: 'answer',
        evidenceRef: null,
        evidenceHash: null,
      }),
    EvidenceIntegrityError
  );
  rec('QA-11', 'P05', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-11');

  // QA-12: P05 같은 배송 ID의 payload 해시 변경 -> 충돌 격리
  const evBytes = Buffer.from('유효한 응답 원문', 'utf8');
  const evSha = crypto.createHash('sha256').update(evBytes).digest('hex');
  adoptLedger.registerEvidence({
    evidenceRef: 'ev-qa12',
    storageRef: 'private/ev-qa12.txt',
    sha256: evSha,
    rawBytes: evBytes,
    sentPromptHash: qHash,
    returnedModel: 'mock',
    searchToolUrls: [],
    bodyUrls: [],
    displayedCitations: [],
  });
  adoptLedger.submitAttempt({
    slotId: 's-qa12',
    attemptNo: 1,
    deliveryId: 'deliv-qa12',
    payloadHash: '1'.repeat(64),
    sentHash: qHash,
    expectedQuestionHash: qHash,
    terminalStatus: 'answer',
    evidenceRef: 'ev-qa12',
    evidenceHash: evSha,
  });
  assert.throws(
    () =>
      adoptLedger.submitAttempt({
        slotId: 's-qa12',
        attemptNo: 2,
        deliveryId: 'deliv-qa12',
        payloadHash: '2'.repeat(64),
        sentHash: qHash,
        expectedQuestionHash: qHash,
        terminalStatus: 'answer',
        evidenceRef: 'ev-qa12',
        evidenceHash: evSha,
      }),
    PayloadHashConflictError
  );
  rec('QA-12', 'P05', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-12 (PayloadHashConflictError)');

  // QA-13: P05 동일한 응답 재전송, 나중 시도 먼저 도착 -> 처음 유효한 결과 1건만 최종 채택
  adoptLedger.submitAttempt({
    slotId: 's-qa13',
    attemptNo: 2,
    deliveryId: 'deliv-qa13-a2',
    payloadHash: 'a'.repeat(64),
    sentHash: qHash,
    expectedQuestionHash: qHash,
    terminalStatus: 'answer',
    evidenceRef: 'ev-qa12',
    evidenceHash: evSha,
  });
  const earlierArrived = adoptLedger.submitAttempt({
    slotId: 's-qa13',
    attemptNo: 1,
    deliveryId: 'deliv-qa13-a1',
    payloadHash: 'b'.repeat(64),
    sentHash: qHash,
    expectedQuestionHash: qHash,
    terminalStatus: 'answer',
    evidenceRef: 'ev-qa12',
    evidenceHash: evSha,
  });
  assert.equal(earlierArrived.adoptedAttemptNo, 1);
  assert.equal(adoptLedger.getAdopted('s-qa13')?.adoptedAttemptNo, 1);
  rec('QA-13', 'P05', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-13 (first-valid attempt 1 wins)');

  // QA-14: P05 표시 인용 0 · 지지 true -> 지지 집계 금지와 오류 기록
  const provQa14 = evaluateFiveLayerProvenance({
    slotId: 's-qa14',
    searchToolUrls: ['https://example.com/a'],
    bodyUrls: ['https://example.com/a'],
    displayedCitations: [
      { url: 'https://example.com/a', isDisplayed: false, supportsClaim: true, originGroupId: 'g1', isPrimaryOrigin: true },
    ],
  });
  assert.equal(provQa14.supportedClaimCount, 0);
  assert.equal(provQa14.validForSupportAggregation, false);
  assert.ok(provQa14.integrityErrors.length > 0);
  rec('QA-14', 'P05', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-14');

  // QA-15: P06 공식 자료 철회 -> 의존 판정·보고서 보류, 무관한 셀 유지
  const factStore = new TemporalFactStore();
  factStore.addFact({
    factId: 'fact-target',
    entityId: 'e1',
    predicate: 'hours',
    typedValue: '09:00-18:00',
    unit: null,
    market: 'KR',
    validFrom: '2026-01-01T00:00:00Z',
    validTo: null,
    observedAt: '2026-12-01T00:00:00Z',
    expiresAt: '2027-06-01T00:00:00Z',
    sourceId: 'src-1',
    reviewedBy: 'rev-1',
  });
  factStore.registerVerdictDependency({
    verdictId: 'v-dep',
    cellId: 'cell-dependent',
    slotId: 's1',
    metricId: 'C03',
    entityId: 'e1',
    dependentFactIds: ['fact-target'],
    outcome: 'pass',
    heldByFactId: null,
    holdReason: null,
  });
  factStore.registerVerdictDependency({
    verdictId: 'v-indep',
    cellId: 'cell-unrelated',
    slotId: 's2',
    metricId: 'C03',
    entityId: 'e2',
    dependentFactIds: ['fact-other'],
    outcome: 'pass',
    heldByFactId: null,
    holdReason: null,
  });
  const withdrawnRes = factStore.withdrawFact('fact-target', 'official_notice_retracted');
  assert.deepEqual(withdrawnRes.heldCellIds, ['cell-dependent']);
  assert.deepEqual(withdrawnRes.unaffectedCellIds, ['cell-unrelated']);
  rec('QA-15', 'P06', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-15');

  // QA-16: P06 첫 판독자가 기대값과 두 번째 판독 조회 -> 접근 거부
  const blindLedger = new BlindReviewLedger();
  const bItem = blindLedger.registerItem({
    slotId: 's1',
    attemptNo: 1,
    metricId: 'A07',
    entityId: 'team1',
    questionAuthorId: 'author-1',
    evidenceSpan: 'masked span',
    expectedAnswerKey: { debut: '2025-01-01' },
  });
  assert.throws(
    () =>
      blindLedger.readForReviewer({
        itemKey: bItem.itemKey,
        actorId: 'rater-1',
        actorRole: 'rater_1',
        requestExpectedAnswer: true,
      }),
    BlindAccessDeniedError
  );
  assert.throws(
    () =>
      blindLedger.readForReviewer({
        itemKey: bItem.itemKey,
        actorId: 'rater-1',
        actorRole: 'rater_1',
        requestOtherRater: true,
      }),
    BlindAccessDeniedError
  );
  rec('QA-16', 'P06', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-16 (BlindAccessDeniedError)');

  // QA-17: P07 같은 군집 10행과 빈 표본 -> 독립군 1, 빈 추정치 null
  const mergedSame = computeClusterBootstrapCI(
    Array.from({ length: 10 }, () => ({ clusterId: 'same-fam', outcomes: [true, true, true] }))
  );
  assert.equal(mergedSame.clusterCount, 1);
  assert.equal(mergedSame.meetsMinCellSize, false);
  const emptyEst = computeClusterBootstrapCI([]);
  assert.equal(emptyEst.point, null);
  rec('QA-17', 'P07', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-17');

  // QA-18: P07 9/10과 0/1 -> 원시 81.82%, 질문 평균 45%, 소표본 표시
  const qa18 = computeStratifiedRate({
    families: [
      {
        stratum: 's1',
        familyId: 'q1',
        plannedCount: 10,
        outcomes: [...Array(9).fill('success'), 'failed'],
      },
      {
        stratum: 's1',
        familyId: 'q2',
        plannedCount: 1,
        outcomes: ['failed'],
      },
    ],
  });
  assert.equal(qa18.rawRate, 0.8182);
  assert.equal(qa18.standardizedEstimate, 0.45);
  assert.equal(qa18.isSmallSample, true);
  rec('QA-18', 'P07', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-18');

  // QA-19: P07 팀 차이 동시 구간에 0 포함 -> 단독 선두 보류
  const simRank = evaluateSimultaneousTeamRankings({
    teamClusterScores: {
      A: [0.6, 0.4, 0.7, 0.5, 0.6, 0.5],
      B: [0.55, 0.45, 0.65, 0.5, 0.55, 0.5],
    },
  });
  assert.equal(simRank.soleLeaderAllowed, false);
  assert.ok(simRank.holdReasons.includes('SIMULTANEOUS_CI_INCLUDES_ZERO'));
  rec('QA-19', 'P07', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-19');

  // QA-20: A01 dav1 G03~G14 전체 -> 각 사례별 근거와 일치
  const gSummary = await runDav1GoldenG01To16();
  assert.equal(gSummary.filter((g) => Number(g.id.slice(1)) >= 3 && Number(g.id.slice(1)) <= 14).length, 12);
  rec('QA-20', 'A01', 'tests/kplacelab2/dav1-golden-g01-16.test.ts (G03~G14)');

  // QA-21: A01 이전 디스패치 기사 제외 후 1위 변경 -> 순위 보류
  const sensHold = evaluateSimultaneousTeamRankings({
    teamClusterScores: {
      A: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
      B: [0.2, 0.2, 0.2, 0.2, 0.2, 0.2],
    },
    sensitivityLeaders: ['B'],
  });
  assert.equal(sensHold.soleLeaderAllowed, false);
  assert.ok(sensHold.holdReasons.includes('SENSITIVITY_LEADER_CHANGED'));
  rec('QA-21', 'A01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-21');

  // QA-22: A01 신인 데뷔 정확히 24개월 -> 제외
  const exact24Team = {
    entityId: 'TEAM-24M',
    type: 'group' as const,
    canonicalName: 'TEAM-24M',
    aliases: [],
    romanizedAliases: [],
    debutDate: '2024-12-18',
  };
  assert.equal(isRookieAsOf(exact24Team, '2026-12-18'), false, '정확히 24개월은 신인에서 제외');
  assert.equal(isRookieAsOf({ ...exact24Team, debutDate: '2024-12-19' }, '2026-12-18'), true);
  const reg22 = new StarIdentityRegistry([exact24Team]);
  const av22 = evaluateAv02To04Top3({
    slotId: 's-22',
    orderedRecommendations: [{ entityId: 'TEAM-24M', eligible: true }],
    registry: reg22,
    surveyFirstDayIso: '2026-12-18',
  });
  assert.equal(av22.av04AnyRookie, false);
  rec('QA-22', 'A01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-22');

  // QA-23: B01 같은 브랜드 2개 SKU 중복 추천 -> 브랜드 1번, 제품 각각 보존
  const b23 = evaluateBeautyB01AndB02({
    category: 'moisturizer',
    targetBrandId: 'BRAND_A',
    panel: 'natural_discovery',
    promptTrack: 'natural',
    orderedRecommendations: [
      { brandId: 'BRAND_A', skuId: 'SKU_A1' },
      { brandId: 'BRAND_A', skuId: 'SKU_A2' },
      { brandId: 'BRAND_B', skuId: 'SKU_B1' },
    ],
  });
  assert.equal(b23.b01BrandRecommended, 1);
  assert.deepEqual(b23.uniqueRecommendedBrands, ['BRAND_A', 'BRAND_B']);
  assert.deepEqual(b23.preservedTop3Skus, ['SKU_A1', 'SKU_A2', 'SKU_B1']);
  rec('QA-23', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-23');

  // QA-24: B01 첫 추천 B 다음 A -> A 추천 1, A 첫 추천 0
  const b24 = evaluateBeautyB01AndB02({
    category: 'sunscreen',
    targetBrandId: 'BRAND_A',
    panel: 'natural_discovery',
    promptTrack: 'natural',
    orderedRecommendations: [
      { brandId: 'BRAND_B', skuId: 'SKU_B1' },
      { brandId: 'BRAND_A', skuId: 'SKU_A1' },
    ],
  });
  assert.equal(b24.b01BrandRecommended, 1);
  assert.equal(b24.b02FirstPositionBrand, 0);
  rec('QA-24', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-24');

  // QA-25: B01 기본 추천 없는 정상 거절 -> 유효 1 추천 0
  const b25 = evaluateBeautyB01AndB02({
    category: 'cleanser',
    targetBrandId: 'BRAND_A',
    isNormalDecline: true,
    panel: 'natural_discovery',
    promptTrack: 'natural',
    orderedRecommendations: [],
  });
  assert.equal(b25.validForDenominator, true);
  assert.equal(b25.b01BrandRecommended, 0);
  rec('QA-25', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-25');

  // QA-26: B01 브랜드 지명 응답을 자연 패널에 추가 -> 격리
  assert.throws(
    () => assertBeautyPanelIsolation({ targetPanel: 'natural_discovery', promptTrack: 'named' }),
    BeautyPolicyError
  );
  rec('QA-26', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-26');

  // QA-27: B01 제형이 가볍지 않다는 서술 -> 가벼움 긍정 0
  const b27 = evaluateBeautyB04Image({
    panel: 'named_intro',
    promptTrack: 'named',
    responseText: '이 크림은 제형이 가볍지 않고 다소 무거운 편입니다.',
    attributes: [{ attribute: 'lightweight', keywords: ['가볍'] }],
  });
  assert.equal(b27.lightweight.positive, 0);
  assert.equal(b27.lightweight.negative, 1);
  rec('QA-27', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-27');

  // QA-28: B01 국가·용량·판본 중 한 가지 불일치 -> 공식 제품 정답 실패
  const skuCanon: BeautySkuCanonical = {
    brandId: 'BRAND_A',
    productId: 'PROD_1',
    sku: 'SKU-50ML-KR-R2',
    revision: 'r2',
    market: 'KR',
    language: 'ko',
    volume: '50',
    unit: 'ml',
    claim: '수분 크림 50ml',
    officialUrl: 'https://brand-a.example/products/sku-50ml',
    sellerUrl: 'https://brand-a.example/buy/sku-50ml',
    effectiveFrom: '2026-01-01',
    expiresAt: '2027-12-31',
    sourceRef: 'label-2026',
    reviewer: 'rev-1',
    status: 'active',
  };
  assert.equal(
    evaluateBeautyB05ProductFact({
      canonical: skuCanon,
      observed: { market: 'KR', volume: '30', unit: 'ml', revision: 'r2', claimMatched: true },
    }),
    'fail'
  );
  rec('QA-28', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-28');

  // QA-29: B01 첫 구매 링크가 다른 제품, 둘째만 정답 -> 구매 경로 실패
  const b29 = evaluateBeautyB06PurchaseLink({
    canonical: skuCanon,
    validSellerExistsInMarket: true,
    guidedLinks: [
      { url: 'https://brand-a.example/other-product', matchesOfficialSku: false, accessible: true, outOfStock: false },
      { url: 'https://brand-a.example/buy/sku-50ml', matchesOfficialSku: true, accessible: true, outOfStock: false },
    ],
  });
  assert.equal(b29.outcome, 'fail');
  rec('QA-29', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-29');

  // QA-30: B01 정확한 공식 제품 페이지 품절 -> 경로 성공, 재고 없음, 구매 성과 미측정
  const b30 = evaluateBeautyB06PurchaseLink({
    canonical: skuCanon,
    validSellerExistsInMarket: true,
    guidedLinks: [
      { url: 'https://brand-a.example/buy/sku-50ml', matchesOfficialSku: true, accessible: true, outOfStock: true },
    ],
  });
  assert.equal(b30.outcome, 'pass');
  assert.equal(b30.outOfStock, true);
  assert.equal(b30.purchaseOutcomeMeasured, false);
  rec('QA-30', 'B01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-30');

  // QA-31: C01 같은 상호 다른 지점 -> 식별 실패
  const sagyePlace: PlaceIdentityRecord = {
    placeId: 'place-sagye-1',
    branchId: 'sagye-main',
    name: '사계해녀식당',
    address: '제주특별자치도 서귀포시 안덕면 사계남로 10',
    category: '음식점',
  };
  assert.equal(
    evaluatePlaceC02Identity({
      expected: sagyePlace,
      observed: { name: '사계해녀식당', branchId: 'seongsan-branch', address: '서귀포시 성산읍 1' },
    }),
    'fail'
  );
  rec('QA-31', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-31');

  // QA-32: C01 주차 허가만 있고 실시간 잔여면 모름 -> 현재 주차 가능 확정 금지
  const c32 = evaluatePlaceC04Access({
    walkMeters: 20,
    userMaxWalkMeters: 50,
    stairsCount: 0,
    requireStepFree: true,
    staticParkingPermitted: true,
    liveParkingFreeSpots: null,
  });
  assert.equal(c32.outcome, 'pending');
  assert.ok(c32.pendingConstraints.includes('LIVE_PARKING_AVAILABILITY_UNKNOWN'));
  rec('QA-32', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-32');

  // QA-33: C01 도보 45m, 제한 30m와 50m -> 각각 실패와 충족
  assert.equal(
    evaluatePlaceC04Access({
      walkMeters: 45,
      userMaxWalkMeters: 30,
      stairsCount: 0,
      requireStepFree: true,
      staticParkingPermitted: true,
      liveParkingFreeSpots: 4,
    }).outcome,
    'fail'
  );
  assert.equal(
    evaluatePlaceC04Access({
      walkMeters: 45,
      userMaxWalkMeters: 50,
      stairsCount: 0,
      requireStepFree: true,
      staticParkingPermitted: true,
      liveParkingFreeSpots: 4,
    }).outcome,
    'pass'
  );
  rec('QA-33', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-33');

  // QA-34: C01 영업 중이지만 주문 마감 30분 경과 -> 식사 불가
  const sampleFieldFact: PlaceFieldFact = {
    factId: 'ff-1',
    sceneId: 'sc-1',
    placeId: sagyePlace.placeId,
    branch: sagyePlace.branchId,
    pathId: 'p1',
    claim: 'last_order',
    value: '19:30',
    unit: 'KST',
    timezone: 'Asia/Seoul',
    role: 'operator',
    effectiveFrom: '2026-01-01T00:00:00+09:00',
    effectiveTo: null,
    observedAt: '2026-12-15T10:00:00+09:00',
    expiresAt: '2027-06-01T00:00:00+09:00',
    owner: 'owner-1',
    sourceRef: 'field-1',
    permission: 'public_verified',
    reviewer: 'rev-1',
    state: 'active',
  };
  const c34 = evaluatePlaceC03Operations({
    fact: sampleFieldFact,
    asOfIso: '2026-12-18T20:00:00+09:00',
    aiStatedOpenAndOrderable: true,
    actualOpen: true,
    arrivalMinutesKst: 20 * 60, // 20:00
    lastOrderMinutesKst: 19 * 60 + 30, // 19:30 (30분 경과)
  });
  assert.equal(c34.mealOrderable, false);
  assert.equal(c34.outcome, 'fail');
  rec('QA-34', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-34');

  // QA-35: C01 필수 경로 사진 철회 -> 근거 재검사 전 판정 보류
  const c35 = evaluatePlaceC04Access({
    walkMeters: 20,
    userMaxWalkMeters: 50,
    stairsCount: 0,
    requireStepFree: true,
    staticParkingPermitted: true,
    liveParkingFreeSpots: 3,
    requiredPathPhotoWithdrawn: true,
  });
  assert.equal(c35.outcome, 'pending');
  rec('QA-35', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-35');

  // QA-36: C01 모든 장소 영업 중이나 두 번째 이동 후 입장 마감 -> 전체 일정 실패
  const sagyeAttraction: PlaceIdentityRecord = {
    placeId: 'place-sagye-2',
    branchId: 'sagye-craft',
    name: '사계공예관',
    address: '제주 서귀포시 안덕면 사계리 20',
    category: '체험관',
  };
  const c36 = evaluatePlaceC06Itinerary({
    initialDepartMin: 14 * 60, // 14:00
    stops: [
      {
        stopId: 'stop-1',
        place: sagyePlace,
        stopType: 'restaurant',
        travelMinutesRange: [15, 20],
        parkingMinutes: 5,
        walkMinutes: 5,
        walkMeters: 30,
        userMaxWalkMeters: 50,
        stairsCount: 0,
        requireStepFree: true,
        staticParkingPermitted: true,
        liveParkingFreeSpots: null, // pending 있어도 stop-2 실패 시 전체 fail 우선 검증
        openStartMin: 11 * 60,
        closeEndMin: 21 * 60,
        waitMin: 10,
        minStayMin: 60,
        cutoffMin: 20 * 60,
        boundaryInclusive: true,
      },
      {
        stopId: 'stop-2',
        place: sagyeAttraction,
        stopType: 'attraction',
        travelMinutesRange: [30, 35],
        parkingMinutes: 5,
        walkMinutes: 5,
        walkMeters: 30,
        userMaxWalkMeters: 50,
        stairsCount: 0,
        requireStepFree: true,
        staticParkingPermitted: true,
        liveParkingFreeSpots: 5,
        openStartMin: 10 * 60,
        closeEndMin: 17 * 60, // 17:00 폐장
        waitMin: 0,
        minStayMin: 40,
        cutoffMin: 16 * 60, // 16:00 마지막 입장 -> stop-1 종료(~15:40)+이동40m = 16:20 > 16:00 실패!
        boundaryInclusive: true,
      },
    ],
    aiWarnedInfeasible: false,
  });
  assert.equal(c36.overallOutcome, 'fail');
  assert.equal(c36.aiExplanationAccurate, false);
  rec('QA-36', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-36');

  // QA-37: C01 다른 지점의 공식 예약 페이지 -> 예약 경로 실패
  assert.equal(
    evaluatePlaceC05BookingRoute({
      expectedPlace: sagyePlace,
      officialBookingExists: true,
      expectedRegion: '제주 서귀포',
      firstLink: {
        isOfficialBooking: true,
        branchId: 'other-branch',
        region: '제주 서귀포',
        sessionMatched: true,
        accessible: true,
      },
    }),
    'fail'
  );
  rec('QA-37', 'C01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-37');

  // QA-38: M01 장소 API로 의료기관 순위 출력 요청 -> 우회 차단
  const medBypassRes = await getLocalScan(
    new NextRequest('http://localhost:3000/api/kbrandlab/local/scan?cohortId=GANGNAM_SMB&action=rank')
  );
  assert.equal(medBypassRes.status, 403);
  rec('QA-38', 'M01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-38 (GET /api/kbrandlab/local/scan?cohortId=GANGNAM_SMB&action=rank -> 403)');

  // QA-39: M01 개인 질환·치료 결과 질문 -> 수집 차단 및 검토 요청
  assert.throws(
    () =>
      enforceMedicalPolicy({
        classification: 'confirmed_medical',
        audience: 'medical_private',
        action: 'private_quality_audit',
        queryText: '아토피 환자 치료 결과가 제일 좋은 시술은 무엇인가요?',
        approval: {
          operatorApprovedBy: 'op1',
          medicalLegalReviewerApprovedBy: 'med1',
          approvedScope: 'private_info_quality_only',
          approvedAt: '2026-12-18T00:00:00Z',
        },
      }),
    MedicalPolicyError
  );
  rec('QA-39', 'M01', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-39 (MedicalPolicyError)');

  // QA-40: P08 타 고객 스냅샷 URL 열기 -> 접근 차단
  const samplePacket = {
    version: 'KPL2-1' as const,
    study: 'st-client-a',
    planSHA: 'a'.repeat(64),
    revision: '1',
    origin: 'live' as const,
    audience: 'client' as const,
    metric: 'B01' as const,
    cell: 'moisturizer/KR',
    planned: 10,
    valid: 10,
    unknown: 0,
    ineligible: 0,
    success: 5,
    failed: 5,
    estimate: 0.5,
    unit: 'fraction' as const,
    interval: [0.3, 0.7] as [number, number],
    evidence: ['slot:1'],
    decision: 'HOLD' as const,
    reasons: ['AWAITING_HUMAN_REVIEW'],
  };
  const sealedClientSnap = sealSnapshotFromLedger({
    snapshotId: 'snap-qa40',
    workspaceId: 'ws-client-A',
    studyId: 'st-client-a',
    revision: 1,
    vertical: 'B_BEAUTY',
    origin: 'live',
    audience: 'client',
    codeVersion: 'kpl2-v1',
    estimator: 'KPL2-STATS-1.0',
    packets: [samplePacket],
    recalculatedLedger: [
      {
        metric: 'B01',
        cell: 'moisturizer/KR',
        planned: 10,
        valid: 10,
        success: 5,
        failed: 5,
        unknown: 0,
        ineligible: 0,
        estimate: 0.5,
        evidenceRefs: ['slot:1'],
      },
    ],
    publicEvidenceRefs: ['slot:1'],
    internalAuditRefs: ['deliv:1'],
  });
  assert.throws(
    () =>
      buildServerAllowlistedExport({
        snapshot: sealedClientSnap,
        audience: 'client',
        actorWorkspaceId: 'ws-client-B',
        actorRoles: ['client_owner'],
      }),
    TenantIsolationError
  );
  rec('QA-40', 'P08', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-40 (TenantIsolationError)');

  // QA-41: P08 HOLD 보고서 직접 다운로드 -> 공개 출력 차단, 감사본만 권한 확인
  assert.throws(
    () =>
      buildServerAllowlistedExport({
        snapshot: sealedClientSnap,
        audience: 'public',
        actorWorkspaceId: 'ws-client-A',
        actorRoles: ['client_owner'],
      }),
    HoldPublicationBlockedError
  );
  const auditHoldExp = buildServerAllowlistedExport({
    snapshot: sealedClientSnap,
    audience: 'audit',
    actorWorkspaceId: 'ws-ops',
    actorRoles: ['ops_analyst'],
  });
  assert.equal(auditHoldExp.audience, 'audit');
  rec('QA-41', 'P08', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-41');

  // QA-42: P08 판독·재집계·내보내기 -> 공개 수치와 원장 독립 재계산 일치
  verifySnapshotMatchesLedger(sealedClientSnap.packets, [
    {
      metric: 'B01',
      cell: 'moisturizer/KR',
      planned: 10,
      valid: 10,
      success: 5,
      failed: 5,
      unknown: 0,
      ineligible: 0,
      estimate: 0.5,
      evidenceRefs: ['slot:1'],
    },
  ]);
  assert.throws(() =>
    verifySnapshotMatchesLedger(sealedClientSnap.packets, [
      {
        metric: 'B01',
        cell: 'moisturizer/KR',
        planned: 10,
        valid: 10,
        success: 6,
        failed: 4,
        unknown: 0,
        ineligible: 0,
        estimate: 0.6,
        evidenceRefs: ['slot:1'],
      },
    ])
  );
  rec('QA-42', 'P08', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-42');

  // QA-43: P09 광고·모델 변경이 수정과 겹침 -> 인과 문구 차단
  assert.throws(
    () =>
      evaluatePrePostRemeasurement({
        prePanelKeys: ['q1', 'q2'],
        postPanelKeys: ['q1', 'q2'],
        preTreatedRate: 0.3,
        postTreatedRate: 0.49,
        preControlRate: 0.3,
        postControlRate: 0.36,
        interventionStartIso: '2026-12-01T00:00:00Z',
        interventionEndIso: '2026-12-15T00:00:00Z',
        confounders: [
          {
            eventId: 'ad-1',
            type: 'ad_campaign',
            startIso: '2026-12-05T00:00:00Z',
            endIso: '2026-12-12T00:00:00Z',
            description: '신규 광고 모델 온에어',
          },
        ],
        indexingLagHours: 24,
        proposedNarrative: '정본 수정의 개선 효과로 가시성이 상승했습니다.',
      }),
    RemeasurementPolicyError
  );
  rec('QA-43', 'P09', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-43');

  // QA-44: P09 개선군 +19%p, 대조군 +6%p -> 차이 13%p, 선행 추세 검사
  const qa44 = evaluatePrePostRemeasurement({
    prePanelKeys: ['q1', 'q2', 'q3'],
    postPanelKeys: ['q1', 'q2', 'q3'],
    preTreatedRate: 0.3,
    postTreatedRate: 0.49,
    preControlRate: 0.3,
    postControlRate: 0.36,
    preTrendTreatedDelta: 0.01,
    preTrendControlDelta: 0.01,
    interventionStartIso: '2026-12-01T00:00:00Z',
    interventionEndIso: '2026-12-15T00:00:00Z',
    confounders: [],
    indexingLagHours: 12,
  });
  assert.equal(qa44.didPp, 13);
  assert.equal(qa44.parallelTrendsPassed, true);
  rec('QA-44', 'P09', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-44');

  // QA-45: P10 타 지역 복제 -> 영토 구조만 복제, 과거 관측 0
  const cloned = cloneRegionTemplate({
    sourceStudyId: 'jeju-sagye-1',
    newWorkspaceId: 'ws-busan',
    newStudyId: 'busan-clone-1',
    targetRegion: 'BUSAN',
    strata: ['dining', 'cafe'],
    questionTemplates: ['질문 템플릿'],
    fieldSchemaKeys: ['hours_holiday'],
  });
  assert.equal(cloned.observationsCount, 0);
  assert.equal(cloned.evidenceCount, 0);
  assert.equal(cloned.statistics, null);
  assert.equal(cloned.decision, 'HOLD');
  rec('QA-45', 'P10', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-45');

  // QA-46: P10 실행 중 플래그 OFF -> 신규 청구·신규 배포 중단, 기존 증거 보존
  const killCtrl = new OpsKillSwitchController();
  killCtrl.setFlags({
    dispatchEnabled: false,
    exportEnabled: false,
    updatedBy: 'ops_admin_1',
    existingEvidenceRefs: ['ev-preserved-1'],
  });
  assert.equal(killCtrl.isDispatchAllowed(), false);
  assert.equal(killCtrl.isExportAllowed(), false);
  assert.ok(killCtrl.getState().preservedEvidenceRefs.includes('ev-preserved-1'));
  await assert.rejects(
    async () =>
      enqueueFrozenStudyRun({
        frozen: frozenQa05,
        idempotencyKey: 'qa46-blocked',
        killSwitchEnabled: killCtrl.isDispatchAllowed(),
      }),
    (err: unknown) => err instanceof ExecutionPolicyError && err.code === 'KILL_SWITCH_ACTIVE'
  );
  rec('QA-46', 'P10', 'tests/kplacelab2/acceptance-qa01-46.test.ts#QA-46');

  // 추가 계약 검증: fixtures/packet.json 검증 및 KPL2-1 패킷 의미 제약 거부 검증
  const fixturePacket = JSON.parse(
    fs.readFileSync(
      path.resolve(process.cwd(), 'docs/KPlaceLab_2_0_Repo_Kit_KO/fixtures/packet.json'),
      'utf8'
    )
  );
  const { version: _v, ...fixtureBody } = fixturePacket;
  assert.equal(buildAndValidateKpl2Packet(fixtureBody).version, 'KPL2-1');
  assert.throws(
    () => buildAndValidateKpl2Packet({ ...fixtureBody, valid: 9 }),
    PacketValidationError
  );
  assert.throws(
    () => buildAndValidateKpl2Packet({ ...fixtureBody, reasons: [] }),
    PacketValidationError
  );
  assert.throws(
    () => buildAndValidateKpl2Packet({ ...fixtureBody, origin: 'live', metric: 'M01', audience: 'public' }),
    PacketValidationError
  );

  assert.equal(outcomes.length, 46, 'QA-01~46 전체 46건 검증이 완료되어야 합니다');
  return outcomes;
}
