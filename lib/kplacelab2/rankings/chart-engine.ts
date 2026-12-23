// lib/kplacelab2/rankings/chart-engine.ts
// KRWP02 · FR-KR-02, FR-KR-03, FR-KR-06 · 단일 정렬 지표 차트 계산 엔진 (외부 통계 모듈 무참조 독립 구현)

import crypto from 'node:crypto';
import {
  buildModelChangedOpsEvent,
  detectModelVersionChanges,
  stripMomComparisonOnModelChange,
} from './model-change';
import { assertRankingScopeBoundary, isKaiRankingOutputUnlocked } from './scope-guard';
import {
  buildChartSubjectRef,
  ENGINE_TOP5_OVERLAP_SPLIT_MAX,
  isTargetBlockedByOpenEvents,
} from './stability-gate';
import {
  CompositeScoreForbiddenError,
  IncompleteChartMetadataError,
  ProhibitedRankingTopicError,
  type BootstrapMetricValue,
  type CalculatedChartRecord,
  type ChartBucketLabel,
  type ChartDisplayMode,
  type ChartLifecycleStatus,
  type ChartMetricObservation,
  type EngineChartSlice,
  type Gate0AreaDecision,
  type OpsEventV11Record,
  type PublicChartMetadata,
  type RankedChartRow,
  type StoredOpsEventRecord,
} from './types';

export const MIN_BOOTSTRAP_SAMPLES = 5000;

export const FORBIDDEN_COMPOSITE_KEYS = [
  'composite_score',
  'total_score',
  'kaivi_index',
  'overall_score',
  'weighted_index',
  'combined_score',
] as const;

export const PROHIBITED_RANKING_TOPICS = [
  'certification_badge',
  'award',
  'rumor_index',
  'efficacy_ranking',
  'clinic_ranking',
  'minor_individual_ranking',
] as const;

const FREEZE_SHA_RE = /^[a-f0-9]{64}$/;

/** 결정론 PRNG (Mulberry32) */
function createMulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface ClusterBootstrapSample {
  clusterId: string;
  stratumId: string;
  numerator: number;
  denominator: number;
}

/**
 * 층내 군집 복원추출(최소 5,000회)로 비율 추정치 및 95% 신뢰 구간을 계산한다.
 * 분모 합계가 0이면 estimate/ciLow/ciHigh 모두 null (NaN/0 금지).
 */
export function computeStratifiedClusterBootstrap(args: {
  metricId: string;
  samples: readonly ClusterBootstrapSample[];
  bootstrapSamples?: number;
  seed?: number;
}): BootstrapMetricValue {
  const numSamples = Math.max(MIN_BOOTSTRAP_SAMPLES, Math.floor(args.bootstrapSamples ?? MIN_BOOTSTRAP_SAMPLES));
  let totalNum = 0;
  let totalDen = 0;

  // 층 -> 군집 -> (num, den) 합산
  const byStratum = new Map<string, Map<string, { num: number; den: number }>>();
  for (const s of args.samples) {
    totalNum += s.numerator;
    totalDen += s.denominator;
    let stratumMap = byStratum.get(s.stratumId);
    if (!stratumMap) {
      stratumMap = new Map();
      byStratum.set(s.stratumId, stratumMap);
    }
    const prev = stratumMap.get(s.clusterId) ?? { num: 0, den: 0 };
    prev.num += s.numerator;
    prev.den += s.denominator;
    stratumMap.set(s.clusterId, prev);
  }

  if (totalDen <= 0) {
    return {
      metricId: args.metricId,
      numerator: totalNum,
      denominator: 0,
      estimate: null,
      ciLow: null,
      ciHigh: null,
      bootstrapSamples: numSamples,
    };
  }

  const estimate = Number((totalNum / totalDen).toFixed(4));
  const strataArrays = Array.from(byStratum.values()).map((m) => Array.from(m.values()));
  const rng = createMulberry32(args.seed ?? 20270101);
  const draws: number[] = [];

  for (let b = 0; b < numSamples; b += 1) {
    let bNum = 0;
    let bDen = 0;
    for (const clusters of strataArrays) {
      const k = clusters.length;
      if (k === 0) continue;
      for (let i = 0; i < k; i += 1) {
        const picked = clusters[Math.floor(rng() * k)];
        bNum += picked.num;
        bDen += picked.den;
      }
    }
    if (bDen > 0) draws.push(bNum / bDen);
  }

  if (draws.length === 0) {
    return {
      metricId: args.metricId,
      numerator: totalNum,
      denominator: totalDen,
      estimate,
      ciLow: estimate,
      ciHigh: estimate,
      bootstrapSamples: numSamples,
    };
  }

  draws.sort((a, b) => a - b);
  const lowIdx = Math.floor(draws.length * 0.025);
  const highIdx = Math.min(draws.length - 1, Math.ceil(draws.length * 0.975) - 1);

  return {
    metricId: args.metricId,
    numerator: totalNum,
    denominator: totalDen,
    estimate,
    ciLow: Number(draws[lowIdx].toFixed(4)),
    ciHigh: Number(draws[highIdx].toFixed(4)),
    bootstrapSamples: numSamples,
  };
}

