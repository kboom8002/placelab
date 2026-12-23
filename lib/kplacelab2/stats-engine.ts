// lib/kplacelab2/stats-engine.ts
// P07 · FR-136 · ADR-0042 · KPL2-STATS-1.0:
// 기존 M-01~16 을 보존하면서 의미군 병합, 불균등 반복, 결측 경계(하한/상한),
// 층별 표준화 가중치, 층내 복원추출(5,000회+), 동시 구간 단독 1위 판정 및 KPL2-1 패킷 조립을 구현한다.

import { computeClusterBootstrapCI, type ClusterObservation } from '../jeongdap/stats';
import { type DataOrigin } from './origin-guard';

export const KPL2_STATS_VERSION = 'KPL2-STATS-1.0' as const;

export type Kpl2Decision = 'HOLD' | 'DESCRIPTIVE' | 'COMPARABLE' | 'RANK_ELIGIBLE';

export type Kpl2MetricId =
  | 'A01' | 'A02' | 'A03' | 'A04' | 'A05' | 'A06' | 'A07' | 'A08' | 'A09' | 'A10' | 'A11' | 'A12'
  | 'B01' | 'B02' | 'B03' | 'B04' | 'B05' | 'B06'
  | 'C01' | 'C02' | 'C03' | 'C04' | 'C05' | 'C06'
  | 'M01';

export interface Kpl2Packet {
  version: 'KPL2-1';
  study: string;
  planSHA: string;
  revision: string;
  origin: DataOrigin;
  audience: 'public' | 'client' | 'audit' | 'medical_private';
  metric: Kpl2MetricId;
  cell: string;
  planned: number;
  valid: number;
  unknown: number;
  ineligible: number;
  success: number;
  failed: number;
  estimate: number | null;
  unit: 'fraction' | 'hours';
  interval: [number, number] | null;
  evidence: string[];
  decision: Kpl2Decision;
  reasons: string[];
}

export class PacketValidationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'PacketValidationError';
  }
}

export interface FamilyCellInput {
  stratum: string;
  familyId: string;
  /** 계획된 단위 수 (결측 경계 산출용) */
  plannedCount: number;
  /** 각 관측의 상태: success(1), failed(0), unknown(보류), ineligible(제외) */
  outcomes: ReadonlyArray<'success' | 'failed' | 'unknown' | 'ineligible'>;
  /** 날짜·표현·서비스 셀별 서브단위 (있을 경우 동일 조건 내 평균 -> 질문군 평균) */
  conditionCells?: ReadonlyArray<ReadonlyArray<'success' | 'failed' | 'unknown' | 'ineligible'>>;
}

export interface StratifiedRateResult {
  rawNumerator: number;
  rawDenominator: number;
  rawRate: number | null;
  /** 질문군·층 표준화 추정치 (0/0 또는 빈 가중 층 존재 시 null) */
  standardizedEstimate: number | null;
  /** 빈 층을 제외한 부분 가용 추정치 */
  partialEstimate: number | null;
  /** 전체 계획 대비 판정 가능 비중 (evaluable / eligiblePlanned) */
  evaluableShare: number | null;
  /** 계획 대비 결측 경계 [하한(unknown=0), 상한(unknown=1)] */
  missingnessBounds: [number, number] | null;
  isSmallSample: boolean;
  emptyWeightedStrata: string[];
  byStratum: Record<
    string,
    {
      familyCount: number;
      evaluableRate: number | null;
      bounds: [number, number] | null;
      weight: number;
    }
  >;
}

function scoreFamilyOutcomes(
  outcomes: ReadonlyArray<'success' | 'failed' | 'unknown' | 'ineligible'>
): {
  success: number;
  failed: number;
  unknown: number;
  ineligible: number;
  evaluableRate: number | null;
} {
  const success = outcomes.filter((o) => o === 'success').length;
  const failed = outcomes.filter((o) => o === 'failed').length;
  const unknown = outcomes.filter((o) => o === 'unknown').length;
  const ineligible = outcomes.filter((o) => o === 'ineligible').length;
  const denom = success + failed;
  return {
    success,
    failed,
    unknown,
    ineligible,
    evaluableRate: denom > 0 ? success / denom : null,
  };
}

/**
 * P07 · KNOWLEDGE/SCIENCE.md §측정과 통계 검토 기준:
 * - 원시 분자/분모, 질문군·층 표준화 추정치, 판정 가능 비중, 가중 결측 경계 [하한, 상한] 병기
 * - 빈 가중 층이 존재하면 전체 표준화값은 null(보류)로 두고 partialEstimate 로 분리한다.
 */
