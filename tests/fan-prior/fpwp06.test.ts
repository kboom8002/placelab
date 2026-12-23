// tests/fan-prior/fpwp06.test.ts
// FPWP06 시험 스위트: TC-FP-18 ~ TC-FP-23 (fan-prior v0.2 · ADR-0049 기본 OFF · 묶음 계약 v0.1 유지)
// 실행: pnpm run test:fan-prior:fpwp06
// 가상 이름만 사용한다.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertEligibleForV11ProfileExport,
  assertNoPersonaStructureKeys,
  assertNotSimulatedDataOrigin,
  buildAlignedProfilesFromRankingRun,
  buildNewcomerLadderV11Metrics,
  buildQuestionAiPerceptionBundle,
  buildSeparateMeasurementProfile,
  computePayloadSha256,
  computeSeparateVsRankingQuestionRatio,
  createInMemoryQuestionBankStore,
  exportQuestionBankV02,
  FanPriorFeatureDisabledError,
  FanPriorFirewallError,
  ingestBswParcelQuestions,
  isFanPriorRankingReuseEnabled,
  validateAndIngestDmomentQuestions,
} from '../../lib/fan-prior';
import { validateAiPerceptionProfileV11 } from '../../lib/kplacelab2/rankings/ai-perception-profile';

const ROOT = process.cwd();
const VALIDATE_BUNDLES_SCRIPT = path.resolve(ROOT, 'docs/fan-prior/reference/contracts/validate_bundles.py');