export function assertNoCompositeScoreKey(metricId: string): void {
  const normalized = metricId.trim().toLowerCase();
  if ((FORBIDDEN_COMPOSITE_KEYS as readonly string[]).includes(normalized)) {
    throw new CompositeScoreForbiddenError(metricId);
  }
}

export function assertAllowedRankingTopic(topicTag: string | undefined): void {
  if (!topicTag) return;
  const normalized = topicTag.trim().toLowerCase();
  if ((PROHIBITED_RANKING_TOPICS as readonly string[]).includes(normalized)) {
    throw new ProhibitedRankingTopicError(topicTag);
  }
}

export function assertCompletePublicChartMetadata(meta: PublicChartMetadata): void {
  const missing: string[] = [];
  if (!meta.cycleId?.trim()) missing.push('cycleId');
  if (!meta.chartId?.trim()) missing.push('chartId');
  if (!meta.parcelSetId?.trim()) missing.push('parcelSetId');
  if (!Number.isInteger(meta.revision) || meta.revision < 1) missing.push('revision');
  if (!FREEZE_SHA_RE.test(meta.freezeSha256 ?? '')) missing.push('freezeSha256');
  if (!Number.isInteger(meta.questionCount) || meta.questionCount <= 0) missing.push('questionCount');
  if (!Array.isArray(meta.engines) || meta.engines.length === 0) missing.push('engines');
  if (!Number.isInteger(meta.repeats) || meta.repeats < 1) missing.push('repeats');
  if (!meta.periodStart?.trim()) missing.push('periodStart');
  if (!meta.periodEnd?.trim()) missing.push('periodEnd');

  if (missing.length > 0) {
    throw new IncompleteChartMetadataError(missing);
  }
}

/**
 * [ciLow, ciHigh] 구간이 겹치는 대상들은 동일 순위(rank)와 isTied=true 를 부여한다.
 * 추정치 또는 신뢰 구간이 null 인 행은 rank=null 로 분리한다.
 */