export function computeStratifiedRate(params: {
  families: readonly FamilyCellInput[];
  stratumWeights?: Readonly<Record<string, number>>;
  minFamilyThreshold?: number;
}): StratifiedRateResult {
  const minFamilies = params.minFamilyThreshold ?? 10;

  // 동일 familyId + stratum 병합 (QA-17)
  const mergedMap = new Map<string, FamilyCellInput>();
  for (const f of params.families) {
    const key = `${f.stratum}::${f.familyId}`;
    const prev = mergedMap.get(key);
    if (!prev) {
      mergedMap.set(key, {
        stratum: f.stratum,
        familyId: f.familyId,
        plannedCount: f.plannedCount,
        outcomes: [...f.outcomes],
        conditionCells: f.conditionCells ? [...f.conditionCells] : undefined,
      });
    } else {
      mergedMap.set(key, {
        stratum: prev.stratum,
        familyId: prev.familyId,
        plannedCount: prev.plannedCount + f.plannedCount,
        outcomes: [...prev.outcomes, ...f.outcomes],
        conditionCells:
          prev.conditionCells || f.conditionCells
            ? [...(prev.conditionCells ?? []), ...(f.conditionCells ?? [])]
            : undefined,
      });
    }
  }

  const merged = Array.from(mergedMap.values());
  let rawNumerator = 0;
  let rawDenominator = 0;
  let totalPlannedEligible = 0;

  const stratumBuckets = new Map<string, FamilyCellInput[]>();
  for (const f of merged) {
    const s = scoreFamilyOutcomes(f.outcomes);
    rawNumerator += s.success;
    rawDenominator += s.success + s.failed;
    totalPlannedEligible += Math.max(0, f.plannedCount - s.ineligible);
    const list = stratumBuckets.get(f.stratum) ?? [];
    list.push(f);
    stratumBuckets.set(f.stratum, list);
  }

  const allStrataKeys = params.stratumWeights
    ? Array.from(new Set([...Object.keys(params.stratumWeights), ...Array.from(stratumBuckets.keys())]))
    : Array.from(stratumBuckets.keys());

  const defaultWeight = allStrataKeys.length > 0 ? 1 / allStrataKeys.length : 0;
  const byStratum: StratifiedRateResult['byStratum'] = {};
  const emptyWeightedStrata: string[] = [];

  let weightedSum = 0;
  let weightedLowerSum = 0;
  let weightedUpperSum = 0;
  let availableWeightSum = 0;

  for (const st of allStrataKeys) {
    const weight = params.stratumWeights ? (params.stratumWeights[st] ?? 0) : defaultWeight;
    const fams = stratumBuckets.get(st) ?? [];
    const evalRates: number[] = [];
    const lowers: number[] = [];
    const uppers: number[] = [];

    for (const f of fams) {
      let rateForFamily: number | null = null;
      if (f.conditionCells && f.conditionCells.length > 0) {
        const subRates = f.conditionCells
          .map((cell) => scoreFamilyOutcomes(cell).evaluableRate)
          .filter((r): r is number => r !== null);
        if (subRates.length > 0) {
          rateForFamily = subRates.reduce((a, b) => a + b, 0) / subRates.length;
        }
      } else {
        rateForFamily = scoreFamilyOutcomes(f.outcomes).evaluableRate;
      }
      if (rateForFamily !== null) {
        evalRates.push(rateForFamily);
      }

      const sc = scoreFamilyOutcomes(f.outcomes);
      const eligPlanned = Math.max(sc.success + sc.failed + sc.unknown, f.plannedCount - sc.ineligible);
      if (eligPlanned > 0) {
        lowers.push(sc.success / eligPlanned);
        uppers.push((eligPlanned - sc.failed) / eligPlanned);
      }
    }

    const stEval =
      evalRates.length > 0
        ? Number((evalRates.reduce((a, b) => a + b, 0) / evalRates.length).toFixed(4))
        : null;
    const stBounds: [number, number] | null =
      lowers.length > 0
        ? [
            Number((lowers.reduce((a, b) => a + b, 0) / lowers.length).toFixed(4)),
            Number((uppers.reduce((a, b) => a + b, 0) / uppers.length).toFixed(4)),
          ]
        : null;

    byStratum[st] = {
      familyCount: fams.length,
      evaluableRate: stEval,
      bounds: stBounds,
      weight,
    };

    if (stEval === null && weight > 0) {
      emptyWeightedStrata.push(st);
    } else if (stEval !== null && weight > 0) {
      weightedSum += weight * stEval;
      availableWeightSum += weight;
      if (stBounds) {
        weightedLowerSum += weight * stBounds[0];
        weightedUpperSum += weight * stBounds[1];
      }
    }
  }

  const rawRate = rawDenominator > 0 ? Number((rawNumerator / rawDenominator).toFixed(4)) : null;
  const evaluableShare =
    totalPlannedEligible > 0 ? Number((rawDenominator / totalPlannedEligible).toFixed(4)) : null;
  const partialEstimate =
    availableWeightSum > 0 ? Number((weightedSum / availableWeightSum).toFixed(4)) : null;
  const standardizedEstimate =
    emptyWeightedStrata.length === 0 && availableWeightSum > 0 ? partialEstimate : null;
  const missingnessBounds: [number, number] | null =
    emptyWeightedStrata.length === 0 && availableWeightSum > 0
      ? [
          Number((weightedLowerSum / availableWeightSum).toFixed(4)),
          Number((weightedUpperSum / availableWeightSum).toFixed(4)),
        ]
      : null;

  return {
    rawNumerator,
    rawDenominator,
    rawRate,
    standardizedEstimate,
    partialEstimate,
    evaluableShare,
    missingnessBounds,
    isSmallSample: merged.length < minFamilies,
    emptyWeightedStrata,
    byStratum,
  };
}

