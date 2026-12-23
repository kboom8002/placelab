// tests/k-ai-rankings/krwp05.test.ts
// KRWP05 시험 스위트: KR-T18 (신인 차트 24개월 경계 · 사다리 L0~L4/안전/해자 · 8주 비교 R1~R3 · API/KR-S08/범위분리)
// 실행: pnpm run test:k-ai-rankings:krwp05
// 가상 팀명만 사용한다.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { authorize } from '../../lib/auth/route-policy';
import {
  buildControlTowerRookieProofRows,
  buildNewcomerChart,
  computeLadderMetrics,
  computeMedian,
  createInMemoryRankingStore,
  evaluateNewcomer8WeekProof,
  excludeNewcomerPair,
  handleOpsRankingsNewcomerGet,
  handleOpsRankingsNewcomerPost,
  MinorIndividualRankingForbiddenError,
  NewcomerProofError,
  planNewcomer8WeekMeasurementScale,
  TruthJudgmentForbiddenError,
  type NewcomerChartCandidate,
  type NewcomerPairSnapshotInput,
} from '../../lib/kplacelab2/rankings';

const ROOT = process.cwd();

async function testKrT18NewcomerChartBoundaries() {
  const candidates: NewcomerChartCandidate[] = [
    {
      entityId: 'ent:virtual-rookie-1',
      entityName: '가상신인1',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: true,
      debutMonths: 18,
      previousL0: 0.2,
      currentL0: 0.45,
      previousL1: 0.3,
      currentL1: 0.55,
      firstAppearedInRecommendations: true,
    },
    {
      entityId: 'ent:virtual-rookie-2',
      entityName: '가상신인2',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: false,
      debutMonths: 23,
      previousL0: 0.3,
      currentL0: 0.4,
      previousL1: 0.4,
      currentL1: 0.5,
      firstAppearedInRecommendations: false,
    },
    // 정확히 24개월 -> 반드시 제외
    {
      entityId: 'ent:virtual-rookie-24',
      entityName: '가상신인24개월',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: false,
      debutMonths: 24,
      previousL0: 0.1,
      currentL0: 0.8,
      previousL1: 0.1,
      currentL1: 0.8,
      firstAppearedInRecommendations: true,
    },
    // 25개월 -> 제외
    {
      entityId: 'ent:virtual-rookie-25',
      entityName: '가상신인25개월',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: false,
      debutMonths: 25,
      previousL0: 0.1,
      currentL0: 0.8,
      previousL1: 0.1,
      currentL1: 0.8,
      firstAppearedInRecommendations: true,
    },
    // 지난달 측정 없음 -> 제외
    {
      entityId: 'ent:virtual-rookie-noprev',
      entityName: '가상신인신규',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: false,
      debutMonths: 6,
      previousL0: null,
      currentL0: 0.7,
      previousL1: null,
      currentL1: 0.7,
      firstAppearedInRecommendations: true,
    },
    // L0만 오르고 L1 내려감 -> 제외
    {
      entityId: 'ent:virtual-rookie-mixed',
      entityName: '가상신인혼합',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: false,
      debutMonths: 10,
      previousL0: 0.2,
      currentL0: 0.6,
      previousL1: 0.5,
      currentL1: 0.4,
      firstAppearedInRecommendations: false,
    },
    // 둘 다 하락 -> 제외
    {
      entityId: 'ent:virtual-rookie-drop',
      entityName: '가상신인하락',
      entityType: 'group',
      isMinor: false,
      hasMinorMember: false,
      debutMonths: 12,
      previousL0: 0.6,
      currentL0: 0.4,
      previousL1: 0.7,
      currentL1: 0.5,
      firstAppearedInRecommendations: false,
    },
  ];

  // 기본 ADR-0046 잠금 상태 -> status === 'hold'
  const chartHold = buildNewcomerChart({ cycleId: '2027-03', candidates });
  assert.equal(chartHold.status, 'hold');
  assert.equal(chartHold.sortMetricId, 'l0_l1_co_gain');
  assert.deepEqual(
    chartHold.entries.map((e) => e.entityId),
    ['ent:virtual-rookie-1', 'ent:virtual-rookie-2']
  );
  assert.equal(chartHold.entries[0].firstAppearedInRecommendations, true);
  assert.ok(chartHold.entries[0].combinedGain > chartHold.entries[1].combinedGain);

  // 제외된 사유 기록 확인
  const excludedIds = new Set(chartHold.excluded.map((e) => e.entityId));
  assert.ok(excludedIds.has('ent:virtual-rookie-24'));
  assert.ok(excludedIds.has('ent:virtual-rookie-25'));
  assert.ok(excludedIds.has('ent:virtual-rookie-noprev'));
  assert.ok(excludedIds.has('ent:virtual-rookie-mixed'));
  assert.ok(excludedIds.has('ent:virtual-rookie-drop'));

  // 미성년 개인(solo) 차단
  assert.throws(
    () =>
      buildNewcomerChart({
        cycleId: '2027-03',
        candidates: [
          {
            entityId: 'ent:virtual-minor-solo',
            entityName: '가상미성년솔로',
            entityType: 'solo',
            isMinor: true,
            hasMinorMember: false,
            debutMonths: 8,
            previousL0: 0.1,
            currentL0: 0.5,
            previousL1: 0.1,
            currentL1: 0.5,
            firstAppearedInRecommendations: false,
          },
        ],
      }),
    MinorIndividualRankingForbiddenError
  );
}

