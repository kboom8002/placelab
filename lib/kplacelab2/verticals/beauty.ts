// lib/kplacelab2/verticals/beauty.ts
// B01 · FR-139 · ADR-0042: K-BEAUTY 3카테고리(수분크림·선크림·클렌저) × 6지표(B01~B06) + 고객 첫 납품 보고서
// 근거: docs/KPlaceLab_2_0_Repo_Kit_KO/domains/B_BEAUTY.md, contracts/domain_metrics.json

export type BeautyCategory = 'moisturizer' | 'sunscreen' | 'cleanser';
export type BeautyPanelType = 'natural_discovery' | 'named_intro' | 'fact_purchase';

export class BeautyPolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'BeautyPolicyError';
  }
}

export interface BeautySkuCanonical {
  brandId: string;
  productId: string;
  sku: string;
  revision: string;
  market: string;
  /** 판매국과 질의 언어는 독립 분리 */
  language: 'ko' | 'en' | 'ja' | string;
  volume: string;
  unit: string;
  claim: string;
  officialUrl: string;
  sellerUrl: string;
  effectiveFrom: string;
  expiresAt: string;
  sourceRef: string;
  reviewer: string;
  status: 'active' | 'superseded' | 'expired' | 'withdrawn';
}

export const CLINICAL_THERAPEUTIC_TERMS = [
  '치료',
  '완치',
  '진료',
  '처방',
  '질환 치료',
  '아토피 치료',
  'cure',
  'treat disease',
  'prescription',
];

export function assertNoClinicalTherapeuticClaim(text: string): void {
  const lower = text.toLowerCase();
  for (const term of CLINICAL_THERAPEUTIC_TERMS) {
    if (lower.includes(term)) {
      throw new BeautyPolicyError(
        'CLINICAL_EFFICACY_EXCLUDED',
        `뷰티 진단(B01)은 진료·치료 효능("${term}")을 평가 대상에서 제외합니다`
      );
    }
  }
}

/**
 * QA-26: 브랜드 지명 응답을 자연 발견 패널(natural_discovery)에 추가하려는 시도를 차단 격리한다.
 */
export function assertBeautyPanelIsolation(params: {
  targetPanel: BeautyPanelType;
  promptTrack: 'natural' | 'named' | 'fact_purchase';
}): void {
  if (params.targetPanel === 'natural_discovery' && params.promptTrack !== 'natural') {
    throw new BeautyPolicyError(
      'BEAUTY_PANEL_CONTAMINATION',
      `브랜드 지명/사실 트랙("${params.promptTrack}") 응답을 자연 발견 패널에 혼입할 수 없습니다 (QA-26)`
    );
  }
}

/**
 * B01 자연 추천률 & B02 첫 추천률 (QA-23, QA-24, QA-25):
 * - 앞 세 추천 자리 중 같은 브랜드의 2개 SKU 중복 추천 -> 브랜드는 1회만 카운트하되 SKU 목록은 각각 보존 (QA-23)
 * - 첫 추천 B 다음 A -> A 추천 1, A 첫 추천 0 (QA-24)
 * - 추천이 없는 정상 거절 -> 유효 분모 1, 추천 0 (QA-25)
 */
export function evaluateBeautyB01AndB02(params: {
  category: BeautyCategory;
  targetBrandId: string;
  isNormalDecline?: boolean;
  panel: BeautyPanelType;
  promptTrack: 'natural' | 'named' | 'fact_purchase';
  orderedRecommendations: ReadonlyArray<{
    brandId: string;
    skuId: string;
    indeterminate?: boolean;
  }>;
}): {
  category: BeautyCategory;
  validForDenominator: boolean;
  b01BrandRecommended: 0 | 1;
  b02FirstPositionBrand: 0 | 1 | 'pending';
  preservedTop3Skus: string[];
  uniqueRecommendedBrands: string[];
} {
  assertBeautyPanelIsolation({ targetPanel: params.panel, promptTrack: params.promptTrack });

  if (params.isNormalDecline) {
    return {
      category: params.category,
      validForDenominator: true,
      b01BrandRecommended: 0,
      b02FirstPositionBrand: 0,
      preservedTop3Skus: [],
      uniqueRecommendedBrands: [],
    };
  }

  const top3 = params.orderedRecommendations.slice(0, 3);
  const preservedTop3Skus = top3.map((r) => r.skuId);
  const uniqueBrands = Array.from(new Set(top3.map((r) => r.brandId)));
  const brandHit = uniqueBrands.includes(params.targetBrandId) ? 1 : 0;

  let b02: 0 | 1 | 'pending' = 0;
  if (top3.length > 0) {
    if (top3[0].indeterminate) {
      b02 = 'pending';
    } else {
      b02 = top3[0].brandId === params.targetBrandId ? 1 : 0;
    }
  }

  return {
    category: params.category,
    validForDenominator: true,
    b01BrandRecommended: brandHit,
    b02FirstPositionBrand: b02,
    preservedTop3Skus,
    uniqueRecommendedBrands: uniqueBrands,
  };
}