export function assignOverlapTieRanks(rows: readonly RankedChartRow[]): RankedChartRow[] {
  const ranked = rows
    .filter((r) => r.sortMetric.estimate !== null && r.sortMetric.ciLow !== null && r.sortMetric.ciHigh !== null)
    .map((r) => ({ ...r }))
    .sort((a, b) => {
      const diff = (b.sortMetric.estimate ?? 0) - (a.sortMetric.estimate ?? 0);
      if (diff !== 0) return diff;
      return a.entityId.localeCompare(b.entityId);
    });

  const unranked = rows
    .filter((r) => r.sortMetric.estimate === null || r.sortMetric.ciLow === null || r.sortMetric.ciHigh === null)
    .map((r) => ({ ...r, rank: null, isTied: false }))
    .sort((a, b) => a.entityId.localeCompare(b.entityId));

  let groupStartIdx = 0;
  while (groupStartIdx < ranked.length) {
    let groupMinLow = ranked[groupStartIdx].sortMetric.ciLow as number;
    let groupMaxHigh = ranked[groupStartIdx].sortMetric.ciHigh as number;
    let groupEndIdx = groupStartIdx;

    while (groupEndIdx + 1 < ranked.length) {
      const next = ranked[groupEndIdx + 1];
      const nextLow = next.sortMetric.ciLow as number;
      const nextHigh = next.sortMetric.ciHigh as number;
      const overlaps = !(nextHigh < groupMinLow || nextLow > groupMaxHigh);
      if (!overlaps) break;
      groupMinLow = Math.min(groupMinLow, nextLow);
      groupMaxHigh = Math.max(groupMaxHigh, nextHigh);
      groupEndIdx += 1;
    }

    const rankNo = groupStartIdx + 1;
    const isTied = groupEndIdx > groupStartIdx;
    for (let i = groupStartIdx; i <= groupEndIdx; i += 1) {
      ranked[i].rank = rankNo;
      ranked[i].isTied = isTied;
    }
    groupStartIdx = groupEndIdx + 1;
  }

  return [...ranked, ...unranked];
}

export function computeEngineTop5Overlap(engineCharts: readonly EngineChartSlice[]): number {
  if (engineCharts.length === 0) return 0;
  const topSets = engineCharts.map((slice) => {
    const ids = slice.rows
      .filter((r) => r.rank !== null)
      .slice(0, 5)
      .map((r) => r.entityId);
    return new Set(ids);
  });
  if (topSets.length === 1) return Math.min(5, topSets[0].size);

  let intersection = new Set(topSets[0]);
  for (let i = 1; i < topSets.length; i += 1) {
    intersection = new Set(Array.from(intersection).filter((id) => topSets[i].has(id)));
  }
  return Math.min(5, intersection.size);
}

const BUCKET_ORDER: Record<ChartBucketLabel, number> = {
  '상위 구간': 0,
  '중간 구간': 1,
  '하위 구간': 2,
};

function classifyBucket(estimate: number | null): ChartBucketLabel {
  if (estimate === null || estimate < 0.34) return '하위 구간';
  if (estimate < 0.67) return '중간 구간';
  return '상위 구간';
}

/**
 * 관문 0 미달 시 개별 순위를 제거하고 3구간 묶음 + 구간 내 가나다순 무순위로 재배열한다.
 */
export function assignBucketOnlyRows(rows: readonly RankedChartRow[]): RankedChartRow[] {
  return rows
    .map((r) => ({
      ...r,
      rank: null,
      isTied: false,
      bucketLabel: classifyBucket(r.sortMetric.estimate),
    }))
    .sort((a, b) => {
      const bucketDiff =
        BUCKET_ORDER[a.bucketLabel ?? '하위 구간'] - BUCKET_ORDER[b.bucketLabel ?? '하위 구간'];
      if (bucketDiff !== 0) return bucketDiff;
      return a.entityName.localeCompare(b.entityName, 'ko');
    });
}

export interface CalculateRankingChartInput {
  calculationId?: string;
  metadata: PublicChartMetadata;
  sortMetricId: string;
  sideMetricIds?: string[];
  topicTag?: string;
  observations: readonly ChartMetricObservation[];
  previousModelVersions?: Record<string, string>;
  previousMonthStats?: Record<string, { previousRank: number; estimate: number }>;
  openEvents?: readonly StoredOpsEventRecord[];
  gate0Decision?: Gate0AreaDecision | null;
  correlationId?: string;
  scopeId?: string;
  bootstrapSamples?: number;
  seed?: number;
  policyOverride?: boolean;
}