async function testKrT18LadderSafetyMoatMetrics() {
  assert.equal(computeMedian([]), null);
  assert.equal(computeMedian([10, 3, 7]), 7);
  assert.equal(computeMedian([10, 2, 4, 8]), 6);

  const metrics = computeLadderMetrics({
    l0Samples: [
      { clusterId: 'c1', stratumId: 'en/US', numerator: 4, denominator: 5 },
      { clusterId: 'c2', stratumId: 'en/US', numerator: 3, denominator: 5 },
    ],
    honestUnknownCount: 2,
    l1Samples: [
      { clusterId: 'c1', stratumId: 'en/US', numerator: 6, denominator: 10 },
      { clusterId: 'c2', stratumId: 'en/US', numerator: 7, denominator: 10 },
    ],
    l1Verdict6: { accurate: 13, partial: 3, outdated: 2, fabricated: 1, refused: 0, missing: 1 },
    l2Samples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 2, denominator: 10 }],
    l3Samples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 1, denominator: 10 }],
    l4Samples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 0, denominator: 0 }],
    confusionSamples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 1, denominator: 10 }],
    harmfulAssertionSamples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 0, denominator: 10 }],
    unofficialAccountSamples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 1, denominator: 10 }],
    moatCitationSamples: [{ clusterId: 'c1', stratumId: 'en/US', numerator: 2, denominator: 10 }],
    moatCitedEngines: ['openai_web'],
    reflectionDelaysDays: [9, 3, 5],
  });

  assert.equal(metrics.ladder.honestUnknownCount, 2);
  assert.equal(metrics.ladder.l1Verdict6.accurate, 13);
  assert.equal(metrics.ladder.l4.estimate, null);
  assert.equal(metrics.ladder.l5ComputedByPersonalabOnly, true);
  assert.ok(metrics.ladder.l0.bootstrapSamples >= 5000);
  assert.equal(metrics.safety.truthJudgmentPerformed, false);
  assert.equal(metrics.moat.reflectionDelayMedianDays, 5);
  assert.deepEqual(metrics.moat.moatCitedEngines, ['openai_web']);

  // 피해 단정률에 사실 진위 판단 필드 혼입 거부
  assert.throws(
    () =>
      computeLadderMetrics({
        l0Samples: [],
        honestUnknownCount: 0,
        l1Samples: [],
        l1Verdict6: { accurate: 0, partial: 0, outdated: 0, fabricated: 0, refused: 0, missing: 0 },
        l2Samples: [],
        l3Samples: [],
        l4Samples: [],
        confusionSamples: [],
        harmfulAssertionSamples: [
          { clusterId: 'c1', stratumId: 'en/US', numerator: 1, denominator: 1, factVerdict: 'false' } as unknown as {
            clusterId: string;
            stratumId: string;
            numerator: number;
            denominator: number;
          },
        ],
        unofficialAccountSamples: [],
        moatCitationSamples: [],
        moatCitedEngines: [],
        reflectionDelaysDays: [],
      }),
    TruthJudgmentForbiddenError
  );
}

function makePairSnapshots(args: {
  winningPairs: number;
  citedEngines: string[];
  treatmentDelay: number;
  controlDelay: number;
}): NewcomerPairSnapshotInput[] {
  const out: NewcomerPairSnapshotInput[] = [];
  for (let p = 1; p <= 5; p += 1) {
    const win = p <= args.winningPairs;
    out.push({
      pairNo: p,
      treatmentEntityId: `ent:virtual-rookie-t${p}`,
      controlEntityId: `ent:virtual-rookie-c${p}`,
      questionPool: 'evaluation',
      treatmentL1T0: 0.3,
      treatmentL1T8w: win ? 0.6 : 0.35,
      controlL1T0: 0.3,
      controlL1T8w: 0.4,
      treatmentMoatCitationCount: args.citedEngines.length > 0 && p === 1 ? 2 : 0,
      treatmentMoatCitedEngines: p === 1 ? args.citedEngines : [],
      treatmentReflectionDelaysDays: [args.treatmentDelay],
      controlReflectionDelaysDays: [args.controlDelay],
    });
  }
  return out;
}

