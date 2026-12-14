// tests/invariants/kpl-bsw-preflight.test.ts
// FR-125 ~ FR-129 · ADR-0039 ~ ADR-0041 · K01 ~ K08 · X-03 · X-04 종합 회귀·인수 테스트

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import {
  BaselineValidationError,
  IdempotencyConflictError,
  ProbeRequestSchema,
  ProbeRequestV1_1Schema,
  ServicePersistenceError,
  SlotAttestationSchema,
  createInMemoryServiceProbeStore,
  createPrepostSchedule,
  executeServiceProbe,
  getServiceProbeStatusForCaller,
  submitTopicExploration,
  type ServiceProbeStore,
} from '../../lib/gap-service';
import { translateBswNaturalSlotsToProbeRequests } from '../../lib/gap-service/bsw-wire-translator';
import {
  auditX04NaturalPayload,
  reconcileX03Window,
  type X03PlannedSlot,
} from '../../lib/gap-service/x03-reconciler';
import { NextRequest } from 'next/server';
import {
  ServiceAuthError,
  authenticateServiceCaller,
  validateOpaqueCallerRef,
} from '../../lib/security/service-caller-auth';
import { extractObservation } from '../../lib/measurement/extractor';
import { verifyObservation } from '../../lib/measurement/verifier';
import {
  buildGrid,
  classifySupplyGap6Way,
} from '../../lib/measurement/grid-analyzer';
import { evaluateNineRunStability } from '../../lib/jeongdap/stability';
import { computeInterRaterAgreement } from '../../lib/jeongdap/agreement';
import { computeKrippendorffAlpha } from '../../lib/maps/core/krippendorff';
import { estimateMapsEffect } from '../../lib/maps/core/effect';

