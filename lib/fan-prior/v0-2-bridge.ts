// lib/fan-prior/v0-2-bridge.ts
// FPWP06 · FR-FP-13 ~ FR-FP-16 · 제안 ADR-0049 (기본 OFF):
//   - 순위 회차 재사용 프로필 정렬(1.1 ai_perception_profile + 묶음 v0.1 프로필)
//   - 따로 측정 프로필 표시 및 1.1 송신 차단
//   - 대상별 따로 측정 vs 순위 측정 질문 수 비율 보고(ADR-0049 반증 조건)
//   - 신인 사다리 L0~L4 지표 변환 및 미검증 L5 차단

import { buildAiPerceptionProfileV11 } from '../kplacelab2/rankings/ai-perception-profile';
import type {
  AiPerceptionMetricV11,
  AiPerceptionProfileRecordV11,
} from '../kplacelab2/rankings/types';
import {
  assertNoPersonaStructureKeys,
  assertNotPublicUnitRef,
  assertNotSimulatedDataOrigin,
  isFanPriorRankingReuseEnabled,
} from './guards';
import {
  FanPriorFeatureDisabledError,
  FanPriorFirewallError,
  type NewcomerLadderProfileInput,
  type PerceptionProfileItemV01,
  type RankingRunProfileInput,
  type SeparateMeasurementRatioReport,
  type SeparateQuestionRatioTargetInput,
  type TaggedPerceptionProfile,
} from './types';

export function buildAlignedProfilesFromRankingRun(
  input: RankingRunProfileInput,
  options?: { reuseRankingEnabled?: boolean }
): {
  v11Record: AiPerceptionProfileRecordV11;
  taggedProfile: TaggedPerceptionProfile;
} {
  if (!isFanPriorRankingReuseEnabled(options?.reuseRankingEnabled)) {
    throw new FanPriorFeatureDisabledError('fan_prior_reuse_ranking_runs');
  }

  assertNotSimulatedDataOrigin(input);
  assertNoPersonaStructureKeys(input);
  assertNotPublicUnitRef(input.entityId);

  const built = buildAiPerceptionProfileV11({
    correlationId: input.correlationId,
    scopeId: input.scopeId,
    entityRef: input.entityId,
    rankingKind: input.rankingKind,
    cycleId: input.cycleId,
    parcelSetId: input.parcelSetId,
    revision: input.revision,
    locale: input.locale,
    market: input.market,
    modelFamily: input.modelFamily,
    modelVersion: input.modelVersion,
    metrics: input.metrics.map((m) => ({
      metric_id: m.metricId,
      numerator: m.numerator,
      denominator: m.denominator,
      estimate: m.estimate,
      ci_low: m.ciLow,
      ci_high: m.ciHigh,
      method: m.method,
    })),
    stability: {
      top1_flip_rate: input.top1FlipRate,
      engine_overlap_top5: input.engineOverlapTop5,
      repeats: input.repeats,
    },
    measurementCondition: {
      prompt_version: input.promptVersion,
      search_enabled: input.searchEnabled,
      observed_from: input.observedFrom,
      observed_to: input.observedTo,
    },
    dataOrigin: input.dataOrigin,
    recordedAt: input.observedAt,
  });

  const bundleProfile: PerceptionProfileItemV01 = {
    entity_id: built.record.payload.entity_ref,
    entity_type: input.entityType,
    lang: built.record.payload.locale,
    model: built.record.payload.model_version,
    observed_at: built.record.recorded_at,
    n_responses: input.nResponses,
    verdict6: { ...input.verdict6 },
    stability: input.stability,
    attributes: input.attributes.map((a) => ({ ...a })),
  };

  const taggedProfile: TaggedPerceptionProfile = {
    profile: bundleProfile,
    profileSource: 'ranking_reuse',
    parcelSetRef: {
      parcel_set_id: built.record.payload.parcel_set_ref.parcel_set_id,
      revision: built.record.payload.parcel_set_ref.revision,
    },
    v11ExportEligible: true,
  };

  return { v11Record: built.record, taggedProfile };
}

export function buildSeparateMeasurementProfile(
  profile: PerceptionProfileItemV01
): TaggedPerceptionProfile {
  assertNoPersonaStructureKeys(profile);
  assertNotSimulatedDataOrigin(profile);
  assertNotPublicUnitRef(profile.entity_id);
  return {
    profile: { ...profile, verdict6: { ...profile.verdict6 }, attributes: profile.attributes.map((a) => ({ ...a })) },
    profileSource: 'separate_measurement',
    parcelSetRef: null,
    v11ExportEligible: false,
  };
}

export function assertEligibleForV11ProfileExport(tagged: TaggedPerceptionProfile): void {
  if (
    tagged.profileSource !== 'ranking_reuse' ||
    !tagged.v11ExportEligible ||
    !tagged.parcelSetRef
  ) {
    throw new FanPriorFirewallError(
      'SEPARATE_MEASUREMENT_NOT_ALLOWED_IN_V11',
      '따로 측정한 프로필은 순위 필지 참조가 없으므로 공동 계약 1.1 기록으로 내보낼 수 없습니다 (FR-FP-13)',
      422
    );
  }
}

export function computeSeparateVsRankingQuestionRatio(
  targets: readonly SeparateQuestionRatioTargetInput[]
): SeparateMeasurementRatioReport {
  const perTarget = targets.map((t) => {
    const ranking = Math.max(0, Math.floor(t.rankingQuestionCount));
    const separate = Math.max(0, Math.floor(t.separateQuestionCount));
    const total = ranking + separate;
    return {
      entityId: t.entityId,
      rankingQuestionCount: ranking,
      separateQuestionCount: separate,
      separateRatio: total > 0 ? Number((separate / total).toFixed(4)) : 0,
      moreSeparateThanRanking: separate > ranking,
    };
  });

  const targetsWithMoreSeparate = perTarget.filter((r) => r.moreSeparateThanRanking).length;
  const totalTargets = perTarget.length;

  return {
    perTarget,
    targetsWithMoreSeparate,
    totalTargets,
    adr0049FalsificationTriggered: totalTargets > 0 && targetsWithMoreSeparate * 2 >= totalTargets,
  };
}

export function buildNewcomerLadderV11Metrics(
  input: NewcomerLadderProfileInput
): AiPerceptionMetricV11[] {
  if (input.l5 && input.l5CoreVerified !== true) {
    throw new FanPriorFirewallError(
      'L5_UNVERIFIED_FORBIDDEN',
      '정서 정합(L5)은 페르소나·평정 코어 검증 전에는 ai_perception_profile에 실을 수 없습니다 (FR-FP-16)',
      422
    );
  }

  const entries: Array<[string, NewcomerLadderProfileInput['l0']]> = [
    ['L0_existence_awareness', input.l0],
    ['L1_accurate_profile', input.l1],
    ['L2_discovery_inclusion', input.l2],
    ['L3_connection_rate', input.l3],
    ['L4_action_reach', input.l4],
  ];

  return entries.map(([metricId, e]) => ({
    metric_id: metricId,
    numerator: e.numerator,
    denominator: e.denominator,
    estimate: e.estimate,
    ci_low: e.ciLow,
    ci_high: e.ciHigh,
    method: e.method,
  }));
}