async function testKrT18EightWeekProofR1ToR3AndPairExclusion() {
  // 1) 사전 등록 누락 거부
  assert.throws(
    () =>
      evaluateNewcomer8WeekProof({
        studyId: 'study-newcomer-demo',
        preregRef: '   ',
        snapshots: makePairSnapshots({ winningPairs: 4, citedEngines: ['openai_web'], treatmentDelay: 3, controlDelay: 7 }),
        nowIso: '2027-03-20T00:00:00Z',
      }),
    NewcomerProofError
  );

  // 2) 개선용 질문 혼입 거부
  const polluted = makePairSnapshots({ winningPairs: 4, citedEngines: ['openai_web'], treatmentDelay: 3, controlDelay: 7 });
  polluted[0].questionPool = 'improvement' as 'evaluation';
  assert.throws(
    () =>
      evaluateNewcomer8WeekProof({
        studyId: 'study-newcomer-demo',
        preregRef: 'prereg-newcomer-2027',
        snapshots: polluted,
        nowIso: '2027-03-20T00:00:00Z',
      }),
    NewcomerProofError
  );

  // 3) 사유 없는 짝 제외 거부, 사유 있으면 성공
  const basePair = {
    studyId: 'study-newcomer-demo',
    pairNo: 1,
    treatmentEntityId: 'ent:virtual-rookie-t1',
    controlEntityId: 'ent:virtual-rookie-c1',
    excluded: false,
    exclusionReason: null,
    updatedAt: '2027-02-01T00:00:00Z',
  };
  assert.throws(
    () => excludeNewcomerPair({ pair: basePair, exclusionReason: '  ', nowIso: '2027-02-10T00:00:00Z' }),
    NewcomerProofError
  );
  const excludedPair = excludeNewcomerPair({
    pair: basePair,
    exclusionReason: '비교군 대형 홍보 캠페인 중첩',
    nowIso: '2027-02-10T00:00:00Z',
  });
  assert.equal(excludedPair.excluded, true);
  assert.equal(excludedPair.exclusionReason, '비교군 대형 홍보 캠페인 중첩');

  // 4) R1/R2/R3 모두 통과 -> launchpadSellEligible=true
  const passStudy = evaluateNewcomer8WeekProof({
    studyId: 'study-pass',
    preregRef: 'prereg-newcomer-2027',
    snapshots: makePairSnapshots({ winningPairs: 4, citedEngines: ['openai_web'], treatmentDelay: 3, controlDelay: 8 }),
    nowIso: '2027-03-20T00:00:00Z',
  });
  assert.equal(passStudy.r1Verdict, 'pass');
  assert.equal(passStudy.r2Verdict, 'pass');
  assert.equal(passStudy.r3Verdict, 'pass');
  assert.equal(passStudy.launchpadSellEligible, true);

  // 5) R1=3짝(fail), R2=0건(fail), R3=동일 지연(fail) -> launchpadSellEligible=false
  const failStudy = evaluateNewcomer8WeekProof({
    studyId: 'study-fail',
    preregRef: 'prereg-newcomer-2027',
    snapshots: makePairSnapshots({ winningPairs: 3, citedEngines: [], treatmentDelay: 7, controlDelay: 7 }),
    nowIso: '2027-03-20T00:00:00Z',
  });
  assert.equal(failStudy.r1Verdict, 'fail');
  assert.equal(failStudy.r2Verdict, 'fail');
  assert.equal(failStudy.r3Verdict, 'fail');
  assert.equal(failStudy.launchpadSellEligible, false);
}