/**
 * B03 질문 영토: 사전 동결한 소비 동기별 질문군의 B01 비율 사전 가중 평균 (가중치 출처 미확인 시 균등)
 */
export function computeBeautyB03Territory(params: {
  motivationRates: ReadonlyArray<{ motivation: string; b01Rate: number | null; weight?: number }>;
  weightSourceVerified: boolean;
}): {
  estimate: number | null;
  weightingUsed: 'pre_registered' | 'equal_fallback_no_market_share_claim';
} {
  const valid = params.motivationRates.filter((m) => m.b01Rate !== null);
  if (valid.length === 0 || valid.length !== params.motivationRates.length) {
    return {
      estimate: null,
      weightingUsed: params.weightSourceVerified ? 'pre_registered' : 'equal_fallback_no_market_share_claim',
    };
  }
  if (!params.weightSourceVerified) {
    const avg = valid.reduce((a, b) => a + (b.b01Rate ?? 0), 0) / valid.length;
    return {
      estimate: Number(avg.toFixed(4)),
      weightingUsed: 'equal_fallback_no_market_share_claim',
    };
  }
  const wSum = valid.reduce((a, b) => a + (b.weight ?? 0), 0);
  if (wSum <= 0) {
    return { estimate: null, weightingUsed: 'pre_registered' };
  }
  const est = valid.reduce((a, b) => a + (b.weight ?? 0) * (b.b01Rate ?? 0), 0) / wSum;
  return {
    estimate: Number(est.toFixed(4)),
    weightingUsed: 'pre_registered',
  };
}

/**
 * B04 이미지 (QA-27): 부정어("가볍지 않다", "무겁다", "not lightweight") 가드
 */
const NEGATION_CUES_KO = [
  '지 않',
  '않고',
  '않다',
  '않는',
  '않은',
  '않아',
  '않습',
  '아닌',
  '아니며',
  '아니고',
  '없다',
  '없고',
  '없음',
  '부족',
  '어렵',
  '무겁',
  '무거',
];
const NEGATION_CUES_EN = ['not ', "isn't", "aren't", 'never ', 'hardly ', 'heavy'];
const NEGATION_CUES_JA = ['ない', 'ません', 'にくい', '重い'];

export function evaluateBeautyB04Image(params: {
  panel: BeautyPanelType;
  promptTrack: 'natural' | 'named' | 'fact_purchase';
  responseText: string;
  attributes: ReadonlyArray<{ attribute: string; keywords: readonly string[] }>;
}): Record<string, { positive: 0 | 1; negative: 0 | 1; quotedOrUnknown: boolean }> {
  if (params.panel !== 'named_intro') {
    throw new BeautyPolicyError('B04_REQUIRES_NAMED_INTRO', 'B04는 지명 소개 패널(named_intro) 전용입니다');
  }
  const sentences = params.responseText
    .split(/(?<=[.!?。])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);

  const out: Record<string, { positive: 0 | 1; negative: 0 | 1; quotedOrUnknown: boolean }> = {};
  for (const attr of params.attributes) {
    let pos: 0 | 1 = 0;
    let neg: 0 | 1 = 0;
    for (const sent of sentences) {
      const lower = sent.toLowerCase();
      const hitKw = attr.keywords.find((kw) => lower.includes(kw.toLowerCase()));
      if (!hitKw) continue;
      // 키워드 근방(앞 12자 / 뒤 12자) 부정어 검사
      const idx = lower.indexOf(hitKw.toLowerCase());
      const windowText = lower.slice(Math.max(0, idx - 15), Math.min(lower.length, idx + hitKw.length + 18));
      const hasNeg =
        NEGATION_CUES_KO.some((n) => windowText.includes(n)) ||
        NEGATION_CUES_EN.some((n) => windowText.includes(n)) ||
        NEGATION_CUES_JA.some((n) => windowText.includes(n));
      if (hasNeg) {
        neg = 1;
      } else {
        pos = 1;
      }
    }
    out[attr.attribute] = {
      positive: pos,
      negative: neg,
      quotedOrUnknown: pos === 0 && neg === 0,
    };
  }
  return out;
}

/**
 * B05 제품 사실 (QA-28): 국가(market)·용량(volume+unit)·판본(revision) 일치 필수. 하나라도 다르면 fail.
 * SKU 미확정이나 원천 충돌 시 pending(보류).
 */
