// tests/k-ai-rankings/krwp02.test.ts
// KRWP02 시험 스위트: KR-T03, KR-T05, KR-T06, KR-T07 (F27~F30), KR-T12, KR-T17, API/C08/라우트가드/범위분리
// 실행: pnpm run test:k-ai-rankings:krwp02
// 공동 계약 1.1 정본 픽스처는 읽기 전용으로 로드한다.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { authorize, policyFor } from '../../lib/auth/route-policy';
import {
  buildModelChangedOpsEvent,
  buildPrivateAgencyKpopDiagnosis,
  buildPublicKpopErrorTypeAggregate,
  calculateRankingChart,
  CompositeScoreForbiddenError,
  computeGate0Stability,
  computeStratifiedClusterBootstrap,
  createInMemoryRankingStore,
  detectModelVersionChanges,
  handleOpsRankingsChartCalculatePost,
  handlePublicRankingChartGet,
  IncompleteChartMetadataError,
  isTargetBlockedByOpenEvents,
  MinorIndividualRankingForbiddenError,
  OpsEventSchemaError,
  ProhibitedRankingTopicError,
  TruthJudgmentForbiddenError,
  validateOpsEventV11,
  type ChartMetricObservation,
  type OpsEventV11Record,
  type PublicChartMetadata,
  type StoredOpsEventRecord,
} from '../../lib/kplacelab2/rankings';

const ROOT = process.cwd();
const V11_FIXTURES_PATH = 'C:/Users/User/bsw/docs/aeo-sdd/atlas-studio-shared-v1.1/shared/fixtures/v1_1_examples.json';
const FREEZE_HEX = 'acdb73ea65e9718e351442a9e26a1150d639c3761554232fd1efcf3f7e14b90f';

interface V11FixtureEntry {
  id: string;
  case: string;
  kind: string;
  record?: string;
  expect?: string;
  why?: string;
  data?: unknown;
  open_events?: OpsEventV11Record[];
  request?: { decision_kind: string; target_ref: string };
}

function loadV11Fixtures(): Map<string, V11FixtureEntry> {
  const raw = JSON.parse(fs.readFileSync(V11_FIXTURES_PATH, 'utf8')) as { fixtures: V11FixtureEntry[] };
  return new Map(raw.fixtures.map((f) => [f.id, f]));
}

function makeBaseMetadata(overrides?: Partial<PublicChartMetadata>): PublicChartMetadata {
  return {
    cycleId: '2027-01-test',
    rankingKind: 'kpop',
    chartId: 'AV02',
    locale: 'ko',
    market: 'KR',
    parcelSetId: 'RPS-KPOP-2027-01',
    revision: 1,
    freezeSha256: FREEZE_HEX,
    definitionVersion: '1.0',
    dataKind: 'calculated',
    questionCount: 6,
    engines: ['engine-x', 'engine-y'],
    repeats: 3,
    periodStart: '2027-01-01',
    periodEnd: '2027-01-07',
    updatedAt: '2027-01-08T00:00:00Z',
    owner: '측정 책임자',
    nextAction: 'ADR-0046 채택 여부 확인',
    ...overrides,
  };
}

function makeSampleObservations(
  entities: Array<{
    entityId: string;
    entityName: string;
    engineHits: Record<string, { num: number; den: number }>;
  }>,
  modelVersions: Record<string, string> = { 'engine-x': 'x-2026-12', 'engine-y': 'y-2026-12' }
): ChartMetricObservation[] {
  const rows: ChartMetricObservation[] = [];
  for (const ent of entities) {
    for (const [engine, hd] of Object.entries(ent.engineHits)) {
      for (const parcelNo of [1, 2, 3]) {
        rows.push({
          entityId: ent.entityId,
          entityName: ent.entityName,
          parcelId: `P-0${parcelNo}`,
          clusterId: `CL-${parcelNo}`,
          stratumId: 'ko/KR',
          engine,
          modelVersion: modelVersions[engine] ?? 'v1',
          repeatNo: 1,
          numerator: hd.num,
          denominator: hd.den,
          sideMetrics: {
            source_support: { numerator: Math.min(hd.num, hd.den), denominator: hd.den },
          },
        });
      }
    }
  }
  return rows;
}

