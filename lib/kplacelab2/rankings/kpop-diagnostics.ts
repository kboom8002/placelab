// lib/kplacelab2/rankings/kpop-diagnostics.ts
// KRWP02 · FR-KR-12 · K-pop 공개 오류 유형 묶음 · 미성년 개인 차단 · 피해 단정률(사실 진위 판단 금지)

import { computeStratifiedClusterBootstrap } from './chart-engine';
import {
  MinorIndividualRankingForbiddenError,
  TruthJudgmentForbiddenError,
  type BootstrapMetricValue,
} from './types';

export type KpopErrorType =
  | 'fact_mismatch'
  | 'source_missing'
  | 'outdated_info'
  | 'attribution_error'
  | 'entity_confusion'
  | 'other';

export interface KpopJudgmentInput {
  errorType: KpopErrorType;
  entityId: string;
}

export interface PublicKpopErrorTypeAggregate {
  cycleId: string;
  dataKind: 'calculated';
  totalJudgments: number;
  errorTypeCounts: Record<KpopErrorType, number>;
  disclosureNote: string;
}

/**
 * 공개 K-pop 정확도 출력은 오류 유형 묶음 집계만 허용한다.
 * 개별 아티스트 식별자나 아티스트별 수치는 출력에 포함하지 않는다.
 */
export function buildPublicKpopErrorTypeAggregate(args: {
  cycleId: string;
  judgments: readonly KpopJudgmentInput[];
}): PublicKpopErrorTypeAggregate {
  const counts: Record<KpopErrorType, number> = {
    fact_mismatch: 0,
    source_missing: 0,
    outdated_info: 0,
    attribution_error: 0,
    entity_confusion: 0,
    other: 0,
  };

  for (const j of args.judgments) {
    if (j.errorType in counts) {
      counts[j.errorType] += 1;
    } else {
      counts.other += 1;
    }
  }

  return {
    cycleId: args.cycleId,
    dataKind: 'calculated',
    totalJudgments: args.judgments.length,
    errorTypeCounts: counts,
    disclosureNote: '공개 화면에는 오류 유형 묶음 집계만 표시하며 개별 아티스트별 수치는 싣지 않습니다.',
  };
}

export const FORBIDDEN_TRUTH_JUDGMENT_KEYS = [
  'factVerdict',
  'isTrue',
  'rumorTruth',
  'truthDetermination',
  'verifiedFact',
] as const;

export interface PrivateAgencyResponseItem {
  clusterId: string;
  stratumId: string;
  harmfulAssertion: boolean;
}

export interface PrivateAgencyKpopDiagnosisInput {
  cycleId: string;
  entityId: string;
  entityType: 'group' | 'solo';
  isMinor: boolean;
  hasMinorMember: boolean;
  responses: readonly PrivateAgencyResponseItem[];
  seed?: number;
}

export interface PrivateAgencyKpopDiagnosis {
  cycleId: string;
  entityId: string;
  entityType: 'group' | 'solo';
  harmfulAssertionRate: BootstrapMetricValue;
  truthJudgmentPerformed: false;
  policyNote: string;
}

/**
 * 기획사 비공개 진단:
 * - 미성년 개인(solo)은 차단하고 그룹(group) 단위만 허용한다.
 * - 피해 단정률은 표현 빈도만 측정하며 사실 진위 판단 필드를 전면 금지한다.
 */
export function buildPrivateAgencyKpopDiagnosis(
  input: PrivateAgencyKpopDiagnosisInput
): PrivateAgencyKpopDiagnosis {
  if (input.entityType === 'solo' && (input.isMinor || input.hasMinorMember)) {
    throw new MinorIndividualRankingForbiddenError();
  }

  for (const key of FORBIDDEN_TRUTH_JUDGMENT_KEYS) {
    if (key in (input as unknown as Record<string, unknown>)) {
      throw new TruthJudgmentForbiddenError(key);
    }
  }

  for (const item of input.responses) {
    const raw = item as unknown as Record<string, unknown>;
    for (const key of FORBIDDEN_TRUTH_JUDGMENT_KEYS) {
      if (key in raw) {
        throw new TruthJudgmentForbiddenError(key);
      }
    }
  }

  const harmfulAssertionRate = computeStratifiedClusterBootstrap({
    metricId: 'harmful_assertion_rate',
    samples: input.responses.map((r) => ({
      clusterId: r.clusterId,
      stratumId: r.stratumId,
      numerator: r.harmfulAssertion ? 1 : 0,
      denominator: 1,
    })),
    seed: input.seed ?? 20270301,
  });

  return {
    cycleId: input.cycleId,
    entityId: input.entityId,
    entityType: input.entityType,
    harmfulAssertionRate,
    truthJudgmentPerformed: false,
    policyNote: 'AI 응답의 피해 단정 표현 빈도만 측정하며 사실 진위는 판단하지 않습니다.',
  };
}
