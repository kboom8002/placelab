// lib/jeongdap/stats.ts
// 95% 신뢰 구간(문항 군집 부트스트랩 및 Wilson 구간) 및 최소 셀 크기 게이트
// 출처: docs/methodology/01_measurement-methodology-v1.0.md, docs/IMPLEMENTATION-PLAN-jeongdap-note.md §10
// KPlaceLab 2.0 (P07 · ADR-0042):
// - 동일 clusterId 행을 병합해 독립 질문군 수를 산정한다 (동일 군집 10행 복제 방지).
// - 빈 표본(0/0)은 0 이 아니라 null 을 반환한다.
// - 기본 추정량은 질문군 동등 가중(equal_cluster)이며 부트스트랩 내부에서도 동일 추정량을 계산한다.

export interface ConfidenceIntervalResult {
  /** 점추정 비율 (0~1). 0/0 또는 빈 표본은 null */
  point: number | null;
  /** 95% 신뢰 구간 하한 (0~1). 빈 표본은 null */
  lower: number | null;
  /** 95% 신뢰 구간 상한 (0~1). 빈 표본은 null */
  upper: number | null;
  /** 원시 호출 기준 비율 (참고용 병기) */
  rawPoint?: number | null;
  rawNumerator?: number;
  rawDenominator?: number;
  weighting?: 'equal_cluster' | 'per_call';
  /** 고유 군집(질문군) 수 */
  clusterCount: number;
  /** 총 관측 회차 수 */
  observationCount: number;
  /** 사용된 추정 방법 */
  method: 'cluster_bootstrap_95' | 'wilson_95' | 'raw_distribution_only';
  /** 최소 셀 크기(고유 문항군 10개 이상, 군집당 3회차 이상) 충족 여부 */
  meetsMinCellSize: boolean;
}

export interface ClusterObservation {
  /** 군집 식별자 (예: question_id 또는 family_id) */
  clusterId: string;
  /** 반복 회차별 이진 결과 (예: S3 공식 첫 근거 성립 여부 true/false) */
  outcomes: readonly boolean[];
}

export const MIN_CLUSTER_COUNT_FOR_CI = 10;
export const MIN_REPS_PER_CLUSTER = 3;

/**
 * 결정론적 시드 난수 생성기 (Mulberry32) — 재현 가능한 부트스트랩용
 */
function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Wilson 95% 신뢰 구간 (단일 비율 기본 공식). total <= 0 이면 null 반환.
 */
export function computeWilsonCI(
  successes: number,
  total: number,
  z = 1.959963984540054
): {
  point: number | null;
  lower: number | null;
  upper: number | null;
} {
  if (total <= 0) {
    return { point: null, lower: null, upper: null };
  }
  const p = successes / total;
  const z2 = z * z;
  const denom = 1 + z2 / total;
  const center = (p + z2 / (2 * total)) / denom;
  const halfWidth =
    (z * Math.sqrt((p * (1 - p)) / total + z2 / (4 * total * total))) / denom;
  return {
    point: Number(p.toFixed(4)),
    lower: Number(Math.max(0, center - halfWidth).toFixed(4)),
    upper: Number(Math.min(1, center + halfWidth).toFixed(4)),
  };
}

/**
 * 동일 clusterId 행들을 하나의 독립 군집으로 병합한다.
 */
function mergeClustersById(
  clusters: readonly ClusterObservation[]
): Array<{ clusterId: string; outcomes: boolean[]; mean: number; successes: number; total: number }> {
  const byId = new Map<string, boolean[]>();
  for (const c of clusters) {
    if (!c.outcomes || c.outcomes.length === 0) continue;
    const key = (c.clusterId || '').trim() || '__unnamed__';
    const list = byId.get(key) ?? [];
    for (const out of c.outcomes) {
      list.push(Boolean(out));
    }
    byId.set(key, list);
  }
  const merged: Array<{
    clusterId: string;
    outcomes: boolean[];
    mean: number;
    successes: number;
    total: number;
  }> = [];
  for (const [clusterId, outcomes] of Array.from(byId.entries())) {
    const successes = outcomes.filter(Boolean).length;
    const total = outcomes.length;
    if (total > 0) {
      merged.push({
        clusterId,
        outcomes,
        successes,
        total,
        mean: successes / total,
      });
    }
  }
  return merged;
}