async function testKrT03SingleSortMetricAndForbiddenTopics() {
  const observations = makeSampleObservations([
    {
      entityId: 'ent:virtual-group-a',
      entityName: '가상그룹A',
      engineHits: { 'engine-x': { num: 9, den: 10 }, 'engine-y': { num: 8, den: 10 } },
    },
    {
      entityId: 'ent:virtual-group-b',
      entityName: '가상그룹B',
      engineHits: { 'engine-x': { num: 5, den: 10 }, 'engine-y': { num: 4, den: 10 } },
    },
  ]);

  const chart = calculateRankingChart({
    metadata: makeBaseMetadata(),
    sortMetricId: 'mention_rate',
    observations,
    sideMetricIds: ['source_support'],
    seed: 202701,
  });

  // 단일 정렬 지표 + 보조 지표 분리 열
  assert.equal(chart.sortMetricId, 'mention_rate');
  assert.equal(chart.rows.length, 2);
  assert.ok('source_support' in chart.rows[0].sideMetrics);

  // 출력 JSON 어디에도 종합 점수 키가 없어야 함
  const serialized = JSON.stringify(chart);
  for (const forbiddenKey of [
    'composite_score',
    'total_score',
    'kaivi_index',
    'overall_score',
    'weighted_index',
    'combined_score',
  ]) {
    assert.equal(serialized.includes(forbiddenKey), false, `종합 점수 키(${forbiddenKey})가 출력에 섞였습니다`);
    assert.throws(
      () =>
        calculateRankingChart({
          metadata: makeBaseMetadata(),
          sortMetricId: forbiddenKey,
          observations,
          seed: 202701,
        }),
      CompositeScoreForbiddenError
    );
  }

  // 보조 지표에 종합 점수 키 주입 거부
  assert.throws(
    () =>
      calculateRankingChart({
        metadata: makeBaseMetadata(),
        sortMetricId: 'mention_rate',
        sideMetricIds: ['composite_score'],
        observations,
        seed: 202701,
      }),
    CompositeScoreForbiddenError
  );

  // 금지 주제 거부
  for (const badTopic of [
    'certification_badge',
    'award',
    'rumor_index',
    'efficacy_ranking',
    'clinic_ranking',
    'minor_individual_ranking',
  ]) {
    assert.throws(
      () =>
        calculateRankingChart({
          metadata: makeBaseMetadata(),
          sortMetricId: 'mention_rate',
          topicTag: badTopic,
          observations,
          seed: 202701,
        }),
      ProhibitedRankingTopicError
    );
  }

  // ADR-0046 미채택 기본 상태에서 계산된 차트 status 는 반드시 'hold'
  assert.equal(chart.status, 'hold');
}

async function testKrT05MetricCompletenessAndBootstrap() {
  // 0/0 분모는 null (NaN/0 금지)
  const zeroRes = computeStratifiedClusterBootstrap({
    metricId: 'mention_rate',
    samples: [{ clusterId: 'c1', stratumId: 'ko/KR', numerator: 0, denominator: 0 }],
    bootstrapSamples: 5000,
    seed: 42,
  });
  assert.equal(zeroRes.estimate, null);
  assert.equal(zeroRes.ciLow, null);
  assert.equal(zeroRes.ciHigh, null);
  assert.equal(zeroRes.numerator, 0);
  assert.equal(zeroRes.denominator, 0);
  assert.equal(zeroRes.bootstrapSamples, 5000);

  // 5,000회 미만 요청은 최소 5,000회로 보정
  const lowBoot = computeStratifiedClusterBootstrap({
    metricId: 'mention_rate',
    samples: [
      { clusterId: 'c1', stratumId: 'ko/KR', numerator: 8, denominator: 10 },
      { clusterId: 'c2', stratumId: 'ko/KR', numerator: 6, denominator: 10 },
      { clusterId: 'c3', stratumId: 'ko/KR', numerator: 9, denominator: 10 },
    ],
    bootstrapSamples: 100,
    seed: 7,
  });
  assert.ok(lowBoot.bootstrapSamples >= 5000);
  assert.ok(lowBoot.estimate !== null && lowBoot.ciLow !== null && lowBoot.ciHigh !== null);
  assert.ok(lowBoot.ciLow <= lowBoot.estimate && lowBoot.estimate <= lowBoot.ciHigh);

  // 필수 메타 누락 시 공개 차트 계산 실패
  const obs = makeSampleObservations([
    {
      entityId: 'ent:virtual-brand-c',
      entityName: '가상브랜드C',
      engineHits: { 'engine-x': { num: 5, den: 10 } },
    },
  ]);

  for (const override of [
    { questionCount: 0 },
    { engines: [] },
    { repeats: 0 },
    { periodStart: '' },
    { periodEnd: '' },
    { parcelSetId: '' },
    { revision: 0 },
    { freezeSha256: 'bad-hash' },
  ]) {
    assert.throws(
      () =>
        calculateRankingChart({
          metadata: makeBaseMetadata({ rankingKind: 'kbeauty', chartId: 'KB-01', ...override }),
          sortMetricId: 'mention_rate',
          observations: obs,
          seed: 1,
        }),
      IncompleteChartMetadataError
    );
  }
}