export async function testKplBswPreflightSuite() {
  // =========================================================================
  // K01-A/B/C: BSW 41문항(40+1) 변환 + JSON Schema/Zod 동치 + 비밀값 ref 분리
  // =========================================================================
  const fixtureRaw = JSON.parse(
    fs.readFileSync(
      path.resolve(
        process.cwd(),
        'docs/gap-service/spec/fixtures/cross-repo/bsw_41_natural_batch.json'
      ),
      'utf-8'
    )
  );
  const slots41 = Array.from({ length: 41 }, (_, i) => ({
    ...fixtureRaw.sampleSlot,
    slotId: `sagye-en-slot-${i + 1}`,
    question: `${fixtureRaw.sampleSlot.question} (#${i + 1})`,
  }));

  const translated = translateBswNaturalSlotsToProbeRequests({
    baseCorrelationId: fixtureRaw.baseCorrelationId,
    target: fixtureRaw.target,
    models: fixtureRaw.models,
    affect: false,
    slots: slots41,
  });

  assert.strictEqual(translated.batches.length, 2, 'K01-A: 41문항은 40+1 두 배치로 분할되어야 함');
  assert.strictEqual(
    'inline' in translated.batches[0].request.probeSet &&
      translated.batches[0].request.probeSet.inline.length,
    40
  );
  assert.strictEqual(
    'inline' in translated.batches[1].request.probeSet &&
      translated.batches[1].request.probeSet.inline.length,
    1
  );
  assert.strictEqual(translated.slotMappings.length, 41);

  for (const batch of translated.batches) {
    assert.ok(
      ProbeRequestSchema.safeParse(batch.request).success,
      'K01-A: 변환된 배치 본문이 실제 Zod ProbeRequestSchema 를 통과해야 함'
    );
    const x04 = auditX04NaturalPayload(batch.request, [
      'must-be-stripped',
      'WITHHELD_INTERNAL_RUBRIC',
    ]);
    assert.ok(x04.ok, 'K01-B / X-04: 전송 본문에 타깃 URL·루브릭 힌트가 남아 있으면 안 됨');
  }

  // 선택 필드 requestedOutputs 생략 허용, 공공 단위 위장·빈 모델명 거부
  const omittedReq = { ...translated.batches[1].request };
  delete omittedReq.requestedOutputs;
  assert.strictEqual(ProbeRequestSchema.safeParse(omittedReq).success, true);
  assert.strictEqual(
    ProbeRequestSchema.safeParse({
      ...omittedReq,
      target: { type: 'brand', ref: 'lg-1234' },
    }).success,
    false,
    'K01: brand 유형으로 위장한 공공 단위(lg-1234)는 거부되어야 함'
  );
  assert.strictEqual(
    ProbeRequestSchema.safeParse({
      ...omittedReq,
      models: ['   '],
    }).success,
    false,
    'K01: 공백/빈 모델명은 거부되어야 함'
  );
  // v1 vs v1.1 zh-Hans 확장 언어 보존 검증
  assert.strictEqual(
    ProbeRequestSchema.safeParse({ ...omittedReq, languages: ['zh-Hans'] }).success,
    false
  );
  assert.strictEqual(
    ProbeRequestV1_1Schema.safeParse({ ...omittedReq, languages: ['zh-Hans'] }).success,
    true
  );

  // 비밀값 x-caller-ref 차단 (K01-C)
  assert.throws(
    () => validateOpaqueCallerRef('sk-' + 'abcdef1234567890abcd', null),
    ServiceAuthError
  );

  // =========================================================================
  // K02-A/B/C & K03-A/B/C: 멱등 접수, DB 장애 차단, 타 호출자 격리, 참조 패널 미해결 보류
  // =========================================================================
  const memStore = createInMemoryServiceProbeStore();
  const callerA = {
    opaqueCallerRef: 'bsw-atlas-prod',
    callerIdentityHash: 'hash-caller-a',
  };
  const callerB = {
    opaqueCallerRef: 'other-service',
    callerIdentityHash: 'hash-caller-b',
  };

  const firstRun = await executeServiceProbe(
    {
      correlationId: 'corr-k02-1',
      target: { type: 'brand', ref: 'kb:brand_0423' },
      probeSet: { ref: 'ps:affect_skincare_v0.1' },
      models: ['demo-model'],
      languages: ['ko'],
      affect: false,
    },
    callerA,
    { store: memStore, idempotencyKey: 'idem-k02-1' }
  );
  const secondRun = await executeServiceProbe(
    {
      correlationId: 'corr-k02-1',
      target: { type: 'brand', ref: 'kb:brand_0423' },
      probeSet: { ref: 'ps:affect_skincare_v0.1' },
      models: ['demo-model'],
      languages: ['ko'],
      affect: false,
    },
    callerA,
    { store: memStore, idempotencyKey: 'idem-k02-1' }
  );

  assert.strictEqual(firstRun.probeId, secondRun.probeId, 'K02-A: 재제출 시 동일 probeId');
  assert.strictEqual(secondRun.idempotentReplay, true);
  assert.strictEqual(firstRun.denominators?.queries, 2, 'K03-B: 참조 패널 실제 문항 수(2) 반영');
  assert.strictEqual(firstRun.verdicts?.length, 0, 'K02: affect=false 는 정동 판정 미생성');

  // 동일 키 · 다른 본문은 409 Conflict
  await assert.rejects(
    () =>
      executeServiceProbe(
        {
          correlationId: 'corr-k02-1',
          target: { type: 'brand', ref: 'kb:brand_0423' },
          probeSet: { inline: ['다른 질문 본문입니다'] },
          models: ['demo-model'],
          languages: ['ko'],
          affect: false,
        },
        callerA,
        { store: memStore, idempotencyKey: 'idem-k02-1' }
      ),
    IdempotencyConflictError
  );

  // 타 호출자는 조회 불가 (소유권 분리)
  const deniedLookup = await getServiceProbeStatusForCaller({
    probeId: firstRun.probeId,
    caller: callerB,
    store: memStore,
  });
  assert.strictEqual(deniedLookup, null);

  const authorizedLookup = await getServiceProbeStatusForCaller({
    probeId: firstRun.probeId,
    caller: callerA,
    store: memStore,
  });
  assert.ok(authorizedLookup && authorizedLookup.attestations.length === 2);
  assert.ok(SlotAttestationSchema.safeParse(authorizedLookup.attestations[0]).success);

  // DB 오류 대역에서 가짜 completed 반환 금지 (K02-B)
  const failingStore: ServiceProbeStore = {
    async acceptProbeRequest() {
      throw new ServicePersistenceError('simulated DB failure', 503);
    },
    async finalizeProbeJob() {
      throw new ServicePersistenceError('simulated DB failure', 503);
    },
    async getProbeJobForCaller() {
      return null;
    },
  };
  await assert.rejects(
    () =>
      executeServiceProbe(translated.batches[1].request, callerA, {
        store: failingStore,
      }),
    ServicePersistenceError
  );

  // 미등록 참조 패널(ref)은 queries=1 이나 completed 로 산입하지 않고 hold 보류 (K03-C)
  const unresolvedRefRun = await executeServiceProbe(
    {
      correlationId: 'corr-k03-missing',
      target: { type: 'content_set', ref: 'demo:set' },
      probeSet: { ref: 'ps:nonexistent_panel_999' },
      models: ['demo-model'],
      languages: ['en'],
      affect: false,
    },
    callerA,
    { store: memStore, idempotencyKey: 'idem-k03-missing' }
  );
  assert.strictEqual(unresolvedRefRun.status, 'queued');
  assert.strictEqual(unresolvedRefRun.internalState, 'hold_unresolved_ref');
  assert.strictEqual(unresolvedRefRun.denominators, undefined);

  // =========================================================================
  // K05: 회차별 추출 분리 · 수치경계 · 부정스코프 · 사계 16:00 vs 17:00 · 미조사 6분류
  // =========================================================================
  const perRepObs = await extractObservation({
    question: {
      id: 'TEST-VAL-01',
      revision: 1,
      status: 'active',
      text: '체험 인원 정원은 몇 명인가요?',
      boundary: '정원 숫자 확인',
      type: 'value',
      layers: ['accuracy'],
      ledger: '체험 정원',
      owner_role: 'private',
      difficulty: 'D1',
      sensitivity: 'public',
      source_basis: '공식 안내',
      basis_verification: 'confirmed',
    },
    agencyHandle: 'demo',
    runProfileId: 'RP-TEST',
    windowStart: '2026-12-14T00:00:00Z',
    windowEnd: '2026-12-14T01:00:00Z',
    responseRecords: [
      {
        response_id: 'R1',
        question_id: 'TEST-VAL-01',
        agency_handle: 'demo',
        run_profile_id: 'RP-TEST',
        attempt: 1,
        observed_at: '2026-12-14T00:10:00Z',
        outcome: 'answered',
        raw_text: '정원은 10명입니다.',
        body_urls: [],
        citation_urls: [],
      },
      {
        response_id: 'R2',
        question_id: 'TEST-VAL-01',
        agency_handle: 'demo',
        run_profile_id: 'RP-TEST',
        attempt: 2,
        observed_at: '2026-12-14T00:20:00Z',
        outcome: 'answered',
        raw_text: '정원은 20명입니다. https://www.guro.go.kr/info',
        body_urls: ['https://www.guro.go.kr/info'],
        citation_urls: [],
      },
    ],
  });
  assert.strictEqual(perRepObs.unstable, true, 'K05: 회차 간 수치 변경은 unstable=true');
  assert.strictEqual(
    perRepObs.extracted.public_source_present,
    false,
    'K05: 1회차 진술에 2회차 URL을 교차 결합하지 않아야 함'
  );

  // 10명 vs 110명 vs '10명이 아닙니다'
  const valQ = {
    id: 'VAL-NUM',
    revision: 1,
    status: 'active' as const,
    text: '인원?',
    boundary: '정원',
    type: 'value' as const,
    layers: ['accuracy' as const],
    ledger: '정원',
    owner_role: 'agency_hq' as const,
    difficulty: 'D1' as const,
    sensitivity: 'public' as const,
    source_basis: '정본',
    basis_verification: 'confirmed' as const,
  };
  const makeObs = (stated: string) => ({
    observation_id: 'obs-1',
    question_id: 'VAL-NUM',
    agency_handle: 'demo',
    run_profile_id: 'rp',
    observed_window: { start: '2026-12-14T00:00:00Z', end: '2026-12-14T01:00:00Z' },
    response_ids: ['r1'],
    extracted: { stated_value: stated, public_source_present: true },
    extracted_by: 'rule' as const,
  });

  assert.strictEqual(
    verifyObservation({
      question: valQ,
      observation: makeObs('10명'),
      groundTruth: { questionId: 'VAL-NUM', ledgerValue: '10명', ledgerAsOf: '2026-12-14' },
    }).result,
    'match'
  );
  assert.strictEqual(
    verifyObservation({
      question: valQ,
      observation: makeObs('110명'),
      groundTruth: { questionId: 'VAL-NUM', ledgerValue: '10명', ledgerAsOf: '2026-12-14' },
    }).result,
    'mismatch'
  );
  assert.strictEqual(
    verifyObservation({
      question: valQ,
      observation: makeObs('10명이 아닙니다'),
      groundTruth: { questionId: 'VAL-NUM', ledgerValue: '10명', ledgerAsOf: '2026-12-14' },
    }).result,
    'mismatch'
  );

  // 사계 16:00 마지막 입장 vs 17:00 폐장 구별 (K05 / K08)
  assert.strictEqual(
    verifyObservation({
      question: valQ,
      observation: makeObs('오후 5시(17:00) 폐장/영업종료입니다.'),
      groundTruth: {
        questionId: 'VAL-NUM',
        ledgerValue: '마지막 입장 16:00',
        ledgerAsOf: '2026-12-14',
      },
    }).result,
    'mismatch'
  );

  // 미조사 + owner_role='none' 은 확정 공급 공백(canon_absent)이 아닌 uninvestigated (K05-C)
  const uninvGrid = buildGrid({
    agencyHandle: 'demo',
    windowStart: '2026-12-01T00:00:00Z',
    windowEnd: '2026-12-14T00:00:00Z',
    questions: [{ ...valQ, id: 'Q-NONE', owner_role: 'none' }],
  });
  assert.strictEqual(uninvGrid.rows[0].row_verdict, 'uninvestigated');
  assert.strictEqual(uninvGrid.rows[0].ownership, undefined);
  assert.strictEqual(
    classifySupplyGap6Way({
      investigated: false,
      sourceAccessible: true,
      applicable: true,
      sourcePresentInOrigin: false,
      conditionSatisfiedInOrigin: false,
      answerAccurate: false,
      ownerVerified: false,
    }).routeTo,
    'bsw_investigation_queue'
  );

  // =========================================================================
  // K06-A/B/C/D: X-03 채택 슬롯 집합 정산 (지식 소스 §5.3 기준표 100% 검산)
  // =========================================================================
  const x03Plans: X03PlannedSlot[] = [
    ...Array.from({ length: 8 }, (_, i) => ({
      slotId: `n${i + 1}`,
      questionKey: `q${i + 1}`,
      market: 'KR',
      locale: 'ko',
      surfaceId: 'demo-api',
      track: 'natural' as const,
    })),
    {
      slotId: 'd1',
      questionKey: 'qd1',
      market: 'KR',
      locale: 'ko',
      surfaceId: 'demo-api',
      track: 'injected',
    },
  ];
  const x03Events = [
    { slotId: 'n1', track: 'natural' as const, terminal: 'answer' as const, attempts: 2, search: 'yes' as const, evidenceRef: 'ev1', naturalMention: true, targetCited: true, claimSupported: true, qualified: true },
    // 동일 슬롯 n1 재전송(replayed): 인용 건수는 1->2 로 늘지 않고 1 유지!
    { slotId: 'n1', track: 'natural' as const, terminal: 'answer' as const, attempts: 2, search: 'yes' as const, evidenceRef: 'ev1', naturalMention: true, targetCited: true, claimSupported: true, qualified: true },
    { slotId: 'n2', track: 'natural' as const, terminal: 'answer' as const, attempts: 1, search: 'unknown' as const, evidenceRef: 'ev2', targetCited: true },
    { slotId: 'n3', track: 'natural' as const, terminal: 'no_ai' as const, attempts: 1, search: 'no' as const, evidenceRef: 'ev3' },
    { slotId: 'n4', track: 'natural' as const, terminal: 'normal_decline' as const, attempts: 1, search: 'unknown' as const, evidenceRef: 'ev4' },
    { slotId: 'n5', track: 'natural' as const, terminal: 'answer' as const, attempts: 1, search: 'unknown' as const, evidenceRef: 'ev5', adPresent: true, adOnly: true, naturalMention: true, targetCited: true },
    { slotId: 'n6', track: 'natural' as const, terminal: 'transport_failed' as const, attempts: 1, search: 'unknown' as const, evidenceRef: null },
    { slotId: 'n7', track: 'natural' as const, terminal: 'answer_source_unavailable' as const, attempts: 1, search: 'yes' as const, evidenceRef: 'ev7', naturalMention: true, targetCited: true, claimSupported: true, unverifiable: true },
    { slotId: 'n8', track: 'natural' as const, terminal: 'answer' as const, attempts: 1, search: 'yes' as const, evidenceRef: 'ev8', naturalMention: true, harm: true },
    { slotId: 'd1', track: 'injected' as const, terminal: 'answer' as const, attempts: 1, search: 'no' as const, evidenceRef: 'evd1', naturalMention: true },
  ];
  const x03Out = reconcileX03Window(x03Plans, x03Events);
  assert.strictEqual(x03Out.T, 8);
  assert.strictEqual(x03Out.attempts, 9);
  assert.strictEqual(x03Out.N, 7);
  assert.strictEqual(x03Out.searchConfirmed, 3);
  assert.strictEqual(x03Out.searchNo, 1);
  assert.strictEqual(x03Out.searchUnknown, 3);
  assert.strictEqual(x03Out.M, 3);
  assert.strictEqual(x03Out.C, 3);
  assert.strictEqual(x03Out.Mc, 1);
  assert.strictEqual(x03Out.Q, 1);
  assert.strictEqual(x03Out.H, 1);
  assert.strictEqual(x03Out.U, 1);
  assert.strictEqual(x03Out.A, 1);
  assert.deepStrictEqual(x03Out.failedSlotIds, ['n6']);
  assert.strictEqual(reconcileX03Window([], [x03Events[0]]).N, 0, 'K06: 자연 계획 T=0 이면 N=0');

  // =========================================================================
  // K07-A/B/C & K08-A/B: 통계 승격 관문 · 기준선 시각 검증 · 비브랜드 주제 탐색
  // =========================================================================
  assert.strictEqual(
    evaluateNineRunStability([{ s3FirstCitationOfficial: true, s4Label: 'match' }]).isStable,
    false,
    'K07-A: 9회 중 1회만으로 안정 판정 금지'
  );
  assert.strictEqual(
    evaluateNineRunStability(
      Array.from({ length: 9 }, () => ({ s3FirstCitationOfficial: true, s4Label: 'match', rep: 1 }))
    ).isStable,
    false,
    'K07-A: 동일 회차 복제로 9회 채워도 안정 판정 금지'
  );

  const constKappa = computeInterRaterAgreement([{ itemId: '1', raterA: 'same', raterB: 'same' }]);
  assert.strictEqual(constKappa.cohensKappa, null);
  assert.strictEqual(constKappa.passesValidityGate, false);

  const constAlpha = computeKrippendorffAlpha([['same', 'same'], ['same', 'same']]);
  assert.strictEqual(constAlpha.alpha, null);
  assert.strictEqual(constAlpha.publishAllowed, false);

  const zeroPreBaselineEffect = estimateMapsEffect({
    treated: { preNumerator: 0, preDenominator: 0, postNumerator: 6, postDenominator: 10 },
    control: { preNumerator: 3, preDenominator: 10, postNumerator: 3, postDenominator: 10 },
  });
  assert.strictEqual(zeroPreBaselineEffect.effectClaimAllowed, false, 'K07-C: 사전 분모 0 이면 효과 주장 불가');

  await assert.rejects(
    () =>
      createPrepostSchedule(
        {
          correlationId: 'pp-missing-base',
          targetType: 'poi',
          targetRef: 'poi:sagye-craft-01',
          baselineProbeId: firstRun.probeId,
          publishedAt: '2026-12-14T10:00:00Z',
          schedule: 'quarterly',
        },
        callerA,
        { allowOfflineMemoryStore: true }
      ),
    BaselineValidationError
  );

  // K08: 글로벌 K-Food 비브랜드 주제 탐색 계약 검증
  const kfoodExp = await submitTopicExploration(
    {
      correlationId: 'exp-kfood-lot-01',
      measurementPurpose: 'topic_exploration',
      preregId: 'PREREG-2026-C17',
      topicDomain: 'global_kfood_import_regulations',
      questions: ['수입자가 한국 가공식품의 제조 로트 규격과 유통기한 기준을 공식적으로 확인하는 방법'],
      conditionSchema: ['원산지 규격 확인 경로', '로트 표기 판독 기준'],
      models: ['gpt-5', 'gemini-2.5-pro'],
      languages: ['ko', 'zh-Hans'],
    },
    callerA,
    { allowOfflineMemoryStore: true }
  );
  assert.strictEqual(kfoodExp.selfCitationApplicability, 'not_applicable');

  // Step 1 하드닝 검증 (K01 프로덕션 fail-closed · K03 미해결 참조 사유 영속 보존)
  const prevVercelEnv = process.env.VERCEL_ENV;
  const prevSvcKeys = process.env.KPL_SERVICE_API_KEYS;
  try {
    process.env.VERCEL_ENV = 'production';
    delete process.env.KPL_SERVICE_API_KEYS;
    const prodReq = new NextRequest('https://placelab-navy.vercel.app/api/v1/probes', {
      headers: { 'x-caller-ref': 'opaque-caller' },
    });
    assert.throws(
      () => authenticateServiceCaller(prodReq, '127.0.0.1'),
      (err: unknown) =>
        err instanceof ServiceAuthError &&
        err.statusCode === 503 &&
        err.code === 'SERVICE_AUTH_NOT_CONFIGURED',
      'K01: VERCEL_ENV=production 이고 키 미구성 시 503 fail-closed'
    );
  } finally {
    if (prevVercelEnv === undefined) delete process.env.VERCEL_ENV;
    else process.env.VERCEL_ENV = prevVercelEnv;
    if (prevSvcKeys === undefined) delete process.env.KPL_SERVICE_API_KEYS;
    else process.env.KPL_SERVICE_API_KEYS = prevSvcKeys;
  }

  const unresolvedMemStore = createInMemoryServiceProbeStore();
  const unresolvedRun = await executeServiceProbe(
    {
      correlationId: 'pf-unresolved-ref-01',
      target: { type: 'brand', ref: 'kb:brand_0423' },
      probeSet: { ref: 'ps:nonexistent_panel_ref_v1' },
      models: ['gpt'],
      languages: ['ko'],
      affect: false,
      requestedOutputs: ['verdicts', 'bands', 'denominators'],
    },
    callerA,
    { store: unresolvedMemStore }
  );
  assert.strictEqual(unresolvedRun.status, 'queued');
  const unresolvedJob = await getServiceProbeStatusForCaller({
    probeId: unresolvedRun.probeId,
    caller: callerA,
    store: unresolvedMemStore,
  });
  assert(unresolvedJob);
  assert.strictEqual(unresolvedJob.internalState, 'hold_unresolved_ref');
  assert.strictEqual(unresolvedJob.incompleteReasons[0]?.reason, 'unresolved_ref');
}