/**
 * 문항 군집 부트스트랩(Cluster Bootstrap) 95% 신뢰 구간
 * - 동일 clusterId 는 하나로 병합하여 중복 행을 독립 표본으로 부풀리지 않는다.
 * - 기본 추정량은 질문군 동등 가중(equal_cluster) 평균이며, 부트스트랩 내부에서도 동일 추정량을 계산한다.
 * - 빈 표본(0/0)은 point=null, lower=null, upper=null 을 반환한다.
 * - 고유 군집 수가 10개 미만이거나 군집당 관측이 3회 미만이면 `meetsMinCellSize = false` 및 `raw_distribution_only`로 표시한다.
 */
export function computeClusterBootstrapCI(
  clusters: readonly ClusterObservation[],
  options?: { iterations?: number; seed?: number; weighting?: 'equal_cluster' | 'per_call' }
): ConfidenceIntervalResult {
  const merged = mergeClustersById(clusters);
  const clusterCount = merged.length;
  const observationCount = merged.reduce((acc, c) => acc + c.total, 0);
  const weighting = options?.weighting ?? 'equal_cluster';

  if (clusterCount === 0 || observationCount === 0) {
    return {
      point: null,
      lower: null,
      upper: null,
      rawPoint: null,
      rawNumerator: 0,
      rawDenominator: 0,
      weighting,
      clusterCount: 0,
      observationCount: 0,
      method: 'raw_distribution_only',
      meetsMinCellSize: false,
    };
  }

  const totalSuccesses = merged.reduce((acc, c) => acc + c.successes, 0);
  const rawPoint = Number((totalSuccesses / observationCount).toFixed(4));
  const equalClusterMean =
    merged.reduce((acc, c) => acc + c.mean, 0) / clusterCount;
  const point = Number(
    (weighting === 'per_call' ? totalSuccesses / observationCount : equalClusterMean).toFixed(4)
  );

  const minReps = Math.min(...merged.map((c) => c.total));
  const meetsMinCellSize =
    clusterCount >= MIN_CLUSTER_COUNT_FOR_CI && minReps >= MIN_REPS_PER_CLUSTER;

  if (!meetsMinCellSize) {
    const wilson = computeWilsonCI(totalSuccesses, observationCount);
    let lower = wilson.lower;
    let upper = wilson.upper;
    if (weighting === 'equal_cluster' && wilson.point !== null && wilson.lower !== null && wilson.upper !== null) {
      const half = Math.max(wilson.point - wilson.lower, wilson.upper - wilson.point);
      lower = Number(Math.max(0, point - half).toFixed(4));
      upper = Number(Math.min(1, point + half).toFixed(4));
    }
    return {
      point,
      lower,
      upper,
      rawPoint,
      rawNumerator: totalSuccesses,
      rawDenominator: observationCount,
      weighting,
      clusterCount,
      observationCount,
      method: 'raw_distribution_only',
      meetsMinCellSize: false,
    };
  }

  const iterations = options?.iterations ?? 1000;
  const rng = createSeededRng(options?.seed ?? 20261020);
  const bootMeans: number[] = [];

  for (let b = 0; b < iterations; b++) {
    if (weighting === 'per_call') {
      let succ = 0;
      let count = 0;
      for (let i = 0; i < clusterCount; i++) {
        const picked = merged[Math.floor(rng() * clusterCount)];
        succ += picked.successes;
        count += picked.total;
      }
      bootMeans.push(count > 0 ? succ / count : 0);
    } else {
      let sumMeans = 0;
      for (let i = 0; i < clusterCount; i++) {
        const picked = merged[Math.floor(rng() * clusterCount)];
        sumMeans += picked.mean;
      }
      bootMeans.push(sumMeans / clusterCount);
    }
  }

  bootMeans.sort((a, b) => a - b);
  const lowerIdx = Math.max(0, Math.floor(iterations * 0.025));
  const upperIdx = Math.min(iterations - 1, Math.floor(iterations * 0.975));

  return {
    point,
    lower: Number(bootMeans[lowerIdx].toFixed(4)),
    upper: Number(bootMeans[upperIdx].toFixed(4)),
    rawPoint,
    rawNumerator: totalSuccesses,
    rawDenominator: observationCount,
    weighting,
    clusterCount,
    observationCount,
    method: 'cluster_bootstrap_95',
    meetsMinCellSize: true,
  };
}