async function testKrT06OverlapTieAndEngineSplit() {
  // 1) 신뢰 구간 겹침 동률: A와 B는 겹치고 C는 명확히 분리
  const tieObs: ChartMetricObservation[] = [
    // A: cluster 별 편차가 있어 CI 가 넓고 평균 ~0.63
    { entityId: 'ent:virtual-group-a', entityName: '가상그룹A', parcelId: 'P1', clusterId: 'c1', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 8, denominator: 10 },
    { entityId: 'ent:virtual-group-a', entityName: '가상그룹A', parcelId: 'P2', clusterId: 'c2', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 5, denominator: 10 },
    { entityId: 'ent:virtual-group-a', entityName: '가상그룹A', parcelId: 'P3', clusterId: 'c3', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 6, denominator: 10 },
    // B: A와 겹치는 CI (~0.60)
    { entityId: 'ent:virtual-group-b', entityName: '가상그룹B', parcelId: 'P1', clusterId: 'c1', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 7, denominator: 10 },
    { entityId: 'ent:virtual-group-b', entityName: '가상그룹B', parcelId: 'P2', clusterId: 'c2', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 5, denominator: 10 },
    { entityId: 'ent:virtual-group-b', entityName: '가상그룹B', parcelId: 'P3', clusterId: 'c3', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 6, denominator: 10 },
    // C: 명확히 낮은 구간 (~0.10)
    { entityId: 'ent:virtual-group-c', entityName: '가상그룹C', parcelId: 'P1', clusterId: 'c1', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 1, denominator: 10 },
    { entityId: 'ent:virtual-group-c', entityName: '가상그룹C', parcelId: 'P2', clusterId: 'c2', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 1, denominator: 10 },
    { entityId: 'ent:virtual-group-c', entityName: '가상그룹C', parcelId: 'P3', clusterId: 'c3', stratumId: 'ko/KR', engine: 'engine-x', modelVersion: 'x1', repeatNo: 1, numerator: 1, denominator: 10 },
  ];

  const tieChart = calculateRankingChart({
    metadata: makeBaseMetadata({ engines: ['engine-x'] }),
    sortMetricId: 'mention_rate',
    observations: tieObs,
    seed: 99,
  });

  const rowA = tieChart.rows.find((r) => r.entityId === 'ent:virtual-group-a')!;
  const rowB = tieChart.rows.find((r) => r.entityId === 'ent:virtual-group-b')!;
  const rowC = tieChart.rows.find((r) => r.entityId === 'ent:virtual-group-c')!;
  assert.equal(rowA.rank, 1);
  assert.equal(rowB.rank, 1);
  assert.equal(rowA.isTied, true);
  assert.equal(rowB.isTied, true);
  assert.equal(rowC.rank, 3);
  assert.equal(rowC.isTied, false);

  // 2) 엔진 상위 5 겹침 <= 2 -> split_by_engine
  const splitObs = makeSampleObservations([
    { entityId: 'ent:v-1', entityName: '가상1', engineHits: { 'engine-x': { num: 10, den: 10 }, 'engine-y': { num: 1, den: 10 } } },
    { entityId: 'ent:v-2', entityName: '가상2', engineHits: { 'engine-x': { num: 9, den: 10 }, 'engine-y': { num: 2, den: 10 } } },
    { entityId: 'ent:v-3', entityName: '가상3', engineHits: { 'engine-x': { num: 8, den: 10 }, 'engine-y': { num: 3, den: 10 } } },
    { entityId: 'ent:v-4', entityName: '가상4', engineHits: { 'engine-x': { num: 7, den: 10 }, 'engine-y': { num: 4, den: 10 } } },
    { entityId: 'ent:v-5', entityName: '가상5', engineHits: { 'engine-x': { num: 6, den: 10 }, 'engine-y': { num: 5, den: 10 } } },
    { entityId: 'ent:v-6', entityName: '가상6', engineHits: { 'engine-x': { num: 5, den: 10 }, 'engine-y': { num: 6, den: 10 } } },
    { entityId: 'ent:v-7', entityName: '가상7', engineHits: { 'engine-x': { num: 4, den: 10 }, 'engine-y': { num: 7, den: 10 } } },
    { entityId: 'ent:v-8', entityName: '가상8', engineHits: { 'engine-x': { num: 3, den: 10 }, 'engine-y': { num: 8, den: 10 } } },
    { entityId: 'ent:v-9', entityName: '가상9', engineHits: { 'engine-x': { num: 2, den: 10 }, 'engine-y': { num: 9, den: 10 } } },
    { entityId: 'ent:v-10', entityName: '가상10', engineHits: { 'engine-x': { num: 1, den: 10 }, 'engine-y': { num: 10, den: 10 } } },
  ]);
  const splitChart = calculateRankingChart({
    metadata: makeBaseMetadata({ rankingKind: 'kpoi', chartId: 'KP-01' }),
    sortMetricId: 'mention_rate',
    observations: splitObs,
    seed: 101,
  });
  assert.ok(splitChart.engineOverlapTop5 <= 2);
  assert.equal(splitChart.displayMode, 'split_by_engine');
  assert.equal(splitChart.engineCharts.length, 2);

  // 3) 엔진 상위 5 겹침 >= 3 -> combined_with_engine_tabs
  const alignedObs = makeSampleObservations([
    { entityId: 'ent:a-1', entityName: '가상A1', engineHits: { 'engine-x': { num: 10, den: 10 }, 'engine-y': { num: 10, den: 10 } } },
    { entityId: 'ent:a-2', entityName: '가상A2', engineHits: { 'engine-x': { num: 9, den: 10 }, 'engine-y': { num: 9, den: 10 } } },
    { entityId: 'ent:a-3', entityName: '가상A3', engineHits: { 'engine-x': { num: 8, den: 10 }, 'engine-y': { num: 8, den: 10 } } },
    { entityId: 'ent:a-4', entityName: '가상A4', engineHits: { 'engine-x': { num: 7, den: 10 }, 'engine-y': { num: 7, den: 10 } } },
    { entityId: 'ent:a-5', entityName: '가상A5', engineHits: { 'engine-x': { num: 6, den: 10 }, 'engine-y': { num: 6, den: 10 } } },
  ]);
  const alignedChart = calculateRankingChart({
    metadata: makeBaseMetadata({ rankingKind: 'kbeauty', chartId: 'KB-02' }),
    sortMetricId: 'mention_rate',
    observations: alignedObs,
    seed: 102,
  });
  assert.ok(alignedChart.engineOverlapTop5 >= 3);
  assert.equal(alignedChart.displayMode, 'combined_with_engine_tabs');

  // 4) S42 관문 0 판정 반영: bucket_and_5_repeats -> bucket_only (순위 숫자 없음, 구간 내 가나다순, 반복 5회 권고)
  const bucketObs = makeSampleObservations([
    { entityId: 'ent:b-2', entityName: '가상하', engineHits: { 'engine-x': { num: 9, den: 10 }, 'engine-y': { num: 9, den: 10 } } },
    { entityId: 'ent:b-1', entityName: '가상가', engineHits: { 'engine-x': { num: 8, den: 10 }, 'engine-y': { num: 8, den: 10 } } },
    { entityId: 'ent:b-3', entityName: '가상다', engineHits: { 'engine-x': { num: 5, den: 10 }, 'engine-y': { num: 5, den: 10 } } },
    { entityId: 'ent:b-4', entityName: '가상나', engineHits: { 'engine-x': { num: 2, den: 10 }, 'engine-y': { num: 2, den: 10 } } },
  ]);
  const bucketChart = calculateRankingChart({
    metadata: makeBaseMetadata({ rankingKind: 'kpop', chartId: 'AV02' }),
    sortMetricId: 'mention_rate',
    observations: bucketObs,
    gate0Decision: {
      rankingKind: 'kpop',
      top1FlipRate: 0.35,
      engineOverlapTop5: 4,
      recommendation: 'bucket_and_5_repeats',
      publicFormatLabel: '묶음(반복 5번)',
    },
    seed: 103,
  });
  assert.equal(bucketChart.displayMode, 'bucket_only');
  assert.equal(bucketChart.appliedGate0Recommendation, 'bucket_and_5_repeats');
  assert.equal(bucketChart.recommendedRepeats, 5);
  assert.ok(bucketChart.rows.every((r) => r.rank === null && r.isTied === false && Boolean(r.bucketLabel)));
  const topBucketNames = bucketChart.rows
    .filter((r) => r.bucketLabel === '상위 구간')
    .map((r) => r.entityName);
  assert.deepEqual(topBucketNames, ['가상가', '가상하']);

  // 5) S42 관문 0 판정 반영: split_by_engine -> 엔진 겹침 >= 3 이어도 엔진별 분리 강제
  const forcedSplitChart = calculateRankingChart({
    metadata: makeBaseMetadata({ rankingKind: 'kbeauty', chartId: 'KB-02' }),
    sortMetricId: 'mention_rate',
    observations: alignedObs,
    gate0Decision: {
      rankingKind: 'kbeauty',
      top1FlipRate: 0.15,
      engineOverlapTop5: 2,
      recommendation: 'split_by_engine',
      publicFormatLabel: '엔진별',
    },
    seed: 104,
  });
  assert.equal(forcedSplitChart.displayMode, 'split_by_engine');
  assert.equal(forcedSplitChart.appliedGate0Recommendation, 'split_by_engine');

  // 6) KR-S01 화면에 bucket_only 분기 및 관문 0 묶음 안내 존재
  const s01ViewSrc = fs.readFileSync(
    path.resolve(ROOT, 'components/rankings/PublicRankingChartView.tsx'),
    'utf8'
  );
  assert.ok(s01ViewSrc.includes('bucket_only'));
  assert.ok(s01ViewSrc.includes('관문 0'));
}

