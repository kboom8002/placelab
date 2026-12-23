// lib/fan-prior/perception-profile.ts
// FPWP01 · FR-FP-03:
// K-STAR 실측(origin='live') 다회차 관측에서 대상 × 언어 × 모델별 AI 인식 프로필을 조립한다.
//  - 비실측(synthetic/replay) 혼입 즉시 차단 (assertLiveOriginOnly)
//  - 측정 조건 누락 차단 (INV-7)
//  - 단발/중복 rep 제외 (INV-8)
//  - 미성년 개인(solo) 프로필·속성 차단 (TC-FP-14)
//  - 순위·점유율·비율·원문 배제, verdict6 정수 건수와 통제 어휘 속성만 출력 (TC-FP-05)

import { assertLiveOriginOnly } from '../kplacelab2/origin-guard';
import {
  assertControlledAttributeKey,
  assertNoForbiddenOutputKeys,
  assertNoPseudonymOrPii,
  assertNotPublicUnitRef,
  assertValidBcp47,
  isMinorIndividualBlocked,
  ISO_DATETIME_RE,
} from './guards';
import { evaluateKStarPerceptionStability, KSTAR_MIN_UNIQUE_REPS } from './stability';
import {
  FanPriorValidationError,
  type KStarObservationInput,
  type PerceptionAttributeV01,
  type PerceptionEntityType,
  type PerceptionProfileItemV01,
  type StarEntityGovernanceMeta,
  type Verdict6Counts,
  type Verdict6Label,
} from './types';

const VALID_VERDICT6 = new Set<Verdict6Label>([
  'correct',
  'outdated',
  'confused',
  'fabricated',
  'asserted',
  'honest_unknown',
]);

export interface ExcludedProfileEntry {
  entityId: string;
  entityType: PerceptionEntityType;
  lang: string;
  model: string;
  reason: 'minor_solo_blocked' | 'single_or_insufficient_reps' | 'no_observations';
}

export interface BuildPerceptionProfilesResult {
  profiles: PerceptionProfileItemV01[];
  excluded: ExcludedProfileEntry[];
}

