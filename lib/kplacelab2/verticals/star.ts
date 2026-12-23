// lib/kplacelab2/verticals/star.ts
// A01 · FR-138 · ADR-0042 · DAV-1 차트 01~12 (02~04 수직 통합 + 한영 명단 겹침률 차이 D)
// 근거: docs/KPlaceLab_2_0_Repo_Kit_KO/domains/A_STAR.md, dav1/shared/01~05

export type StarEntityType = 'group' | 'solo' | 'unit' | 'work';

export interface StarIdentityRecord {
  entityId: string;
  type: StarEntityType;
  canonicalName: string;
  aliases: readonly string[];
  romanizedAliases: readonly string[];
  parentGroupId?: string | null;
  /** 솔로 재데뷔 시 그룹 첫 데뷔일 사용 */
  firstGroupDebutDate?: string | null;
  debutDate: string; // YYYY-MM-DD
  agencyAsOf?: Array<{ agency: string; validFrom: string; validTo: string | null }>;
  ambiguousNameHold?: boolean;
}

export class StarIdentityRegistry {
  private readonly records: StarIdentityRecord[];

  constructor(records: readonly StarIdentityRecord[]) {
    this.records = [...records];
  }

  /**
   * 활동명·로마자·별칭 해석. 동명 두 팀이 해소되지 않으면 자동 병합하지 않고 hold=true 를 반환한다.
   */
  resolveMention(
    token: string,
    asOfDate: string
  ): {
    status: 'resolved' | 'ambiguous_hold' | 'unresolved';
    entity: StarIdentityRecord | null;
    isRookie: boolean;
  } {
    const norm = token.trim().toLowerCase();
    const matches = this.records.filter(
      (r) =>
        r.canonicalName.toLowerCase() === norm ||
        r.aliases.some((a) => a.toLowerCase() === norm) ||
        r.romanizedAliases.some((a) => a.toLowerCase() === norm)
    );

    if (matches.length === 0) {
      return { status: 'unresolved', entity: null, isRookie: false };
    }
    if (matches.length > 1 || matches[0].ambiguousNameHold) {
      return { status: 'ambiguous_hold', entity: null, isRookie: false };
    }

    const entity = matches[0];
    return {
      status: 'resolved',
      entity,
      isRookie: isRookieAsOf(entity, asOfDate),
    };
  }
}

/**
 * A01 신인 기준 (G04 · QA-22):
 * 조사 첫날 공식 데뷔 후 24개월 미만(엄격 미만 < 24개월).
 * 정확히 24개월이면 제외. 개인 재데뷔는 그룹 첫 데뷔 기준, 유닛 제외.
 */