async function testKrT07StabilityGateAndOpsEventFixturesF27ToF30() {
  const fx = loadV11Fixtures();
  const f27 = fx.get('F27')!;
  const f28 = fx.get('F28')!;
  const f29 = fx.get('F29')!;
  const f30 = fx.get('F30')!;

  // F27 정상 통과, F28 자유 한글 문장 message_code 거부
  assert.equal(f27.expect, 'valid');
  const validF27 = validateOpsEventV11(f27.data);
  assert.equal(validF27.payload.event_type, 'stability.breach');
  assert.equal(validF27.payload.severity, 'block');
  assert.equal(validF27.payload.message_code, 'top1_flip_over_threshold');

  assert.equal(f28.expect, 'invalid');
  assert.throws(() => validateOpsEventV11(f28.data), OpsEventSchemaError);

  // F29: AV02 차단, F30: AV03 미차단
  const f29Open: StoredOpsEventRecord[] = (f29.open_events ?? []).map((ev) => ({ record: ev, status: 'open' }));
  const f29Check = isTargetBlockedByOpenEvents({
    targetRef: f29.request!.target_ref,
    action: f29.request!.decision_kind,
    openEvents: f29Open,
  });
  assert.equal(f29Check.blocked, true);
  assert.equal(f29Check.blockingEventIds.includes('kpl-ev-0001'), true);

  const f30Open: StoredOpsEventRecord[] = (f30.open_events ?? []).map((ev) => ({ record: ev, status: 'open' }));
  const f30Check = isTargetBlockedByOpenEvents({
    targetRef: f30.request!.target_ref,
    action: f30.request!.decision_kind,
    openEvents: f30Open,
  });
  assert.equal(f30Check.blocked, false);

  // 문턱 0: top1FlipRate > 0.30 -> bucket_and_5_repeats + stability.breach block 이벤트 + 요동 문항 12자 제한
  const longQuestion = '가상그룹A의 대표곡 정보를 해외 팬에게 가장 먼저 소개할 때 무엇을 알려주나요?';
  const stability = computeGate0Stability({
    cycleId: '2027-01-test',
    rankingKind: 'kpop',
    chartId: 'AV02',
    parcelSetId: 'RPS-KPOP-2027-01',
    revision: 1,
    locale: 'ko',
    market: 'KR',
    repeats: 3,
    top1FlipRate: 0.37,
    engineOverlapTop5: 3,
    correlationId: 'cyc-2027-01-test',
    scopeId: 'ws-demo',
    occurredAt: '2027-01-20T10:00:00+09:00',
    questionFlipCandidates: [
      { parcelId: 'P-01', questionText: longQuestion, flipRate: 0.5 },
      { parcelId: 'P-02', questionText: '짧은 질문', flipRate: 0.1 },
    ],
  });

  assert.equal(stability.report.formatRecommendation, 'bucket_and_5_repeats');
  assert.ok(stability.opsEvent !== null);
  const checkedEvent = validateOpsEventV11(stability.opsEvent);
  assert.equal(checkedEvent.payload.event_type, 'stability.breach');
  assert.equal(checkedEvent.payload.severity, 'block');
  assert.equal(checkedEvent.payload.message_code, 'top1_flip_over_threshold');
  assert.deepEqual(checkedEvent.payload.subject_refs, ['chart:kpop:AV02:2027-01-test']);
  assert.equal(stability.report.volatileQuestions[0].parcelId, 'P-01');
  assert.equal(stability.report.volatileQuestions[0].preview12, longQuestion.slice(0, 12));
  assert.ok(stability.report.volatileQuestions[0].preview12.length <= 12);
  assert.equal(JSON.stringify(stability.report).includes(longQuestion), false, '요동 문항 전문이 노출되었습니다');

  // top1FlipRate <= 0.30 이고 engineOverlapTop5 <= 2 -> split_by_engine (block 이벤트 없음)
  const splitStability = computeGate0Stability({
    cycleId: '2027-01-test',
    rankingKind: 'kpoi',
    chartId: 'KP-01',
    parcelSetId: 'RPS-KPOI-2027-01',
    revision: 1,
    locale: 'en',
    market: 'US',
    repeats: 3,
    top1FlipRate: 0.15,
    engineOverlapTop5: 2,
    correlationId: 'cyc-2027-01-test',
    scopeId: 'ws-demo',
    occurredAt: '2027-01-20T10:00:00+09:00',
    questionFlipCandidates: [],
  });
  assert.equal(splitStability.report.formatRecommendation, 'split_by_engine');
  assert.equal(splitStability.opsEvent, null);
}