function createMulberry32(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 층내 질문군 단위 복원추출 (기본 5,000회 이상, P07 · QA-17 · QA-18)
 */
export function computeStratifiedClusterBootstrapCI(params: {
  strata: ReadonlyArray<{ stratum: string; weight: number; clusters: readonly ClusterObservation[] }>;
  iterations?: number;
  seed?: number;
}): {
  point: number | null;
  interval: [number, number] | null;
  clusterCount: number;
  observationCount: number;
  iterations: number;
  seed: number;
  isSmallSample: boolean;
} {
  const iterations = Math.max(5000, params.iterations ?? 5000);
  const seed = params.seed ?? 20261218;

  const normalizedStrata = params.strata.map((s) => {
    const base = computeClusterBootstrapCI(s.clusters, { iterations: 1000, seed });
    const byId = new Map<string, boolean[]>();
    for (const c of s.clusters) {
      if (!c.outcomes.length) continue;
      const list = byId.get(c.clusterId) ?? [];
      for (const o of c.outcomes) list.push(Boolean(o));
      byId.set(c.clusterId, list);
    }
    const means = Array.from(byId.values()).map(
      (arr) => arr.filter(Boolean).length / arr.length
    );
    return {
      stratum: s.stratum,
      weight: s.weight,
      means,
      clusterCount: base.clusterCount,
      observationCount: base.observationCount,
      point: base.point,
    };
  });

  const totalClusters = normalizedStrata.reduce((a, s) => a + s.clusterCount, 0);
  const totalObs = normalizedStrata.reduce((a, s) => a + s.observationCount, 0);

  if (totalClusters === 0 || normalizedStrata.some((s) => s.weight > 0 && s.means.length === 0)) {
    return {
      point: null,
      interval: null,
      clusterCount: totalClusters,
      observationCount: totalObs,
      iterations,
      seed,
      isSmallSample: true,
    };
  }

  const totalWeight = normalizedStrata.reduce((a, s) => a + s.weight, 0);
  const point = Number(
    (
      normalizedStrata.reduce(
        (acc, s) => acc + s.weight * (s.point ?? 0),
        0
      ) / (totalWeight || 1)
    ).toFixed(4)
  );

  const rng = createMulberry32(seed);
  const boot: number[] = [];
  for (let b = 0; b < iterations; b++) {
    let sum = 0;
    for (const s of normalizedStrata) {
      if (s.weight <= 0 || s.means.length === 0) continue;
      let stMean = 0;
      for (let i = 0; i < s.means.length; i++) {
        stMean += s.means[Math.floor(rng() * s.means.length)];
      }
      sum += s.weight * (stMean / s.means.length);
    }
    boot.push(sum / (totalWeight || 1));
  }
  boot.sort((a, b) => a - b);
  const lo = Number(boot[Math.floor(iterations * 0.025)].toFixed(4));
  const hi = Number(boot[Math.min(iterations - 1, Math.floor(iterations * 0.975))].toFixed(4));

  return {
    point,
    interval: [lo, hi],
    clusterCount: totalClusters,
    observationCount: totalObs,
    iterations,
    seed,
    isSmallSample: totalClusters < 10,
  };
}

/**
 * QA-19 · G16 · 02_공표용_연구계획:
 * 동시 구간(Simultaneous CI) 기반 단독 1위 판정.
 * 선두와 경쟁 팀 중 어느 한 쌍이라도 차이 95% 동시 구간이 0을 포함하거나,
 * 민감도 제외(서비스/날짜/자사 인용) 시 선두가 바뀌면 단독 선두를 보류한다.
 */
export function evaluateSimultaneousTeamRankings(params: {
  teamClusterScores: Record<string, readonly number[]>;
  iterations?: number;
  seed?: number;
  sensitivityLeaders?: readonly string[];
}): {
  topTeam: string | null;
  soleLeaderAllowed: boolean;
  holdReasons: string[];
  pairwiseSimultaneousCIs: Array<{
    teamA: string;
    teamB: string;
    diff: number;
    lower: number;
    upper: number;
    includesZero: boolean;
  }>;
} {
  const teams = Object.keys(params.teamClusterScores).sort();
  if (teams.length < 2) {
    return {
      topTeam: teams[0] ?? null,
      soleLeaderAllowed: false,
      holdReasons: ['INSUFFICIENT_TEAMS_FOR_RANKING'],
      pairwiseSimultaneousCIs: [],
    };
  }

  const n = Math.min(...teams.map((t) => params.teamClusterScores[t].length));
  if (n < 2) {
    return {
      topTeam: null,
      soleLeaderAllowed: false,
      holdReasons: ['INSUFFICIENT_CLUSTERS'],
      pairwiseSimultaneousCIs: [],
    };
  }

  const means: Record<string, number> = {};
  for (const t of teams) {
    const arr = params.teamClusterScores[t].slice(0, n);
    means[t] = arr.reduce((a, b) => a + b, 0) / n;
  }

  const sortedByMean = [...teams].sort((a, b) => means[b] - means[a]);
  const leader = sortedByMean[0];
  const others = sortedByMean.slice(1);

  const iterations = Math.max(2000, params.iterations ?? 2000);
  const rng = createMulberry32(params.seed ?? 20261218);
  const maxAbsCenteredDevs: number[] = [];

  for (let b = 0; b < iterations; b++) {
    const idxList: number[] = [];
    for (let i = 0; i < n; i++) idxList.push(Math.floor(rng() * n));
    let maxDev = 0;
    for (const other of others) {
      let bootLeader = 0;
      let bootOther = 0;
      for (const idx of idxList) {
        bootLeader += params.teamClusterScores[leader][idx];
        bootOther += params.teamClusterScores[other][idx];
      }
      const bootDiff = bootLeader / n - bootOther / n;
      const obsDiff = means[leader] - means[other];
      maxDev = Math.max(maxDev, Math.abs(bootDiff - obsDiff));
    }
    maxAbsCenteredDevs.push(maxDev);
  }
  maxAbsCenteredDevs.sort((a, b) => a - b);
  const crit = maxAbsCenteredDevs[Math.min(iterations - 1, Math.floor(iterations * 0.95))];

  const pairwiseSimultaneousCIs = others.map((other) => {
    const diff = Number((means[leader] - means[other]).toFixed(4));
    const lower = Number((diff - crit).toFixed(4));
    const upper = Number((diff + crit).toFixed(4));
    return {
      teamA: leader,
      teamB: other,
      diff,
      lower,
      upper,
      includesZero: lower <= 0 && upper >= 0,
    };
  });

  const holdReasons: string[] = [];
  if (pairwiseSimultaneousCIs.some((p) => p.includesZero)) {
    holdReasons.push('SIMULTANEOUS_CI_INCLUDES_ZERO');
  }
  if (
    params.sensitivityLeaders &&
    params.sensitivityLeaders.some((sl) => sl !== leader)
  ) {
    holdReasons.push('SENSITIVITY_LEADER_CHANGED');
  }

  return {
    topTeam: leader,
    soleLeaderAllowed: holdReasons.length === 0,
    holdReasons,
    pairwiseSimultaneousCIs,
  };
}

/**
 * KPL2-1 패킷 조립 및 의미 제약 검증 (contracts/packet.schema.json + contracts/README.md)
 */
export function buildAndValidateKpl2Packet(input: Omit<Kpl2Packet, 'version'>): Kpl2Packet {
  const packet: Kpl2Packet = { version: 'KPL2-1', ...input };

  if (!/^[a-f0-9]{64}$/.test(packet.planSHA)) {
    throw new PacketValidationError('INVALID_PLAN_SHA', 'planSHA는 64자리 SHA-256이어야 합니다');
  }
  if (packet.valid !== packet.success + packet.failed + packet.unknown + packet.ineligible) {
    throw new PacketValidationError(
      'INVALID_VALID_PARTITION',
      'valid는 success + failed + unknown + ineligible 합과 같아야 합니다'
    );
  }
  if (packet.valid > packet.planned) {
    throw new PacketValidationError(
      'VALID_EXCEEDS_PLANNED',
      `valid(${packet.valid})가 planned(${packet.planned})를 초과할 수 없습니다`
    );
  }
  if (packet.metric === 'M01' && packet.audience !== 'medical_private' && packet.audience !== 'audit') {
    throw new PacketValidationError(
      'MEDICAL_PACKET_AUDIENCE_FORBIDDEN',
      `M01 의료 패킷은 medical_private 또는 audit 만 허용됩니다 (요청: ${packet.audience})`
    );
  }
  if (new Set(packet.evidence).size !== packet.evidence.length) {
    throw new PacketValidationError('DUPLICATE_EVIDENCE_REF', 'evidence 배열에 중복 항목을 둘 수 없습니다');
  }
  if (packet.unit === 'fraction') {
    if (packet.success + packet.failed === 0 && packet.estimate !== null) {
      throw new PacketValidationError(
        'ZERO_DENOM_ESTIMATE_NOT_NULL',
        '분모(success+failed)가 0이면 estimate는 null이어야 합니다'
      );
    }
    if (packet.estimate !== null && (packet.estimate < 0 || packet.estimate > 1)) {
      throw new PacketValidationError('ESTIMATE_OUT_OF_RANGE', 'fraction 추정치는 0..1이어야 합니다');
    }
  }
  if (packet.interval !== null) {
    if (packet.interval.length !== 2 || packet.interval[0] > packet.interval[1]) {
      throw new PacketValidationError('INVALID_INTERVAL', 'interval은 [하한, 상한] 순서여야 합니다');
    }
  }
  if (packet.decision === 'HOLD' && packet.reasons.length === 0) {
    throw new PacketValidationError('EMPTY_HOLD_REASONS', 'HOLD 상태에는 reasons가 비어 있을 수 없습니다');
  }
  // 내부 패킷은 replay/synthetic 을 audit+HOLD 에서만 검산용으로 허용하고, public/client 경로는 live 외 차단
  if (packet.origin !== 'live') {
    const allowedInternalAudit =
      packet.audience === 'audit' &&
      (packet.origin === 'replay' || (packet.origin === 'synthetic' && packet.decision === 'HOLD'));
    if (!allowedInternalAudit) {
      throw new PacketValidationError(
        'NON_LIVE_PACKET_FORBIDDEN',
        `비실측(${packet.origin}) 패킷은 ${packet.audience} 경로로 생성할 수 없습니다`
      );
    }
  }
  return packet;
}

/**
 * 02_공표용_연구계획 §3: 군집 구조를 보존한 모의실험 검정력 추정
 */
export function simulateClusterPower(params: {
  controlClusterMeans: readonly number[];
  treatedShift: number;
  simulations?: number;
  seed?: number;
}): {
  simulations: number;
  estimatedPower: number;
  meanClusterCount: number;
} {
  const sims = Math.max(200, params.simulations ?? 500);
  const rng = createMulberry32(params.seed ?? 20261218);
  const n = params.controlClusterMeans.length;
  if (n < 2) return { simulations: sims, estimatedPower: 0, meanClusterCount: n };

  let rejections = 0;
  for (let s = 0; s < sims; s++) {
    const sampleA: number[] = [];
    const sampleB: number[] = [];
    for (let i = 0; i < n; i++) {
      const baseA = params.controlClusterMeans[Math.floor(rng() * n)];
      const baseB = Math.min(1, Math.max(0, params.controlClusterMeans[Math.floor(rng() * n)] + params.treatedShift));
      sampleA.push(baseA);
      sampleB.push(baseB);
    }
    const meanA = sampleA.reduce((a, b) => a + b, 0) / n;
    const meanB = sampleB.reduce((a, b) => a + b, 0) / n;
    const varA = sampleA.reduce((a, x) => a + (x - meanA) ** 2, 0) / Math.max(1, n - 1);
    const varB = sampleB.reduce((a, x) => a + (x - meanB) ** 2, 0) / Math.max(1, n - 1);
    const se = Math.sqrt(varA / n + varB / n);
    if (se > 0 && Math.abs(meanB - meanA) / se >= 1.96) {
      rejections += 1;
    }
  }
  return {
    simulations: sims,
    estimatedPower: Number((rejections / sims).toFixed(4)),
    meanClusterCount: n,
  };
}
