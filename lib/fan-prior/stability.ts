// lib/fan-prior/stability.ts
// FPWP01 · INV-8: K-STAR 전용 다회차 안정성 판정기.
// 공공 측정 안정성 모듈과 완전히 분리하여 공공 층 비접촉(TC-FP-13)을 지킨다.

import type { PerceptionStability, Verdict6Label } from './types';

export interface KStarRepVerdict {
  rep: number;
  verdict6: Verdict6Label;
}

export interface KStarStabilityResult {
  passedGate: boolean;
  stability: PerceptionStability;
  uniqueReps: number;
  totalObservations: number;
  disagreementCount: number;
  reason: 'ok' | 'no_observations' | 'single_or_insufficient_reps';
}

export const KSTAR_MIN_UNIQUE_REPS = 3;

/**
 * 단발 관측(1회 또는 동일 rep 복제)은 통과시키지 않는다(INV-8 · TC-FP-04).
 * 고유 rep >= minUniqueReps 인 경우 다수 verdict6 라벨 기준 불일치 비율로 안정성을 판정한다.
 *  - 불일치 <= floor(total * 0.25) -> 'stable'
 *  - 불일치 >  floor(total * 0.50) -> 'undetermined'
 *  - 그 외 -> 'unstable'
 */
export function evaluateKStarPerceptionStability(
  observations: readonly KStarRepVerdict[],
  minUniqueReps = KSTAR_MIN_UNIQUE_REPS
): KStarStabilityResult {
  if (observations.length === 0) {
    return {
      passedGate: false,
      stability: 'undetermined',
      uniqueReps: 0,
      totalObservations: 0,
      disagreementCount: 0,
      reason: 'no_observations',
    };
  }

  const uniqueRepSet = new Set(observations.map((o) => o.rep));
  const uniqueReps = uniqueRepSet.size;
  if (uniqueReps < minUniqueReps) {
    return {
      passedGate: false,
      stability: 'undetermined',
      uniqueReps,
      totalObservations: observations.length,
      disagreementCount: 0,
      reason: 'single_or_insufficient_reps',
    };
  }

  const counts = new Map<Verdict6Label, number>();
  for (const o of observations) {
    counts.set(o.verdict6, (counts.get(o.verdict6) ?? 0) + 1);
  }
  let maxCount = 0;
  counts.forEach((c) => {
    if (c > maxCount) maxCount = c;
  });
  const total = observations.length;
  const disagreementCount = total - maxCount;

  let stability: PerceptionStability;
  if (disagreementCount <= Math.floor(total * 0.25)) {
    stability = 'stable';
  } else if (disagreementCount > Math.floor(total * 0.5)) {
    stability = 'undetermined';
  } else {
    stability = 'unstable';
  }

  return {
    passedGate: true,
    stability,
    uniqueReps,
    totalObservations: total,
    disagreementCount,
    reason: 'ok',
  };
}