async function testKrT12ModelVersionChangeStripsMom() {
  const prevModels = { 'engine-x': 'x-2026-11', 'engine-y': 'y-2026-11' };
  const currModels = { 'engine-x': 'x-2026-12', 'engine-y': 'y-2026-11' };

  const changes = detectModelVersionChanges(prevModels, currModels);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].engine, 'engine-x');
  assert.equal(changes[0].previousVersion, 'x-2026-11');
  assert.equal(changes[0].currentVersion, 'x-2026-12');

  const obs = makeSampleObservations(
    [
      {
        entityId: 'ent:virtual-group-a',
        entityName: '가상그룹A',
        engineHits: { 'engine-x': { num: 8, den: 10 }, 'engine-y': { num: 7, den: 10 } },
      },
      {
        entityId: 'ent:virtual-group-b',
        entityName: '가상그룹B',
        engineHits: { 'engine-x': { num: 4, den: 10 }, 'engine-y': { num: 3, den: 10 } },
      },
    ],
    currModels
  );

  const chart = calculateRankingChart({
    metadata: makeBaseMetadata(),
    sortMetricId: 'mention_rate',
    observations: obs,
    previousModelVersions: prevModels,
    previousMonthStats: {
      'ent:virtual-group-a': { previousRank: 2, estimate: 0.5 },
      'ent:virtual-group-b': { previousRank: 1, estimate: 0.6 },
    },
    seed: 202702,
  });

  assert.equal(chart.modelChanged, true);
  assert.equal(chart.momComparisonOmitted, true);
  assert.equal(chart.modelChangeMarkers.length, 1);
  for (const row of chart.rows) {
    assert.equal('previousRank' in row, false);
    assert.equal('rankDelta' in row, false);
    assert.equal('estimateDelta' in row, false);
  }

  const ev = buildModelChangedOpsEvent({
    cycleId: '2027-01-test',
    rankingKind: 'kpop',
    chartId: 'AV02',
    correlationId: 'cyc-2027-01-test',
    scopeId: 'ws-demo',
    changes,
    occurredAt: '2027-01-20T10:00:00+09:00',
  });
  const checked = validateOpsEventV11(ev);
  assert.equal(checked.payload.event_type, 'model.changed');
  assert.equal(checked.payload.severity, 'warn');
  assert.equal(checked.payload.message_code, 'model_version_changed');
}