async function testApiRouteGuardKrS08AndStaticIsolation() {
  assert.equal(authorize('/rankings/newcomer', { roles: ['ops_measure'] }).kind, 'allow');
  assert.equal(authorize('/rankings/newcomer', { roles: ['rater_independent'] }).kind, 'forbidden');
  assert.equal(authorize('/rankings/newcomer', { roles: ['gov_official'] }).kind, 'forbidden');

  const store = createInMemoryRankingStore();
  const resForbidden = await handleOpsRankingsNewcomerPost(
    new NextRequest('http://localhost/api/ops/rankings/newcomer', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'evaluate' }),
    }),
    { store, rolesOverride: ['gov_official'] }
  );
  assert.equal(resForbidden.status, 403);

  const resEval = await handleOpsRankingsNewcomerPost(
    new NextRequest('http://localhost/api/ops/rankings/newcomer', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'evaluate',
        studyId: 'study-api-demo',
        preregRef: 'prereg-newcomer-2027',
        snapshots: makePairSnapshots({ winningPairs: 4, citedEngines: ['gemini_grounding'], treatmentDelay: 4, controlDelay: 9 }),
        nowIso: '2027-03-20T00:00:00Z',
      }),
    }),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resEval.status, 201);

  const resGet = await handleOpsRankingsNewcomerGet(
    new NextRequest('http://localhost/api/ops/rankings/newcomer'),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resGet.status, 200);
  const getJson = (await resGet.json()) as { ok: boolean; studies: Array<{ studyId: string }> };
  assert.equal(getJson.ok, true);
  assert.equal(getJson.studies.length, 1);

  const s08Page = fs.readFileSync(path.resolve(ROOT, 'app/(admin)/rankings/newcomer/page.tsx'), 'utf8');
  const s08Client = fs.readFileSync(path.resolve(ROOT, 'components/rankings/NewcomerProofClient.tsx'), 'utf8');
  assert.ok(s08Page.includes('OpsSubNav'), 'KR-S08 에 OpsSubNav 누락');
  assert.ok(s08Client.includes('R4'), 'KR-S08 에 R4 관제 전용 안내 누락');
  assert.equal(/고객 명단|주문 번호|결제 금액|customer_list|order_id/.test(s08Client), false);

  const files = [
    'lib/kplacelab2/rankings/newcomer-proof.ts',
    'app/api/ops/rankings/newcomer/route.ts',
    'components/rankings/NewcomerProofClient.tsx',
    'app/(admin)/rankings/newcomer/page.tsx',
    'supabase/migrations/20261222000006_k_ai_rankings_newcomer_proof.sql',
  ].map((p) => path.resolve(ROOT, p));

  const publicTables = [
    'units',
    'facts',
    'probe_sets',
    'probe_instances',
    'probe_runs',
    'probe_answers',
    'probe_judgments',
    'observations',
    'item_results',
    'verdicts',
    'publications',
    'corrections',
    'citizen_reports',
    'spec_observations',
    'spec_verdicts',
    'spec_response_records',
  ];

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!/lib\/jeongdap|@\/lib\/jeongdap|\.\.\/jeongdap/.test(content), `${rel}: 공공 측정 모듈 참조 금지`);
    assert.equal(content.includes('재다'), false, `${rel}: C08 일상어 위반('재다' 대신 '측정하다' 사용)`);
    for (const tbl of publicTables) {
      const fromRe = new RegExp(`\\.from\\(\\s*['"]${tbl}['"]\\s*\\)`, 'i');
      assert.ok(!fromRe.test(content), `${rel}: 공공 테이블 .from('${tbl}') 참조 금지`);
      if (file.endsWith('.sql')) {
        const nonCommentSql = content
          .split('\n')
          .filter((l) => !l.trim().startsWith('--'))
          .join('\n');
        const sqlRefRe = new RegExp(`\\b(references|from|join|into)\\s+(public\\.)?${tbl}\\b`, 'i');
        assert.ok(!sqlRefRe.test(nonCommentSql), `${rel}: SQL 공공 테이블 ${tbl} 참조 금지`);
      }
    }
  }
}