export function buildPerceptionProfilesFromKStar(
  observations: readonly KStarObservationInput[],
  entityGovernanceById: Readonly<Record<string, StarEntityGovernanceMeta>> = {},
  options?: { minUniqueReps?: number }
): BuildPerceptionProfilesResult {
  // TC-FP-03: synthetic / replay 혼입 시 즉시 OriginIsolationError 발생
  const liveOnly = assertLiveOriginOnly(observations, 'fan-prior AI 인식 프로필');

  const minUniqueReps = options?.minUniqueReps ?? KSTAR_MIN_UNIQUE_REPS;
  const groups = new Map<
    string,
    {
      entityId: string;
      entityType: PerceptionEntityType;
      lang: string;
      model: string;
      items: KStarObservationInput[];
    }
  >();

  for (const obs of liveOnly) {
    assertNoPseudonymOrPii(obs);
    assertNoForbiddenOutputKeys(obs);
    assertNotPublicUnitRef(obs.entityId);

    const mc = obs.measurementCondition;
    if (
      !mc ||
      !mc.model?.trim() ||
      !mc.modelFamily?.trim() ||
      !mc.language?.trim() ||
      !mc.promptVersion?.trim() ||
      typeof mc.searchEnabled !== 'boolean' ||
      !mc.observedAt ||
      !ISO_DATETIME_RE.test(mc.observedAt)
    ) {
      throw new FanPriorValidationError(
        'MISSING_MEASUREMENT_CONDITION',
        `관측(${obs.observationId})에 필수 측정 조건이 누락되었습니다 (INV-7)`
      );
    }
    assertValidBcp47(mc.language);
    if (!VALID_VERDICT6.has(obs.verdict6)) {
      throw new FanPriorValidationError(
        'INVALID_VERDICT6_LABEL',
        `유효하지 않은 verdict6 판정값입니다: ${obs.verdict6}`
      );
    }
    for (const attrKey of obs.attributeKeys) {
      assertControlledAttributeKey(attrKey);
    }

    const groupKey = `${obs.entityId}::${obs.entityType}::${mc.language}::${mc.model}`;
    const existing = groups.get(groupKey);
    if (existing) {
      existing.items.push(obs);
    } else {
      groups.set(groupKey, {
        entityId: obs.entityId,
        entityType: obs.entityType,
        lang: mc.language,
        model: mc.model,
        items: [obs],
      });
    }
  }

  const profiles: PerceptionProfileItemV01[] = [];
  const excluded: ExcludedProfileEntry[] = [];

  for (const g of Array.from(groups.values())) {
    const govMeta = entityGovernanceById[g.entityId];

    // TC-FP-14: 미성년 아티스트 개인(solo) 프로필·속성 차단 (그룹 단위만 허용)
    if (isMinorIndividualBlocked(g.entityType, govMeta)) {
      excluded.push({
        entityId: g.entityId,
        entityType: g.entityType,
        lang: g.lang,
        model: g.model,
        reason: 'minor_solo_blocked',
      });
      continue;
    }

    // TC-FP-04: 단발/중복 rep 제외 및 K-STAR 안정성 판정
    const stability = evaluateKStarPerceptionStability(
      g.items.map((i) => ({ rep: i.rep, verdict6: i.verdict6 })),
      minUniqueReps
    );
    if (!stability.passedGate) {
      excluded.push({
        entityId: g.entityId,
        entityType: g.entityType,
        lang: g.lang,
        model: g.model,
        reason: stability.reason === 'no_observations' ? 'no_observations' : 'single_or_insufficient_reps',
      });
      continue;
    }

    // verdict6 정수 건수 집계 (비율/순위 금지)
    const verdict6: Verdict6Counts = {};
    const attrSupport = new Map<string, { value: string | number | null; supportN: number }>();
    let latestObservedAt = g.items[0].measurementCondition.observedAt;

    for (const item of g.items) {
      verdict6[item.verdict6] = (verdict6[item.verdict6] ?? 0) + 1;
      if (item.measurementCondition.observedAt > latestObservedAt) {
        latestObservedAt = item.measurementCondition.observedAt;
      }
      const uniqueKeysInResp = new Set(item.attributeKeys);
      for (const k of Array.from(uniqueKeysInResp)) {
        const prev = attrSupport.get(k);
        const val = item.attributeValues?.[k] ?? null;
        if (prev) {
          prev.supportN += 1;
        } else {
          attrSupport.set(k, { value: val, supportN: 1 });
        }
      }
    }

    const nResponses = g.items.length;
    if (nResponses <= 0) {
      excluded.push({
        entityId: g.entityId,
        entityType: g.entityType,
        lang: g.lang,
        model: g.model,
        reason: 'no_observations',
      });
      continue;
    }

    // 속성 키 알파벳순 정렬 (빈도/순위 정렬 금지)
    const attributes: PerceptionAttributeV01[] = Array.from(attrSupport.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, info]) => ({
        key,
        value: info.value,
        support_n: info.supportN,
      }));

    profiles.push({
      entity_id: g.entityId,
      entity_type: g.entityType,
      lang: g.lang,
      model: g.model,
      observed_at: latestObservedAt,
      n_responses: nResponses,
      verdict6,
      stability: stability.stability,
      attributes,
    });
  }

  // 결정론적 알파벳순 정렬 (점수/건수/순위 정렬 절대 금지)
  profiles.sort((a, b) =>
    a.entity_id.localeCompare(b.entity_id) ||
    a.lang.localeCompare(b.lang) ||
    a.model.localeCompare(b.model)
  );

  assertNoPseudonymOrPii(profiles);
  assertNoForbiddenOutputKeys(profiles);

  return { profiles, excluded };
}