async function testKrT17KpopErrorTypesMinorGuardAndNoTruthJudgment() {
  // 1) K-pop 공개 오류 유형 묶음만 출력 (아티스트별 필드 배제)
  const pubAgg = buildPublicKpopErrorTypeAggregate({
    cycleId: '2027-01-test',
    judgments: [
      { errorType: 'fact_mismatch', entityId: 'ent:virtual-group-a' },
      { errorType: 'source_missing', entityId: 'ent:virtual-group-a' },
      { errorType: 'fact_mismatch', entityId: 'ent:virtual-group-b' },
      { errorType: 'outdated_info', entityId: 'ent:virtual-group-b' },
      { errorType: 'attribution_error', entityId: 'ent:virtual-group-b' },
    ],
  });
  assert.equal(pubAgg.totalJudgments, 5);
  assert.equal(pubAgg.errorTypeCounts.fact_mismatch, 2);
  assert.equal(pubAgg.errorTypeCounts.source_missing, 1);
  const pubJson = JSON.stringify(pubAgg);
  assert.equal(pubJson.includes('virtual-group-a'), false, '공개 오류 유형 묶음에 아티스트 식별자가 포함되면 안 됩니다');
  assert.equal(pubJson.includes('virtual-group-b'), false);
  assert.equal('byEntity' in pubAgg, false);

  // 2) 기획사 비공개 진단: 미성년 개인(solo) 차단, 그룹(group) 허용
  assert.throws(
    () =>
      buildPrivateAgencyKpopDiagnosis({
        cycleId: '2027-01-test',
        entityId: 'ent:virtual-minor-solo',
        entityType: 'solo',
        isMinor: true,
        hasMinorMember: false,
        responses: [{ clusterId: 'c1', stratumId: 'ko/KR', harmfulAssertion: true }],
      }),
    MinorIndividualRankingForbiddenError
  );

  const groupDiag = buildPrivateAgencyKpopDiagnosis({
    cycleId: '2027-01-test',
    entityId: 'ent:virtual-group-a',
    entityType: 'group',
    isMinor: false,
    hasMinorMember: true,
    responses: [
      { clusterId: 'c1', stratumId: 'ko/KR', harmfulAssertion: true },
      { clusterId: 'c2', stratumId: 'ko/KR', harmfulAssertion: false },
      { clusterId: 'c3', stratumId: 'ko/KR', harmfulAssertion: false },
    ],
    seed: 123,
  });
  assert.equal(groupDiag.truthJudgmentPerformed, false);
  assert.equal(groupDiag.harmfulAssertionRate.numerator, 1);
  assert.equal(groupDiag.harmfulAssertionRate.denominator, 3);
  assert.ok(groupDiag.harmfulAssertionRate.bootstrapSamples >= 5000);

  // 3) 피해 단정률에 진위 판단 필드 전면 금지
  for (const forbiddenField of ['factVerdict', 'isTrue', 'rumorTruth', 'truthDetermination', 'verifiedFact']) {
    assert.throws(
      () =>
        buildPrivateAgencyKpopDiagnosis({
          cycleId: '2027-01-test',
          entityId: 'ent:virtual-group-a',
          entityType: 'group',
          isMinor: false,
          hasMinorMember: false,
          responses: [
            {
              clusterId: 'c1',
              stratumId: 'ko/KR',
              harmfulAssertion: true,
              [forbiddenField]: 'false',
            } as { clusterId: string; stratumId: string; harmfulAssertion: boolean },
          ],
        }),
      TruthJudgmentForbiddenError
    );
  }
}