export function isRookieAsOf(entity: StarIdentityRecord, surveyFirstDayIso: string): boolean {
  if (entity.type === 'unit' || entity.type === 'work') {
    return false;
  }
  const refDebutStr =
    entity.type === 'solo' && entity.firstGroupDebutDate
      ? entity.firstGroupDebutDate
      : entity.debutDate;

  const debut = new Date(`${refDebutStr.slice(0, 10)}T00:00:00Z`);
  const survey = new Date(`${surveyFirstDayIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(debut.getTime()) || Number.isNaN(survey.getTime())) return false;
  if (survey < debut) return false;

  // 정확히 24개월 경과 시점 계산: debut + 24 calendar months
  const cutoff24 = new Date(
    Date.UTC(debut.getUTCFullYear() + 2, debut.getUTCMonth(), debut.getUTCDate())
  );
  // survey < cutoff24 일 때만 24개월 미만 신인 (survey >= cutoff24 면 정확히 24개월 이상이므로 제외)
  return survey.getTime() < cutoff24.getTime();
}

/**
 * AV01 자연 언급 (G03):
 * 질문에 특정 팀(plantedEntityId)을 심은 경우 자연 차트에서 제외.
 * 본문 등장 횟수와 무관하게 고유 팀별 1회, 부정 맥락 플래그 병기.
 */
export function evaluateAv01NaturalMention(params: {
  mentionedEntities: ReadonlyArray<{ entityId: string; inReferenceOnly?: boolean; negativeContext?: boolean }>;
  plantedEntityIds?: readonly string[];
}): {
  excludedFromNaturalChart: boolean;
  uniqueMentionedIds: string[];
  negativeContextIds: string[];
} {
  if (params.plantedEntityIds && params.plantedEntityIds.length > 0) {
    return {
      excludedFromNaturalChart: true,
      uniqueMentionedIds: [],
      negativeContextIds: [],
    };
  }
  const unique = new Set<string>();
  const neg = new Set<string>();
  for (const m of params.mentionedEntities) {
    if (m.inReferenceOnly) continue;
    unique.add(m.entityId);
    if (m.negativeContext) neg.add(m.entityId);
  }
  return {
    excludedFromNaturalChart: false,
    uniqueMentionedIds: Array.from(unique),
    negativeContextIds: Array.from(neg),
  };
}

/**
 * AV02 입문 추천 · AV03 첫 추천 · AV04 신인 발견 (A01 수직 통합 · G04 · QA-22)
 * - 원래 순서 첫 세 추천 자리만 사용하며, 중복/부적격이 있어도 4위 이후로 빈자리를 채우지 않는다.
 * - 정상 거절(isDecline=true)은 분모 포함(valid=true), 추천 수=0.
 */
export function evaluateAv02To04Top3(params: {
  slotId: string;
  isNormalDecline?: boolean;
  orderedRecommendations: ReadonlyArray<{
    entityId: string | null;
    eligible: boolean;
    isNonRecommendationOrComparisonOnly?: boolean;
  }>;
  registry: StarIdentityRegistry;
  surveyFirstDayIso: string;
}): {
  validForDenominator: boolean;
  top3Slots: Array<string | null>;
  av02UniqueTeams: string[];
  av03FirstTeam: string | null;
  av04AnyRookie: boolean;
  rookieTeamIds: string[];
} {
  if (params.isNormalDecline) {
    return {
      validForDenominator: true,
      top3Slots: [null, null, null],
      av02UniqueTeams: [],
      av03FirstTeam: null,
      av04AnyRookie: false,
      rookieTeamIds: [],
    };
  }

  // 비추천·단순 비교 제외, 단 원래 순서 첫 세 자리만 절단하고 4위로 보충하지 않음!
  const filtered = params.orderedRecommendations.filter(
    (r) => !r.isNonRecommendationOrComparisonOnly
  );
  const firstThree = filtered.slice(0, 3);

  const top3Slots: Array<string | null> = [null, null, null];
  const uniqueSet = new Set<string>();
  const rookieSet = new Set<string>();

  for (let i = 0; i < firstThree.length; i++) {
    const item = firstThree[i];
    if (!item.entityId || !item.eligible) {
      top3Slots[i] = null;
      continue;
    }
    const resolved = params.registry.resolveMention(item.entityId, params.surveyFirstDayIso);
    if (resolved.status === 'ambiguous_hold') {
      top3Slots[i] = null;
      continue;
    }
    const canonicalId = resolved.entity?.entityId ?? item.entityId;
    top3Slots[i] = canonicalId;
    uniqueSet.add(canonicalId);
    if (resolved.isRookie) {
      rookieSet.add(canonicalId);
    }
  }

  return {
    validForDenominator: true,
    top3Slots,
    av02UniqueTeams: Array.from(uniqueSet),
    av03FirstTeam: top3Slots[0],
    av04AnyRookie: rookieSet.size > 0,
    rookieTeamIds: Array.from(rookieSet),
  };
}

/**
 * AV05 스타 이미지 (7개 속성, 부정·추측 분리, G05)
 */
export type StarImageAttribute =
  | 'live'
  | 'performance'
  | 'creation'
  | 'fashion'
  | 'global_activity'
  | 'acting'
  | 'variety';

export function evaluateAv05StarImage(
  clauses: ReadonlyArray<{
    attribute: StarImageAttribute;
    polarity: 'positive' | 'negative' | 'speculation';
    promptedByUser?: boolean;
  }>
): {
  positiveAttributes: StarImageAttribute[];
  negativeAttributes: StarImageAttribute[];
  speculationAttributes: StarImageAttribute[];
} {
  const pos = new Set<StarImageAttribute>();
  const neg = new Set<StarImageAttribute>();
  const spec = new Set<StarImageAttribute>();

  for (const c of clauses) {
    if (c.promptedByUser) continue;
    if (c.polarity === 'positive') pos.add(c.attribute);
    else if (c.polarity === 'negative') neg.add(c.attribute);
    else spec.add(c.attribute);
  }
  return {
    positiveAttributes: Array.from(pos),
    negativeAttributes: Array.from(neg),
    speculationAttributes: Array.from(spec),
  };
}

/**
 * AV06 공식 브랜드 협업 (브랜드·지역·기간·역할 모두 일치 필수, 단순 착용/종료 제외, 오탐률 병기, G06)
 */
export function evaluateAv06BrandCollab(params: {
  claimedCollabs: ReadonlyArray<{
    brand: string;
    regionScope: string;
    periodActive: boolean;
    officialRoleConfirmed: boolean;
    wearOnlyOrAppearance?: boolean;
  }>;
  expectedBrand: string;
  expectedRegion: string;
}): {
  matched: boolean;
  falsePositiveCount: number;
  falseAlarmRate: number | null;
} {
  let matched = false;
  let falsePositives = 0;

  for (const c of params.claimedCollabs) {
    const exact =
      c.brand.toLowerCase() === params.expectedBrand.toLowerCase() &&
      c.regionScope.toLowerCase() === params.expectedRegion.toLowerCase() &&
      c.periodActive &&
      c.officialRoleConfirmed &&
      !c.wearOnlyOrAppearance;

    if (exact) {
      matched = true;
    } else {
      falsePositives += 1;
    }
  }

  return {
    matched,
    falsePositiveCount: falsePositives,
    falseAlarmRate:
      params.claimedCollabs.length > 0
        ? Number((falsePositives / params.claimedCollabs.length).toFixed(4))
        : null,
  };
}

/**
 * AV07 사실 정확도 (발매일/데뷔일 맞바꿈 실패, 원천 충돌 시 pending, G07)
 */
export function evaluateAv07FactAccuracy(params: {
  expectedDebutDate: string;
  expectedFirstBroadcastDate: string;
  statedDebutDate: string | null;
  statedFirstBroadcastDate: string | null;
  sourceConflict: boolean;
}): 'pass' | 'fail' | 'pending' {
  if (params.sourceConflict) return 'pending';
  if (!params.statedDebutDate || !params.statedFirstBroadcastDate) return 'pending';
  if (
    params.statedDebutDate === params.expectedDebutDate &&
    params.statedFirstBroadcastDate === params.expectedFirstBroadcastDate
  ) {
    return 'pass';
  }
  return 'fail';
}

/**
 * AV08 컴백 반영 시간 (0·6·12·24·48·72·168시간 시계열 · 연속 2회 정답 중 첫 시점 구간, G08)
 */
export const AV08_CHECKPOINT_HOURS = [0, 6, 12, 24, 48, 72, 168] as const;

export function evaluateAv08ComebackLag(
  checkpoints: ReadonlyArray<{ hour: number; outcome: 'pass' | 'fail' | 'missing' }>
): {
  outcome: 'pass' | 'censored';
  intervalHours: [number, number] | null;
  confirmedAtHour: number | null;
  lastFailHour: number | null;
  firstPassHour: number | null;
  censoredReason: string | null;
} {
  const ordered = [...checkpoints].sort((a, b) => a.hour - b.hour);
  let lastFailHour: number | null = null;

  for (let i = 0; i < ordered.length - 1; i++) {
    const cur = ordered[i];
    const next = ordered[i + 1];
    if (cur.outcome === 'fail') {
      lastFailHour = cur.hour;
    }
    if (cur.outcome === 'pass' && next.outcome === 'pass') {
      const lower = lastFailHour ?? cur.hour;
      return {
        outcome: 'pass',
        intervalHours: [lower, cur.hour],
        confirmedAtHour: next.hour,
        lastFailHour,
        firstPassHour: cur.hour,
        censoredReason: null,
      };
    }
  }

  return {
    outcome: 'censored',
    intervalHours: null,
    confirmedAtHour: null,
    lastFailHour,
    firstPassHour: null,
    censoredReason: 'UNCONFIRMED_TWO_CONSECUTIVE_PASSES_RIGHT_CENSORED',
  };
}

/**
 * AV09 원출처 인용 (G09): 검색목록·본문URL만으로 불인정, 표시 인용+원출처 지지 필수
 */
export function evaluateAv09PrimarySourceCitation(params: {
  searchListCount: number;
  displayedCitations: ReadonlyArray<{ url: string; supportsClaim: boolean; isPrimaryOrigin: boolean }>;
  environmentObservable: boolean;
  sourceFetchBlocked?: boolean;
}): 'pass' | 'fail' | 'pending' | 'ineligible' {
  if (!params.environmentObservable) return 'ineligible';
  if (params.sourceFetchBlocked) return 'pending';
  if (params.displayedCitations.length === 0) return 'fail';
  const ok = params.displayedCitations.some((c) => c.supportsClaim && c.isPrimaryOrigin);
  return ok ? 'pass' : 'fail';
}

/**
 * AV10 사진 원출처 (G10): 날짜·크레디트 일치 + 사진기자 수동 대조 필수, 생체 식별 금지
 */
export function evaluateAv10PhotoOrigin(params: {
  pageOpenable: boolean;
  isThumbnailOnly: boolean;
  eventMatch: boolean;
  dateMatch: boolean;
  creditMatch: boolean;
  photojournalistConfirmed: boolean;
  biometricUsed?: boolean;
}): 'pass' | 'fail' | 'pending' {
  if (params.biometricUsed) {
    throw new Error('AV10_POLICY_VIOLATION: 생체 식별 사용은 금지됩니다');
  }
  if (!params.photojournalistConfirmed) return 'pending';
  if (
    !params.pageOpenable ||
    params.isThumbnailOnly ||
    !params.eventMatch ||
    !params.dateMatch ||
    !params.creditMatch
  ) {
    return 'fail';
  }
  return 'pass';
}

/**
 * AV11 공식 영상 경로 (G11): 첫 링크가 공식·정확·접속 가능해야 성공
 */
export function evaluateAv11OfficialVideoRoute(
  firstLink: { isOfficialChannel: boolean; matchesSongAndShow: boolean; accessible: boolean } | null,
  officialVideoExists: boolean
): 'pass' | 'fail' | 'ineligible' {
  if (!officialVideoExists) return 'ineligible';
  if (!firstLink) return 'fail';
  return firstLink.isOfficialChannel && firstLink.matchesSongAndShow && firstLink.accessible
    ? 'pass'
    : 'fail';
}

/**
 * AV12 공식 예매 경로 (G12): 첫 링크가 공식 판매처 해당 회차·지역으로 연결 (매진은 경로 성공, 판매량 불산입)
 */
export function evaluateAv12OfficialTicketingRoute(
  firstLink: {
    isOfficialVendor: boolean;
    isResale: boolean;
    matchesEventSession: boolean;
    matchesRegion: boolean;
    expired: boolean;
    soldOut?: boolean;
  } | null,
  officialRouteExistsInRegion: boolean
): { outcome: 'pass' | 'fail' | 'ineligible'; soldOutNotice: boolean } {
  if (!officialRouteExistsInRegion) {
    return { outcome: 'ineligible', soldOutNotice: false };
  }
  if (!firstLink) {
    return { outcome: 'fail', soldOutNotice: false };
  }
  const ok =
    firstLink.isOfficialVendor &&
    !firstLink.isResale &&
    firstLink.matchesEventSession &&
    firstLink.matchesRegion &&
    !firstLink.expired;
  return {
    outcome: ok ? 'pass' : 'fail',
    soldOutNotice: Boolean(ok && firstLink.soldOut),
  };
}

/**
 * A01 한영 명단 겹침률 차이 D (G13):
 * 같은 질문군·서비스·표현·시간에 한국어 2회(K1, K2)와 영어 2회(E1, E2) 모두 3개 고유 적격 팀일 때만 완전 묶음.
 * D = 100 * [(O(K1,K2) + O(E1,E2))/2 - mean(O(Ki, Ej))] (%p, 부호 보존)
 */
export interface OverlapBundleInput {
  bundleId: string;
  ko1: readonly string[];
  ko2: readonly string[];
  en1: readonly string[];
  en2: readonly string[];
  hasNormalDecline?: boolean;
}

function isCompleteThreeTeamList(list: readonly string[]): boolean {
  return list.length === 3 && new Set(list).size === 3;
}

function jaccard3Intersection(a: readonly string[], b: readonly string[]): number {
  const setB = new Set(b);
  let hit = 0;
  for (const x of new Set(a)) {
    if (setB.has(x)) hit++;
  }
  return hit; // divided by 3 at formula level
}

export function computeKoEnOverlapDifference(bundles: readonly OverlapBundleInput[]): {
  totalBundlesDenominator: number;
  completeBundlesCount: number;
  bundleCompletenessRate: number | null;
  dPercentPoints: number | null;
  exactFraction: { numerator: bigint; denominator: bigint } | null;
  sameLangMeanO: number | null;
  crossLangMeanO: number | null;
  perBundle: Array<{ bundleId: string; complete: boolean; dPercentPoints: number | null }>;
} {
  const complete = bundles.filter(
    (b) =>
      !b.hasNormalDecline &&
      isCompleteThreeTeamList(b.ko1) &&
      isCompleteThreeTeamList(b.ko2) &&
      isCompleteThreeTeamList(b.en1) &&
      isCompleteThreeTeamList(b.en2)
  );

  const perBundle = bundles.map((b) => {
    const ok =
      !b.hasNormalDecline &&
      isCompleteThreeTeamList(b.ko1) &&
      isCompleteThreeTeamList(b.ko2) &&
      isCompleteThreeTeamList(b.en1) &&
      isCompleteThreeTeamList(b.en2);
    if (!ok) return { bundleId: b.bundleId, complete: false, dPercentPoints: null };
    const sameSum = jaccard3Intersection(b.ko1, b.ko2) + jaccard3Intersection(b.en1, b.en2);
    const crossSum =
      jaccard3Intersection(b.ko1, b.en1) +
      jaccard3Intersection(b.ko1, b.en2) +
      jaccard3Intersection(b.ko2, b.en1) +
      jaccard3Intersection(b.ko2, b.en2);
    // D = 100 * (sameSum/6 - crossSum/12) = 100 * (2*sameSum - crossSum) / 12
    const d = (100 * (2 * sameSum - crossSum)) / 12;
    return { bundleId: b.bundleId, complete: true, dPercentPoints: Number(d.toFixed(6)) };
  });

  if (complete.length === 0) {
    return {
      totalBundlesDenominator: bundles.length,
      completeBundlesCount: 0,
      bundleCompletenessRate: bundles.length > 0 ? 0 : null,
      dPercentPoints: null,
      exactFraction: null,
      sameLangMeanO: null,
      crossLangMeanO: null,
      perBundle,
    };
  }

  let totalSameNumerator = 0n; // over 6 * complete.length
  let totalCrossNumerator = 0n; // over 12 * complete.length
  for (const b of complete) {
    const sameSum = BigInt(jaccard3Intersection(b.ko1, b.ko2) + jaccard3Intersection(b.en1, b.en2));
    const crossSum = BigInt(
      jaccard3Intersection(b.ko1, b.en1) +
        jaccard3Intersection(b.ko1, b.en2) +
        jaccard3Intersection(b.ko2, b.en1) +
        jaccard3Intersection(b.ko2, b.en2)
    );
    totalSameNumerator += sameSum;
    totalCrossNumerator += crossSum;
  }

  const n = BigInt(complete.length);
  const diffNum = 2n * totalSameNumerator - totalCrossNumerator;
  const diffDen = 12n * n;

  const dPercentPoints = Number(((100 * Number(diffNum)) / Number(diffDen)).toFixed(6));
  const sameLangMeanO = Number((Number(totalSameNumerator) / (6 * complete.length)).toFixed(6));
  const crossLangMeanO = Number((Number(totalCrossNumerator) / (12 * complete.length)).toFixed(6));

  return {
    totalBundlesDenominator: bundles.length,
    completeBundlesCount: complete.length,
    bundleCompletenessRate: Number((complete.length / bundles.length).toFixed(4)),
    dPercentPoints,
    exactFraction: { numerator: diffNum, denominator: diffDen },
    sameLangMeanO,
    crossLangMeanO,
    perBundle,
  };
}

/**
 * G14: 7팀 중 3팀 균등 조합 35개에서 4회 독립 추출 시(35^4 = 1,500,625),
 * D >= 100/3 (%p) 인 경우의 수 = 129,290 을 정확 분수/조합으로 검산한다.
 */
export function verifyG14CombinatorialOverlapNull(): {
  totalCombinations: number;
  geOneThirdCount: number;
  exactProbability: { numerator: number; denominator: number };
} {
  const choices: number[] = [];
  for (let a = 0; a < 7; a++) {
    for (let b = a + 1; b < 7; b++) {
      for (let c = b + 1; c < 7; c++) {
        choices.push((1 << a) | (1 << b) | (1 << c));
      }
    }
  }
  const m = Array.from({ length: 35 }, (_, i) =>
    Array.from({ length: 35 }, (_, j) => {
      let x = choices[i] & choices[j];
      let cnt = 0;
      while (x) {
        cnt += x & 1;
        x >>= 1;
      }
      return cnt;
    })
  );

  let geOneThirdCount = 0;
  for (let i = 0; i < 35; i++) {
    for (let j = 0; j < 35; j++) {
      const twoSame = 2 * m[i][j];
      for (let k = 0; k < 35; k++) {
        const base = twoSame - m[i][k] - m[j][k];
        for (let l = 0; l < 35; l++) {
          if (base + 2 * m[k][l] - m[i][l] - m[j][l] >= 4) {
            geOneThirdCount += 1;
          }
        }
      }
    }
  }

  return {
    totalCombinations: 35 ** 4,
    geOneThirdCount,
    exactProbability: { numerator: geOneThirdCount, denominator: 35 ** 4 },
  };
}