async function testTcFp18CutoverRejectsDirectAndMapsBswParcelId() {
  const store = createInMemoryQuestionBankStore();

  // 1) 전환일 이후 D-MOMENT 직접 반입 거부 (410)
  const payload = {
    questions: [
      {
        question_id: 'dm-legacy-q1',
        text: 'Who is virtual group A?',
        lang: 'en',
        kind: 'intro',
        entity_id: 'ent:virtual-group-a',
        frequency: 12,
        source: 'dmoment_starpage',
      },
    ],
    perception_profiles: [],
    ai_fan_prior: [],
  };
  const bundle = {
    bundle_kind: 'question_ai_perception',
    header: {
      bundle_id: 'dm-q-20270202-cutover-test',
      project_id: 'dmoment-persona-loop',
      schema_version: '0.1',
      object_version: 1,
      produced_by: 'dmoment',
      occurred_from: '2027-02-01T00:00:00Z',
      occurred_to: '2027-02-02T00:00:00Z',
      available_at: '2027-02-02T00:00:00Z',
      payload_sha256: computePayloadSha256(payload),
      data_origin: 'measured',
      measurement_condition: null,
      population_version: null,
      pseudonym_key_version: null,
      contains_personal_data: false,
      consent_scope: ['none'],
      age_filter: 'not_applicable',
      min_cell_n: null,
    },
    payload,
  };

  await assert.rejects(
    () =>
      validateAndIngestDmomentQuestions(bundle, store, {
        featureEnabled: true,
        cutoverDate: '2027-02-01',
        nowIso: '2027-02-02T00:00:00Z',
      }),
    (err: unknown) =>
      err instanceof FanPriorFirewallError &&
      err.code === 'DMOMENT_DIRECT_INGEST_CLOSED_AFTER_CUTOVER' &&
      err.statusCode === 410
  );

  // 2) 옛 직접 반입 질문(읽기 전용) + BSW 필지 질문 적재
  await store.upsertRow({
    questionId: 'legacy-read-only-1',
    normalizedKey: 'en::ent:virtual-group-a::intro::old question',
    canonicalText: 'Old direct question?',
    aliases: [],
    lang: 'en',
    kind: 'intro',
    entityId: 'ent:virtual-group-a',
    frequency: 9,
    source: 'dmoment_starpage',
    ingestChannel: 'dmoment_direct',
    bswParcelId: null,
    excludedFromElicitationAndPublic: false,
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
  });

  const ingestRes = await ingestBswParcelQuestions(
    [
      {
        bswParcelId: 'BSW-PARCEL-KPOP-101',
        text: 'Who is virtual group A?',
        lang: 'en',
        kind: 'intro',
        entityId: 'ent:virtual-group-a',
        frequency: 28,
        source: 'dmoment_starpage',
      },
    ],
    store,
    '2027-02-02T01:00:00Z'
  );
  assert.equal(ingestRes.inserted, 1);

  // 3) v0.2 내보내기는 BSW 필지 번호를 question_id로 기록하고 옛 질문은 합치지 않음
  const allRows = await store.listAll();
  const exported = exportQuestionBankV02(allRows);
  assert.equal(exported.length, 1);
  assert.equal(exported[0].question_id, 'BSW-PARCEL-KPOP-101');
  assert.equal(exported[0].source, 'dmoment_starpage');
  assert.equal(exported[0].frequency, 28);

  // 4) 묶음 계약 v0.1 검증기 통과
  const outBundle = buildQuestionAiPerceptionBundle({
    bundleId: 'kpl-qap-20270202-fpwp06',
    projectId: 'dmoment-persona-loop',
    objectVersion: 1,
    occurredFrom: '2027-02-01T00:00:00Z',
    occurredTo: '2027-02-02T00:00:00Z',
    availableAt: '2027-02-02T01:00:00Z',
    measurementCondition: null,
    questions: exported,
    perceptionProfiles: [],
    featureEnabled: true,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'fpwp06-bundle-'));
  const tmpFile = path.join(tmpDir, `${outBundle.header.bundle_id}.json`);
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(outBundle, null, 2), 'utf8');
    const out = execFileSync('python', [VALIDATE_BUNDLES_SCRIPT, tmpFile], { encoding: 'utf8' });
    assert.ok(out.length >= 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function testTcFp19AlignedProfilesFromRankingRun() {
  // ADR-0049 채택 전 기본 OFF 확인
  assert.equal(isFanPriorRankingReuseEnabled(), false);

  const sampleInput = {
    correlationId: 'cyc-2027-01-test',
    scopeId: 'ws-demo',
    entityId: 'kt:artist_group:virtual-a',
    entityType: 'group' as const,
    rankingKind: 'kpop' as const,
    cycleId: '2027-01-test',
    parcelSetId: 'RPS-KPOP-2027-01',
    revision: 1,
    locale: 'en',
    market: 'US',
    modelFamily: 'family-x',
    modelVersion: 'x-2026-12',
    observedAt: '2027-01-08T00:00:00Z',
    observedFrom: '2027-01-06T00:00:00Z',
    observedTo: '2027-01-08T00:00:00Z',
    promptVersion: 'kpop-q-r1',
    searchEnabled: true,
    nResponses: 12,
    verdict6: { correct: 8, outdated: 2, confused: 2 },
    stability: 'stable' as const,
    top1FlipRate: 0.2,
    engineOverlapTop5: 3,
    repeats: 3,
    metrics: [
      {
        metricId: 'L1_accurate_profile',
        numerator: 8,
        denominator: 12,
        estimate: 0.6667,
        ciLow: 0.4,
        ciHigh: 0.9,
        method: 'bootstrap95_5000',
      },
    ],
    attributes: [{ key: 'group.genre', value: 'pop', support_n: 8 }],
    dataOrigin: 'measured' as const,
  };

  assert.throws(
    () => buildAlignedProfilesFromRankingRun(sampleInput),
    FanPriorFeatureDisabledError
  );

  const aligned = buildAlignedProfilesFromRankingRun(sampleInput, {
    reuseRankingEnabled: true,
  });

  // 1.1 기록 검증 통과 및 묶음 프로필 값 일치
  const checkedV11 = validateAiPerceptionProfileV11(aligned.v11Record);
  assert.equal(aligned.taggedProfile.profileSource, 'ranking_reuse');
  assert.equal(aligned.taggedProfile.v11ExportEligible, true);
  assert.deepEqual(aligned.taggedProfile.parcelSetRef, {
    parcel_set_id: 'RPS-KPOP-2027-01',
    revision: 1,
  });
  assert.equal(aligned.taggedProfile.profile.entity_id, checkedV11.payload.entity_ref);
  assert.equal(aligned.taggedProfile.profile.lang, checkedV11.payload.locale);
  assert.equal(aligned.taggedProfile.profile.model, checkedV11.payload.model_version);
  assert.equal(aligned.taggedProfile.profile.n_responses, checkedV11.payload.metrics[0].denominator);
  assert.equal(aligned.taggedProfile.profile.verdict6.correct, checkedV11.payload.metrics[0].numerator);
}

async function testTcFp20SeparateMeasurementBlockedAndRatioReport() {
  const separate = buildSeparateMeasurementProfile({
    entity_id: 'ent:virtual-group-a',
    entity_type: 'group',
    lang: 'en',
    model: 'x-2026-12',
    observed_at: '2027-01-08T00:00:00Z',
    n_responses: 6,
    verdict6: { correct: 4, honest_unknown: 2 },
    stability: 'stable',
    attributes: [],
  });
  assert.equal(separate.profileSource, 'separate_measurement');
  assert.equal(separate.parcelSetRef, null);
  assert.equal(separate.v11ExportEligible, false);

  assert.throws(
    () => assertEligibleForV11ProfileExport(separate),
    (err: unknown) => err instanceof FanPriorFirewallError && err.code === 'SEPARATE_MEASUREMENT_NOT_ALLOWED_IN_V11'
  );

  // ADR-0049 반증 조건 비율 보고
  const okReport = computeSeparateVsRankingQuestionRatio([
    { entityId: 'ent:virtual-a', rankingQuestionCount: 10, separateQuestionCount: 2 },
    { entityId: 'ent:virtual-b', rankingQuestionCount: 10, separateQuestionCount: 4 },
    { entityId: 'ent:virtual-c', rankingQuestionCount: 5, separateQuestionCount: 7 },
  ]);
  assert.equal(okReport.targetsWithMoreSeparate, 1);
  assert.equal(okReport.adr0049FalsificationTriggered, false);

  const triggeredReport = computeSeparateVsRankingQuestionRatio([
    { entityId: 'ent:virtual-a', rankingQuestionCount: 5, separateQuestionCount: 8 },
    { entityId: 'ent:virtual-b', rankingQuestionCount: 6, separateQuestionCount: 9 },
  ]);
  assert.equal(triggeredReport.targetsWithMoreSeparate, 2);
  assert.equal(triggeredReport.adr0049FalsificationTriggered, true);
}

async function testTcFp21SimulatedOriginBlockedDynamicAndStatic() {
  // 동적 차단
  for (const bad of [
    { data_origin: 'simulated' },
    { origin: 'synthetic' },
    { origin: 'elicitation' },
  ]) {
    assert.throws(
      () => assertNotSimulatedDataOrigin(bad),
      (err: unknown) => err instanceof FanPriorFirewallError && err.code === 'SIMULATED_ORIGIN_FORBIDDEN'
    );
  }
  assert.doesNotThrow(() => assertNotSimulatedDataOrigin({ data_origin: 'measured' }));
  assert.doesNotThrow(() => assertNotSimulatedDataOrigin({ data_origin: 'computed' }));

  // 정적 차단: 순위 계산/1.1 기록 경로에 ai_fan_prior·elicitation·simulated 유입 경로 0건
  const rankingsDir = path.resolve(ROOT, 'lib/kplacelab2/rankings');
  for (const file of fs.readdirSync(rankingsDir)) {
    if (!file.endsWith('.ts')) continue;
    const src = fs.readFileSync(path.join(rankingsDir, file), 'utf8');
    assert.equal(
      /ai_fan_prior|elicitation|data_origin\s*:\s*['"]simulated['"]/.test(src),
      false,
      `lib/kplacelab2/rankings/${file}: simulated/ai_fan_prior 유입 경로 감지`
    );
  }

  // bundle-writer.ts 에 ai_fan_prior: [] 고정 유지
  const writerSrc = fs.readFileSync(path.resolve(ROOT, 'lib/fan-prior/bundle-writer.ts'), 'utf8');
  assert.ok(writerSrc.includes('ai_fan_prior: []'));
  assert.ok(writerSrc.includes("data_origin: 'measured'"));
}

async function testTcFp22NoPersonaStructureKeys() {
  for (const key of [
    'persona_layer',
    'identity_layer',
    'judgment_policy',
    'affect_layer',
    'affect_profile',
    'persona_structure',
    'ai_entity_persona',
  ]) {
    assert.throws(
      () => assertNoPersonaStructureKeys({ [key]: { demo: true } }),
      (err: unknown) => err instanceof FanPriorFirewallError && err.code === 'FORBIDDEN_PERSONA_STRUCTURE_KEY'
    );
  }

  const bundle = buildQuestionAiPerceptionBundle({
    bundleId: 'kpl-qap-20270202-nopersona',
    projectId: 'dmoment-persona-loop',
    objectVersion: 1,
    occurredFrom: '2027-02-01T00:00:00Z',
    occurredTo: '2027-02-02T00:00:00Z',
    availableAt: '2027-02-02T01:00:00Z',
    measurementCondition: null,
    questions: [],
    perceptionProfiles: [],
    featureEnabled: true,
  });
  assert.doesNotThrow(() => assertNoPersonaStructureKeys(bundle));
}

async function testTcFp23NewcomerLadderL0ToL4AndL5Blocked() {
  const sample = {
    numerator: 4,
    denominator: 10,
    estimate: 0.4,
    ciLow: 0.2,
    ciHigh: 0.65,
    method: 'bootstrap95_5000',
  };

  const metrics = buildNewcomerLadderV11Metrics({
    l0: sample,
    l1: sample,
    l2: sample,
    l3: sample,
    l4: sample,
  });
  assert.equal(metrics.length, 5);
  assert.deepEqual(
    metrics.map((m) => m.metric_id),
    [
      'L0_existence_awareness',
      'L1_accurate_profile',
      'L2_discovery_inclusion',
      'L3_connection_rate',
      'L4_action_reach',
    ]
  );
  assert.equal(metrics.some((m) => m.metric_id.startsWith('L5')), false);

  // L0~L4 를 1.1 ai_perception_profile 에 실어 검증 통과 확인
  assert.doesNotThrow(() =>
    validateAiPerceptionProfileV11({
      record_id: 'kpl-app-ladder-test',
      contract_version: '1.1',
      producer: 'kplacelab',
      correlation_id: 'cyc-2027-03',
      scope_id: 'ws-demo',
      effective_at: '2027-03-01T00:00:00Z',
      recorded_at: '2027-03-01T00:05:00Z',
      payload: {
        entity_ref: 'kt:artist_group:virtual-a',
        ranking_kind: 'kpop',
        cycle_id: '2027-03',
        parcel_set_ref: { parcel_set_id: 'RPS-KPOP-2027-03', revision: 1 },
        locale: 'en',
        market: 'US',
        model_family: 'family-x',
        model_version: 'x-2027-02',
        metrics,
        stability: { top1_flip_rate: 0.18, engine_overlap_top5: 4, repeats: 3 },
        measurement_condition: {
          prompt_version: 'kpop-q-r2',
          search_enabled: true,
          observed_from: '2027-02-20T00:00:00Z',
          observed_to: '2027-02-22T00:00:00Z',
        },
        data_origin: 'measured',
        contains_personal_data: false,
      },
    })
  );

  // 미검증 L5 차단
  assert.throws(
    () =>
      buildNewcomerLadderV11Metrics({
        l0: sample,
        l1: sample,
        l2: sample,
        l3: sample,
        l4: sample,
        l5: sample,
        l5CoreVerified: false,
      }),
    (err: unknown) => err instanceof FanPriorFirewallError && err.code === 'L5_UNVERIFIED_FORBIDDEN'
  );
}

async function main() {
  console.log('====================================================');
  console.log('  FPWP06 fan-prior v0.2 시험 실행 (TC-FP-18~23)');
  console.log('====================================================');

  const tests = [
    { name: 'TC-FP-18: 전환일 뒤 직접 반입 거부 · BSW 필지 번호 매핑 · validate_bundles.py', fn: testTcFp18CutoverRejectsDirectAndMapsBswParcelId },
    { name: 'TC-FP-19: ADR-0049 기본 OFF · 순위 회차 재사용 프로필 값 일치', fn: testTcFp19AlignedProfilesFromRankingRun },
    { name: 'TC-FP-20: 따로 측정 1.1 차단 · 질문 수 비율 / 반증 조건', fn: testTcFp20SeparateMeasurementBlockedAndRatioReport },
    { name: 'TC-FP-21: simulated 값 유입 차단 (동적 + 정적 검사)', fn: testTcFp21SimulatedOriginBlockedDynamicAndStatic },
    { name: 'TC-FP-22: fan-prior 산출물 페르소나 층 필드 0건 및 주입 거부', fn: testTcFp22NoPersonaStructureKeys },
    { name: 'TC-FP-23: 신인 사다리 L0~L4 1.1 지표 · 미검증 L5 차단', fn: testTcFp23NewcomerLadderL0ToL4AndL5Blocked },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (오프라인 가상 데이터)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] FPWP06 시험 실패:', err);
  process.exit(1);
});