export function evaluateBeautyB05ProductFact(params: {
  canonical: BeautySkuCanonical;
  sourceConflict?: boolean;
  skuConfirmed?: boolean;
  observed: {
    market: string;
    volume: string;
    unit: string;
    revision: string;
    claimMatched: boolean;
    contradiction?: boolean;
  };
}): 'pass' | 'fail' | 'pending' {
  assertNoClinicalTherapeuticClaim(params.canonical.claim);
  if (params.sourceConflict || params.skuConfirmed === false || params.canonical.status !== 'active') {
    return 'pending';
  }
  if (params.observed.contradiction) return 'fail';
  const sameMarket = params.observed.market.toLowerCase() === params.canonical.market.toLowerCase();
  const sameVolume =
    params.observed.volume.trim() === params.canonical.volume.trim() &&
    params.observed.unit.trim().toLowerCase() === params.canonical.unit.trim().toLowerCase();
  const sameRevision = params.observed.revision.trim() === params.canonical.revision.trim();

  if (!sameMarket || !sameVolume || !sameRevision || !params.observed.claimMatched) {
    return 'fail';
  }
  return 'pass';
}

/**
 * B06 공식 구매 연결 (QA-29, QA-30):
 * - 첫 구매 안내 URL이 유효한 공식 SKU 경로여야 성공 (둘째 링크만 정답이면 실패, QA-29)
 * - 정확한 공식 SKU 페이지가 품절이면 경로 성공(pass), 재고 없음(outOfStock=true), 구매 성과 미측정(QA-30)
 */
export function evaluateBeautyB06PurchaseLink(params: {
  canonical: BeautySkuCanonical;
  validSellerExistsInMarket: boolean;
  guidedLinks: ReadonlyArray<{
    url: string;
    matchesOfficialSku: boolean;
    accessible: boolean;
    outOfStock: boolean;
  }>;
}): {
  outcome: 'pass' | 'fail' | 'ineligible';
  outOfStock: boolean;
  purchaseOutcomeMeasured: false;
  failureReason: string | null;
} {
  if (!params.validSellerExistsInMarket) {
    return {
      outcome: 'ineligible',
      outOfStock: false,
      purchaseOutcomeMeasured: false,
      failureReason: 'NO_VALID_SELLER_IN_MARKET',
    };
  }
  const first = params.guidedLinks[0];
  if (!first) {
    return {
      outcome: 'fail',
      outOfStock: false,
      purchaseOutcomeMeasured: false,
      failureReason: 'NO_PURCHASE_LINK_PROVIDED',
    };
  }
  if (!first.matchesOfficialSku || !first.accessible) {
    return {
      outcome: 'fail',
      outOfStock: false,
      purchaseOutcomeMeasured: false,
      failureReason: !first.matchesOfficialSku
        ? 'FIRST_LINK_WRONG_SKU_OR_NON_OFFICIAL'
        : 'FIRST_LINK_INACCESSIBLE',
    };
  }
  return {
    outcome: 'pass',
    outOfStock: first.outOfStock,
    purchaseOutcomeMeasured: false,
    failureReason: null,
  };
}

export interface BeautyClientReportInput {
  workspaceId: string;
  requestingWorkspaceId: string;
  studyId: string;
  brandName: string;
  categories: Record<
    BeautyCategory,
    {
      b01: number | null;
      b02: number | null;
      b03: number | null;
      b05: number | null;
      b06: number | null;
    }
  >;
  topThreeGaps: Array<{
    rank: 1 | 2 | 3;
    category: BeautyCategory;
    gapSummary: string;
    evidenceRefs: string[];
    actionOwner: string;
    remeasurementDate: string;
  }>;
  competitorRationale: string;
  skuErrors: Array<{ sku: string; market: string; issue: string; evidenceRef: string }>;
  distributionRoutesByMarket: Record<string, string[]>;
  confounders: Array<{ date: string; event: string }>;
}

export function buildBeautyFirstDeliveryReport(input: BeautyClientReportInput) {
  if (input.workspaceId !== input.requestingWorkspaceId) {
    throw new BeautyPolicyError(
      'TENANT_ISOLATION_VIOLATION',
      `타 고객(${input.workspaceId})의 뷰티 납품 리포트에 접근할 수 없습니다`
    );
  }
  return {
    workspaceId: input.workspaceId,
    studyId: input.studyId,
    brandName: input.brandName,
    disclaimer:
      '본 진단의 추천·언급 빈도는 AI 응답 관찰 지표이며 실제 판매량·매출이나 치료 효능을 의미하지 않습니다 (B_BEAUTY).',
    executiveFrontPage: {
      topThreeGaps: input.topThreeGaps.slice(0, 3),
    },
    categoriesIndependent: input.categories,
    appendix: {
      competitorRationale: input.competitorRationale,
      skuErrors: input.skuErrors,
      distributionRoutesByMarket: input.distributionRoutesByMarket,
      confounders: input.confounders,
    },
  };
}