async function testApiRouteGuardC08AndScopeSeparation() {
  const store = createInMemoryRankingStore();

  // 1) POST /api/ops/rankings/charts/calculate RBAC + 기본 HOLD
  const obs = makeSampleObservations([
    {
      entityId: 'ent:virtual-group-a',
      entityName: '가상그룹A',
      engineHits: { 'engine-x': { num: 7, den: 10 }, 'engine-y': { num: 6, den: 10 } },
    },
  ]);

  const resForbidden = await handleOpsRankingsChartCalculatePost(
    new NextRequest('http://localhost/api/ops/rankings/charts/calculate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        metadata: makeBaseMetadata(),
        sortMetricId: 'mention_rate',
        observations: obs,
      }),
    }),
    { store, rolesOverride: ['gov_official'] }
  );
  assert.equal(resForbidden.status, 403);

  const resCalc = await handleOpsRankingsChartCalculatePost(
    new NextRequest('http://localhost/api/ops/rankings/charts/calculate', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        metadata: makeBaseMetadata(),
        sortMetricId: 'mention_rate',
        observations: obs,
      }),
    }),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resCalc.status, 201);
  const calcBody = (await resCalc.json()) as { ok: boolean; chart: { status: string } };
  assert.equal(calcBody.ok, true);
  assert.equal(calcBody.chart.status, 'hold');

  // 2) GET /api/public/rankings/kpop/2027-01-test -> 기본 HOLD (순위 행 없음)
  const resPublicHold = await handlePublicRankingChartGet(
    new NextRequest('http://localhost/api/public/rankings/kpop/2027-01-test'),
    { kind: 'kpop', cycle: '2027-01-test' },
    { store }
  );
  assert.equal(resPublicHold.status, 200);
  const holdJson = (await resPublicHold.json()) as {
    ok: boolean;
    state: string;
    hold: { reason: string; owner: string; unblockCondition: string };
    chart: null;
  };
  assert.equal(holdJson.ok, true);
  assert.equal(holdJson.state, 'hold');
  assert.equal(holdJson.chart, null);
  assert.ok(holdJson.hold.reason.length > 0);
  assert.ok(holdJson.hold.owner.length > 0);
  assert.ok(holdJson.hold.unblockCondition.length > 0);

  const resBadKind = await handlePublicRankingChartGet(
    new NextRequest('http://localhost/api/public/rankings/local_gov/2027-01-test'),
    { kind: 'local_gov', cycle: '2027-01-test' },
    { store }
  );
  assert.equal(resBadKind.status, 404);

  // 3) Route guard 검증: 공개 경로 열림, 운영 안정성 보드 보호
  assert.equal(policyFor('/rankings/kpop/2027-01-test'), null);
  assert.equal(policyFor('/rankings/method'), null);
  assert.equal(authorize('/rankings/stability', null).kind, 'unauthenticated');
  assert.equal(authorize('/rankings/stability', { roles: ['gov_official'] }).kind, 'forbidden');
  assert.equal(authorize('/rankings/stability', { roles: ['ops_measure'] }).kind, 'allow');

  // 4) C08 화면 정적 검증 (7 상태, 5요소 메타, '재다' 금지, OpsSubNav, JsonLd, 고객 명단 0건)
  const c08Src = fs.readFileSync(path.resolve(ROOT, 'components/rankings/c08-states.tsx'), 'utf8');
  for (const state of ['empty', 'loading', 'error', 'hold', 'unauthorized', 'retracted', 'late']) {
    assert.ok(c08Src.includes(`'${state}'`), `C08 상태(${state}) 누락`);
  }
  const s01Page = fs.readFileSync(path.resolve(ROOT, 'app/(public)/rankings/[kind]/[cycle]/page.tsx'), 'utf8');
  const s02Page = fs.readFileSync(path.resolve(ROOT, 'app/(public)/rankings/method/page.tsx'), 'utf8');
  const s04Page = fs.readFileSync(path.resolve(ROOT, 'app/(admin)/rankings/stability/page.tsx'), 'utf8');
  const s04Client = fs.readFileSync(path.resolve(ROOT, 'components/rankings/StabilityBoardClient.tsx'), 'utf8');
  assert.ok(s01Page.includes('JsonLd'), 'KR-S01 에 JsonLd 누락');
  assert.ok(s02Page.includes('JsonLd'), 'KR-S02 에 JsonLd 누락');
  assert.ok(s04Page.includes('OpsSubNav'), 'KR-S04 에 OpsSubNav 누락');
  assert.equal(/고객 명단|주문 번호|결제 금액|customer_list|order_id/.test(s04Client), false, 'KR-S04 에 고객/주문 컬럼 혼입');

  // 5) 정적 범위 분리 & 일상어('재다' 금지) 전수 검사
  const collectFiles = (target: string): string[] => {
    if (!fs.existsSync(target)) return [];
    const stat = fs.statSync(target);
    if (stat.isFile()) return [target];
    const out: string[] = [];
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
      const full = path.join(target, entry.name);
      if (entry.isDirectory()) out.push(...collectFiles(full));
      else if (/\.(ts|tsx|sql)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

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

  const krwp02Files = [
    'lib/kplacelab2/rankings',
    'app/api/ops/rankings',
    'app/api/public/rankings',
    'app/(public)/rankings',
    'app/(admin)/rankings',
    'components/rankings',
    'supabase/migrations/20261222000003_k_ai_rankings_charts_and_stability.sql',
  ]
    .map((p) => path.resolve(ROOT, p))
    .flatMap(collectFiles);

  assert.ok(krwp02Files.length >= 16, '검사 대상 KRWP02 파일이 있어야 합니다');

  for (const file of krwp02Files) {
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

async function main() {
  console.log('====================================================');
  console.log('  KRWP02 K-AI 순위 차트 계산·안정성·C08 화면 시험');
  console.log('====================================================');

  const tests = [
    { name: 'KR-T03: 단일 정렬 지표 · 종합 점수/금지 주제 차단 · 기본 HOLD', fn: testKrT03SingleSortMetricAndForbiddenTopics },
    { name: 'KR-T05: 5,000회+ 복원추출 · 0/0 null · 필수 메타 누락 거부', fn: testKrT05MetricCompletenessAndBootstrap },
    { name: 'KR-T06: 신뢰구간 겹침 동률 · 엔진 상위5 겹침 기준 분리', fn: testKrT06OverlapTieAndEngineSplit },
    { name: 'KR-T07: 문턱 0 안정성 · F27~F30 ops_event 계약 검증 · AV02/AV03 차단 분리', fn: testKrT07StabilityGateAndOpsEventFixturesF27ToF30 },
    { name: 'KR-T12: 모델 판본 변경 감지 · 전월 대비 제거 · model.changed 경고', fn: testKrT12ModelVersionChangeStripsMom },
    { name: 'KR-T17: K-pop 공개 오류 유형 묶음 · 미성년 개인 차단 · 진위 판단 금지', fn: testKrT17KpopErrorTypesMinorGuardAndNoTruthJudgment },
    { name: 'API/RouteGuard/C08/범위분리: 권한 · HOLD · 7상태 · 일상어 · 정적 분리', fn: testApiRouteGuardC08AndScopeSeparation },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (공동 계약 1.1 F27~F30 사용)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] KRWP02 시험 실패:', err);
  process.exit(1);
});