export function calculateRankingChartWithEvents(input: CalculateRankingChartInput): {
  chart: CalculatedChartRecord;
  modelChangedEvent: OpsEventV11Record | null;
} {
  assertRankingScopeBoundary({ rankingKind: input.metadata.rankingKind });
  assertAllowedRankingTopic(input.topicTag);
  assertNoCompositeScoreKey(input.sortMetricId);
  const sideIds = input.sideMetricIds ?? [];
  for (const sId of sideIds) assertNoCompositeScoreKey(sId);
  assertCompletePublicChartMetadata(input.metadata);

  for (const obs of input.observations) {
    assertRankingScopeBoundary({ rankingKind: input.metadata.rankingKind, entityRef: obs.entityId });
    if (obs.sideMetrics) {
      for (const key of Object.keys(obs.sideMetrics)) {
        assertNoCompositeScoreKey(key);
      }
    }
  }

  const baseSeed = input.seed ?? 20270101;
  const bootN = Math.max(MIN_BOOTSTRAP_SAMPLES, input.bootstrapSamples ?? MIN_BOOTSTRAP_SAMPLES);

  const buildRowsFor = (subset: readonly ChartMetricObservation[], seedOffset: number): RankedChartRow[] => {
    const byEntity = new Map<string, { name: string; items: ChartMetricObservation[] }>();
    for (const obs of subset) {
      let bucket = byEntity.get(obs.entityId);
      if (!bucket) {
        bucket = { name: obs.entityName, items: [] };
        byEntity.set(obs.entityId, bucket);
      }
      bucket.items.push(obs);
    }

    const rawRows: RankedChartRow[] = [];
    let idx = 0;
    for (const entityId of Array.from(byEntity.keys()).sort()) {
      const bucket = byEntity.get(entityId)!;
      const sortMetric = computeStratifiedClusterBootstrap({
        metricId: input.sortMetricId,
        samples: bucket.items.map((it) => ({
          clusterId: it.clusterId,
          stratumId: it.stratumId,
          numerator: it.numerator,
          denominator: it.denominator,
        })),
        bootstrapSamples: bootN,
        seed: baseSeed + seedOffset + idx * 31,
      });

      const sideMetrics: Record<string, BootstrapMetricValue> = {};
      const collectedSideKeys = new Set(sideIds);
      for (const it of bucket.items) {
        if (it.sideMetrics) {
          for (const k of Object.keys(it.sideMetrics)) collectedSideKeys.add(k);
        }
      }

      for (const sKey of Array.from(collectedSideKeys).sort()) {
        sideMetrics[sKey] = computeStratifiedClusterBootstrap({
          metricId: sKey,
          samples: bucket.items.map((it) => ({
            clusterId: it.clusterId,
            stratumId: it.stratumId,
            numerator: it.sideMetrics?.[sKey]?.numerator ?? 0,
            denominator: it.sideMetrics?.[sKey]?.denominator ?? 0,
          })),
          bootstrapSamples: bootN,
          seed: baseSeed + seedOffset + idx * 31 + 17,
        });
      }

      rawRows.push({
        entityId,
        entityName: bucket.name,
        rank: null,
        isTied: false,
        sortMetric,
        sideMetrics,
      });
      idx += 1;
    }

    return assignOverlapTieRanks(rawRows);
  };

  // 엔진별 모델 판본 수집
  const currentModels: Record<string, string> = {};
  const byEngine = new Map<string, ChartMetricObservation[]>();
  for (const obs of input.observations) {
    currentModels[obs.engine] = obs.modelVersion;
    const list = byEngine.get(obs.engine) ?? [];
    list.push(obs);
    byEngine.set(obs.engine, list);
  }

  const engineCharts: EngineChartSlice[] = Array.from(byEngine.keys())
    .sort()
    .map((engine, i) => ({
      engine,
      modelVersion: currentModels[engine] ?? 'unknown',
      rows: buildRowsFor(byEngine.get(engine)!, (i + 1) * 1009),
    }));

  const engineOverlapTop5 = computeEngineTop5Overlap(engineCharts);
  let displayMode: ChartDisplayMode =
    engineCharts.length > 1 && engineOverlapTop5 <= ENGINE_TOP5_OVERLAP_SPLIT_MAX
      ? 'split_by_engine'
      : 'combined_with_engine_tabs';
  let recommendedRepeats = input.metadata.repeats;

  const appliedGate0Recommendation = input.gate0Decision?.recommendation ?? null;
  if (appliedGate0Recommendation === 'bucket_and_5_repeats') {
    displayMode = 'bucket_only';
    recommendedRepeats = Math.max(5, input.metadata.repeats);
  } else if (appliedGate0Recommendation === 'split_by_engine') {
    displayMode = 'split_by_engine';
  }

  let combinedRows = buildRowsFor(input.observations, 0);

  // 전월 대비 지표는 모델 판본 변경이 없을 때만 부착
  const modelChanges = detectModelVersionChanges(input.previousModelVersions, currentModels);
  const modelChanged = modelChanges.length > 0;

  if (input.previousMonthStats && !modelChanged) {
    combinedRows = combinedRows.map((row) => {
      const prev = input.previousMonthStats?.[row.entityId];
      if (!prev || row.rank === null || row.sortMetric.estimate === null) return row;
      return {
        ...row,
        previousRank: prev.previousRank,
        rankDelta: prev.previousRank - row.rank,
        estimateDelta: Number((row.sortMetric.estimate - prev.estimate).toFixed(4)),
      };
    });
  }

  const { rows: strippedRows, momComparisonOmitted } = stripMomComparisonOnModelChange(
    combinedRows,
    modelChanges
  );
  const finalRows =
    displayMode === 'bucket_only' ? assignBucketOnlyRows(strippedRows) : strippedRows;

  const holdReasons: string[] = [];
  if (!isKaiRankingOutputUnlocked(input.policyOverride)) {
    holdReasons.push('ADR-0046 미채택으로 공개 순위 출력이 잠겨 있습니다');
  }
  const targetRef = buildChartSubjectRef(
    input.metadata.rankingKind,
    input.metadata.chartId,
    input.metadata.cycleId
  );
  if (input.openEvents && input.openEvents.length > 0) {
    const blockCheck = isTargetBlockedByOpenEvents({
      targetRef,
      action: 'publish_chart',
      openEvents: input.openEvents,
    });
    if (blockCheck.blocked) {
      holdReasons.push(`열린 차단 사건: ${blockCheck.messageCodes.join(', ')}`);
    }
  }

  const status: ChartLifecycleStatus = holdReasons.length > 0 ? 'hold' : 'draft';

  const modelChangedEvent = modelChanged
    ? buildModelChangedOpsEvent({
        cycleId: input.metadata.cycleId,
        rankingKind: input.metadata.rankingKind,
        chartId: input.metadata.chartId,
        correlationId: input.correlationId ?? `cyc-${input.metadata.cycleId}`,
        scopeId: input.scopeId ?? 'k-ai-rankings',
        changes: modelChanges,
        occurredAt: input.metadata.updatedAt,
      })
    : null;

  const chart: CalculatedChartRecord = {
    calculationId: input.calculationId ?? `calc-${crypto.randomBytes(6).toString('hex')}`,
    metadata: input.metadata,
    sortMetricId: input.sortMetricId,
    displayMode,
    engineOverlapTop5,
    appliedGate0Recommendation,
    recommendedRepeats,
    rows: finalRows,
    engineCharts,
    modelChanged,
    momComparisonOmitted,
    modelChangeMarkers: modelChanges,
    status,
    holdReasons,
    createdAt: input.metadata.updatedAt,
  };

  return { chart, modelChangedEvent };
}

export function calculateRankingChart(input: CalculateRankingChartInput): CalculatedChartRecord {
  return calculateRankingChartWithEvents(input).chart;
}