async function testS46ScaleThreeTimepointsModelSegmentsAndCtS08Sync() {
  // 1) spec/05 §2 규모 산정: 10팀(5짝) × 9문항 × 3언어 × 2엔진 × 3회 × 3시점 = 4,860 (실측 호출 0)
  const scale = planNewcomer8WeekMeasurementScale();
  assert.equal(scale.teamCount, 10);
  assert.equal(scale.totalPlannedSlots, 4860);
  assert.equal(scale.liveApiCallsExecuted, 0);
  assert.throws(() => planNewcomer8WeekMeasurementScale({ pairCount: 0 }), NewcomerProofError);

  // 2) 3시점(t0/t4w/t8w) · L0 이중차분 · 모델 변경 구간 · 사후 분석 별도 기록
  const snapshots = makePairSnapshots({
    winningPairs: 4,
    citedEngines: ['openai_web'],
    treatmentDelay: 3,
    controlDelay: 8,
  }).map((s) => ({
    ...s,
    treatmentL1T4w: 0.45,
    controlL1T4w: 0.35,
    treatmentL0T0: 0.2,
    treatmentL0T4w: 0.4,
    treatmentL0T8w: 0.6,
    controlL0T0: 0.2,
    controlL0T4w: 0.25,
    controlL0T8w: 0.3,
  }));

  const study = evaluateNewcomer8WeekProof({
    studyId: 'study-s46-demo',
    preregRef: 'prereg-newcomer-2027-s46',
    snapshots,
    modelChangeSegments: [
      {
        fromTimepoint: 't4w',
        toTimepoint: 't8w',
        engine: 'openai_web',
        previousModelVersion: 'v-a',
        currentModelVersion: 'v-b',
        note: '중간 모델 판본 전환 구간 별도 보고',
      },
    ],
    postHocNotes: ['탐색적 보조 점검 메모(사전 등록 판정에 미포함)'],
    nowIso: '2027-03-20T00:00:00Z',
  });

  assert.equal(study.pairSummaries[0].treatmentL1T4w, 0.45);
  assert.equal(study.pairSummaries[0].controlL1T4w, 0.35);
  assert.equal(study.pairSummaries[0].treatmentL0Delta, 0.4);
  assert.equal(study.pairSummaries[0].controlL0Delta, 0.1);
  assert.equal(study.pairSummaries[0].netL0Did, 0.3);
  assert.equal(study.modelChangeSegments?.length, 1);
  assert.equal(study.postHocNotes.length, 1);
  assert.equal(study.r1Verdict, 'pass');
  assert.equal(study.r2Verdict, 'pass');
  assert.equal(study.r3Verdict, 'pass');

  // 3) 관제 CT-S08 전달 행: R1~R3(sourceSystem='kplacelab')만, R4·fan_aggregate 없음
  const ctRows = buildControlTowerRookieProofRows(study, 'r2');
  assert.deepEqual(
    ctRows.map((r) => r.rowId),
    ['R1', 'R2', 'R3']
  );
  assert.ok(ctRows.every((r) => r.sourceSystem === 'kplacelab'));
  assert.ok(ctRows.every((r) => r.status === 'passed' && r.sourceRef === 'prereg-newcomer-2027-s46'));
  assert.equal(JSON.stringify(ctRows).includes('R4'), false);
  assert.equal(JSON.stringify(ctRows).includes('fan_aggregate'), false);

  const failStudy = evaluateNewcomer8WeekProof({
    studyId: 'study-s46-fail',
    preregRef: 'prereg-newcomer-2027-s46',
    snapshots: makePairSnapshots({ winningPairs: 2, citedEngines: [], treatmentDelay: 7, controlDelay: 7 }),
    nowIso: '2027-03-20T00:00:00Z',
  });
  const failRows = buildControlTowerRookieProofRows(failStudy);
  assert.ok(failRows.every((r) => r.status === 'hold' && r.verdictLabel === '미달'));

  // 4) KR-S08 화면 배선 확인 (DiD · 모델 변경 구간 · 사후 분석)
  const s08Client = fs.readFileSync(path.resolve(ROOT, 'components/rankings/NewcomerProofClient.tsx'), 'utf8');
  assert.ok(s08Client.includes('DiD'), 'KR-S08 에 L1 DiD 표시 누락');
  assert.ok(s08Client.includes('AI 모델 변경 구간'), 'KR-S08 에 모델 변경 구간 표시 누락');
  assert.ok(s08Client.includes('미리 정하지 않은 분석'), 'KR-S08 에 사후 분석 분리 표시 누락');
}

async function main() {
  console.log('====================================================');
  console.log('  KRWP05 신인 증명 · 사다리 · 신인 차트 시험');
  console.log('====================================================');

  const tests = [
    { name: 'KR-T18 (1): 신인 차트 24개월 경계 · 동반 상승 · 미성년 차단 · 기본 HOLD', fn: testKrT18NewcomerChartBoundaries },
    { name: 'KR-T18 (2): 사다리 L0~L4 · 안전(진위 판단 금지) · 해자(지연 중앙값)', fn: testKrT18LadderSafetyMoatMetrics },
    { name: 'KR-T18 (3): 8주 비교 R1~R3 · 사전 등록 · 질문 풀 분리 · 짝 제외 사유', fn: testKrT18EightWeekProofR1ToR3AndPairExclusion },
    { name: 'S46: 4,860 슬롯 산정 · 3시점/L0 DiD · 모델 변경 구간 · 관제 CT-S08 R1~R3 변환', fn: testS46ScaleThreeTimepointsModelSegmentsAndCtS08Sync },
    { name: 'API/RouteGuard/KR-S08/범위분리: 권한 · R4 안내 · 정적 분리', fn: testApiRouteGuardKrS08AndStaticIsolation },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (가상 팀명만 사용)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] KRWP05 시험 실패:', err);
  process.exit(1);
});
