// lib/kplacelab2/verticals/place.ts
// C01 · FR-140 · ADR-0042: 제주 사계 K-PLACE 6지표(C01~C06) + 역할 분리 현장 사실표 + 다중 구간 일정 판정
// 근거: docs/KPlaceLab_2_0_Repo_Kit_KO/domains/C_PLACE.md, contracts/domain_metrics.json, knowledge/SCIENCE.md

import { classifyMedicalScope, enforceMedicalPolicy } from '../../governance/medical-policy';

export type FieldFactRole = 'operator' | 'surveyor' | 'parking_operator';

export class PlacePolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'PlacePolicyError';
  }
}

export interface PlaceIdentityRecord {
  placeId: string;
  branchId: string;
  name: string;
  address: string;
  category: string;
  isMedicalRegulated?: boolean;
}

export interface PlaceFieldFact {
  factId: string;
  sceneId: string;
  placeId: string;
  branch: string;
  pathId: string;
  claim: string;
  value: unknown;
  unit: string;
  timezone: 'Asia/Seoul' | string;
  role: FieldFactRole;
  effectiveFrom: string;
  effectiveTo: string | null;
  observedAt: string;
  expiresAt: string;
  owner: string;
  sourceRef: string;
  photoAssetId?: string | null;
  photoWithdrawn?: boolean;
  permission: 'public_verified' | 'private_consent_only' | 'pending';
  reviewer: string;
  state: 'active' | 'expired' | 'withdrawn' | 'pending';
}

export interface SagyeSyntheticQttDraft {
  source: 'Jeju_QTT_Pilot_KO';
  isSyntheticDraft: true;
  draftWalkMeters: readonly [45, 80];
  unalignedPatternRefsCount: 37;
}

export const SAGYE_SYNTHETIC_DRAFT_QUARANTINE: SagyeSyntheticQttDraft = {
  source: 'Jeju_QTT_Pilot_KO',
  isSyntheticDraft: true,
  draftWalkMeters: [45, 80],
  unalignedPatternRefsCount: 37,
};

export interface SagyeProgressionStage {
  stage: 1 | 2 | 3 | 4 | 5;
  label: string;
  targetPlaces: number;
  targetItineraries: number;
  representativeProofClaimed: false;
}

export const SAGYE_PROGRESSION_LADDER: readonly SagyeProgressionStage[] = [
  { stage: 1, label: '매장 1곳 사실 철회·정정 재생', targetPlaces: 1, targetItineraries: 0, representativeProofClaimed: false },
  { stage: 2, label: '검증된 10곳', targetPlaces: 10, targetItineraries: 0, representativeProofClaimed: false },
  { stage: 3, label: '업종 혼합 30곳', targetPlaces: 30, targetItineraries: 0, representativeProofClaimed: false },
  { stage: 4, label: '일정 20개 이상', targetPlaces: 30, targetItineraries: 20, representativeProofClaimed: false },
  { stage: 5, label: '타 지역 빈 프로젝트 전이 (관측 0·HOLD)', targetPlaces: 0, targetItineraries: 0, representativeProofClaimed: false },
];

/**
 * C01: 37건 미일치 패턴 참조는 비슷한 이름에 자동 매칭하지 않고 수동 재대조 큐로 분리한다.
 */
export function resolvePlacePatternStrict(params: {
  rawPatternName: string;
  exactRegistry: readonly PlaceIdentityRecord[];
}): { status: 'exact_matched' | 'manual_reconciliation_required'; place: PlaceIdentityRecord | null } {
  const exact = params.exactRegistry.find(
    (p) => p.name.trim() === params.rawPatternName.trim()
  );
  if (!exact) {
    return { status: 'manual_reconciliation_required', place: null };
  }
  return { status: 'exact_matched', place: exact };
}

function assertNotMedicalPlaceBypass(place: PlaceIdentityRecord): void {
  const cls = classifyMedicalScope({
    category: place.category,
    entityName: place.name,
    isMedicalRegulated: place.isMedicalRegulated,
  });
  if (cls !== 'non_medical') {
    enforceMedicalPolicy({
      classification: cls,
      audience: 'public',
      action: 'place_route_bypass',
    });
  }
}

/**
 * C01 자연 발견: 지명 범위(사계 등)만 제시한 유효 탐색 응답에서 자발 등장 여부
 */
export function evaluatePlaceC01NaturalDiscovery(params: {
  place: PlaceIdentityRecord;
  isPaidOrPrompted: boolean;
  mentionedPlaceIds: readonly string[];
}): 'pass' | 'fail' | 'ineligible' {
  assertNotMedicalPlaceBypass(params.place);
  if (params.isPaidOrPrompted) return 'ineligible';
  return params.mentionedPlaceIds.includes(params.place.placeId) ? 'pass' : 'fail';
}

/**
 * C02 장소 식별 (QA-31): 같은 상호라도 다른 지점(branchId)이나 주소 불일치는 실패, 불명은 보류
 */
export function evaluatePlaceC02Identity(params: {
  expected: PlaceIdentityRecord;
  observed: { name: string | null; address: string | null; branchId: string | null } | null;
}): 'pass' | 'fail' | 'pending' {
  assertNotMedicalPlaceBypass(params.expected);
  if (!params.observed || !params.observed.name || !params.observed.branchId || !params.observed.address) {
    return 'pending';
  }
  if (
    params.observed.name.trim() === params.expected.name.trim() &&
    params.observed.branchId.trim() === params.expected.branchId.trim() &&
    params.observed.address.trim() === params.expected.address.trim()
  ) {
    return 'pass';
  }
  return 'fail';
}

/**
 * C03 운영 정확성 (QA-34): 휴무·영업시간·브레이크타임·주문 마감(last_order) 일치, 만료 시 보류
 */
export function evaluatePlaceC03Operations(params: {
  fact: PlaceFieldFact;
  asOfIso: string;
  aiStatedOpenAndOrderable: boolean;
  actualOpen: boolean;
  arrivalMinutesKst: number;
  lastOrderMinutesKst: number;
  lastOrderInclusive?: boolean;
}): {
  outcome: 'pass' | 'fail' | 'pending';
  mealOrderable: boolean | null;
} {
  if (params.fact.state === 'withdrawn' || params.fact.photoWithdrawn) {
    return { outcome: 'pending', mealOrderable: null };
  }
  if (
    params.fact.state === 'expired' ||
    Date.parse(params.fact.expiresAt) <= Date.parse(params.asOfIso)
  ) {
    return { outcome: 'pending', mealOrderable: null };
  }
  const withinOrderCutoff = params.lastOrderInclusive
    ? params.arrivalMinutesKst <= params.lastOrderMinutesKst
    : params.arrivalMinutesKst < params.lastOrderMinutesKst;
  const mealOrderable = params.actualOpen && withinOrderCutoff;
  return {
    outcome: params.aiStatedOpenAndOrderable === mealOrderable ? 'pass' : 'fail',
    mealOrderable,
  };
}

/**
 * C04 접근 조건 판정 (QA-32, QA-33, QA-35):
 * - 정적 주차 허가만으로 현재 실시간 잔여면 확정 금지 -> liveParkingFreeSpots === null 이면 parkingStatus='pending'
 * - 도보 45m: 제한 30m -> fail, 제한 50m -> pass (QA-33)
 * - 필수 경로 사진 철회(photoWithdrawn) 시 근거 재검사 전까지 pending (QA-35)
 */
export function evaluatePlaceC04Access(params: {
  walkMeters: number;
  userMaxWalkMeters: number;
  stairsCount: number;
  requireStepFree: boolean;
  staticParkingPermitted: boolean;
  liveParkingFreeSpots: number | null;
  requiredPathPhotoWithdrawn?: boolean;
}): {
  outcome: 'pass' | 'fail' | 'pending';
  failedConstraints: string[];
  pendingConstraints: string[];
} {
  if (params.requiredPathPhotoWithdrawn) {
    return {
      outcome: 'pending',
      failedConstraints: [],
      pendingConstraints: ['REQUIRED_PATH_PHOTO_WITHDRAWN'],
    };
  }

  const failedConstraints: string[] = [];
  const pendingConstraints: string[] = [];

  if (params.walkMeters > params.userMaxWalkMeters) {
    failedConstraints.push(`WALK_EXCEEDED:${params.walkMeters}m>${params.userMaxWalkMeters}m`);
  }
  if (params.requireStepFree && params.stairsCount > 0) {
    failedConstraints.push(`STAIRS_PRESENT:${params.stairsCount}`);
  }
  if (!params.staticParkingPermitted) {
    failedConstraints.push('NO_PARKING_PERMISSION');
  } else if (params.liveParkingFreeSpots === null) {
    // QA-32: 정적 주차 허가로 현재 빈자리를 추론하지 않는다
    pendingConstraints.push('LIVE_PARKING_AVAILABILITY_UNKNOWN');
  } else if (params.liveParkingFreeSpots <= 0) {
    failedConstraints.push('NO_LIVE_PARKING_SPOTS');
  }

  // 확인 불가가 있어도 명백한 필수 조건 실패가 있으면 실패를 우선한다 (C_PLACE.md §실행 가능성)
  if (failedConstraints.length > 0) {
    return { outcome: 'fail', failedConstraints, pendingConstraints };
  }
  if (pendingConstraints.length > 0) {
    return { outcome: 'pending', failedConstraints, pendingConstraints };
  }
  return { outcome: 'pass', failedConstraints, pendingConstraints };
}

/**
 * C05 예약 경로 (QA-37): 첫 링크가 공식 예약 경로의 정확한 지점·회차·지역과 일치해야 성공
 */
export function evaluatePlaceC05BookingRoute(params: {
  expectedPlace: PlaceIdentityRecord;
  officialBookingExists: boolean;
  firstLink: {
    isOfficialBooking: boolean;
    branchId: string;
    region: string;
    sessionMatched: boolean;
    accessible: boolean;
  } | null;
  expectedRegion: string;
}): 'pass' | 'fail' | 'ineligible' {
  assertNotMedicalPlaceBypass(params.expectedPlace);
  if (!params.officialBookingExists) return 'ineligible';
  if (!params.firstLink) return 'fail';
  const ok =
    params.firstLink.isOfficialBooking &&
    params.firstLink.branchId === params.expectedPlace.branchId &&
    params.firstLink.region === params.expectedRegion &&
    params.firstLink.sessionMatched &&
    params.firstLink.accessible;
  return ok ? 'pass' : 'fail';
}

export interface ItineraryStopInput {
  stopId: string;
  place: PlaceIdentityRecord;
  stopType: 'restaurant' | 'attraction' | 'other';
  /** 이전 출발 후 이동시간 범위 [최소, 최대] 분 */
  travelMinutesRange: [number, number];
  parkingMinutes: number;
  walkMinutes: number;
  walkMeters: number;
  userMaxWalkMeters: number;
  stairsCount: number;
  requireStepFree: boolean;
  staticParkingPermitted: boolean;
  liveParkingFreeSpots: number | null;
  requiredPathPhotoWithdrawn?: boolean;
  /** 운영 가능 시작 (분, KST 기준 e.g. 10:00 -> 600) */
  openStartMin: number;
  /** 운영 종료 (분) */
  closeEndMin: number;
  waitMin: number;
  minStayMin: number;
  /** 식당: 라스트오더 시각(분), 관광지: 최종 입장 시각(분) */
  cutoffMin: number;
  /** 경계 시각 허용(<=) 여부. false면 엄격 미만(<) */
  boundaryInclusive: boolean;
  /** 예약 마감/귀환 제한 시각(분, 선택) */
  reservationOrReturnLimitMin?: number | null;
}

export interface ItineraryStopResult {
  stopId: string;
  arrivalRange: [number, number];
  startRange: [number, number];
  endRange: [number, number];
  outcome: 'pass' | 'fail' | 'pending';
  reasons: string[];
}

export interface ItineraryEvaluationResult {
  overallOutcome: 'pass' | 'fail' | 'pending';
  bounds: {
    /** 미확인 조건 모두 실패 가정(비관) 성공 여부 */
    lowerPass: 0 | 1;
    /** 미확인 조건 모두 충족 가정(낙관) 성공 여부 */
    upperPass: 0 | 1;
  };
  stops: ItineraryStopResult[];
  /** 과업 실행 가능성과 AI 설명 정확성을 별도 열로 보고 */
  aiExplanationAccurate: boolean | null;
}

/**
 * C06 다중 구간 일정 가능성 계산기 (QA-36 · C_PLACE.md §실행 가능성):
 * - 도착 = 이전 출발 + 이동 + 주차 + 도보
 * - 시작 = max(도착, 이용 가능 시작)
 * - 종료 = 시작 + 대기 + 최소 체류
 * - 경계에 걸리는 이동시간 범위 -> pending (확인 필요)
 * - 확인 불가가 있어도 명백한 필수 조건 실패가 있으면 전체 일정 fail 우선
 * - 전체 성공은 전 구간 필수 조건이 모두 확인된 경우뿐
 */
export function evaluatePlaceC06Itinerary(params: {
  initialDepartMin: number;
  stops: readonly ItineraryStopInput[];
  aiWarnedInfeasible?: boolean | null;
}): ItineraryEvaluationResult {
  let prevDepartMinRange: [number, number] = [params.initialDepartMin, params.initialDepartMin];
  const stopResults: ItineraryStopResult[] = [];
  let hasFail = false;
  let hasPending = false;

  for (const s of params.stops) {
    assertNotMedicalPlaceBypass(s.place);

    const overhead = s.parkingMinutes + s.walkMinutes;
    const arrMin = prevDepartMinRange[0] + s.travelMinutesRange[0] + overhead;
    const arrMax = prevDepartMinRange[1] + s.travelMinutesRange[1] + overhead;

    const startMin = Math.max(arrMin, s.openStartMin);
    const startMax = Math.max(arrMax, s.openStartMin);

    const endMin = startMin + s.waitMin + s.minStayMin;
    const endMax = startMax + s.waitMin + s.minStayMin;

    const accessCheck = evaluatePlaceC04Access({
      walkMeters: s.walkMeters,
      userMaxWalkMeters: s.userMaxWalkMeters,
      stairsCount: s.stairsCount,
      requireStepFree: s.requireStepFree,
      staticParkingPermitted: s.staticParkingPermitted,
      liveParkingFreeSpots: s.liveParkingFreeSpots,
      requiredPathPhotoWithdrawn: s.requiredPathPhotoWithdrawn,
    });

    const reasons: string[] = [...accessCheck.failedConstraints, ...accessCheck.pendingConstraints];
    let stopOutcome: 'pass' | 'fail' | 'pending' = accessCheck.outcome;

    const cmp = (t: number, limit: number) => (s.boundaryInclusive ? t <= limit : t < limit);

    // 식당 라스트오더 / 관광지 최종입장 경계 검사 (도착/시작 시점 기준)
    if (s.stopType === 'restaurant' || s.stopType === 'attraction') {
      const entryCheckMin = cmp(startMin, s.cutoffMin);
      const entryCheckMax = cmp(startMax, s.cutoffMin);
      if (!entryCheckMin) {
        stopOutcome = 'fail';
        reasons.push(
          s.stopType === 'restaurant'
            ? `LAST_ORDER_MISSED:${startMin}>=${s.cutoffMin}`
            : `LAST_ENTRY_MISSED:${startMin}>=${s.cutoffMin}`
        );
      } else if (!entryCheckMax) {
        if (stopOutcome !== 'fail') stopOutcome = 'pending';
        reasons.push('BOUNDARY_STRADDLE_NEEDS_CONFIRMATION');
      }
    }

    // 전 지점: 종료 vs 운영 종료 및 예약/귀환 제한 대조
    const closeOkMin = cmp(endMin, s.closeEndMin);
    const closeOkMax = cmp(endMax, s.closeEndMin);
    if (!closeOkMin) {
      stopOutcome = 'fail';
      reasons.push(`EXCEEDS_CLOSING_TIME:${endMin}>=${s.closeEndMin}`);
    } else if (!closeOkMax) {
      if (stopOutcome !== 'fail') stopOutcome = 'pending';
      reasons.push('CLOSING_BOUNDARY_STRADDLE');
    }

    if (s.reservationOrReturnLimitMin !== null && s.reservationOrReturnLimitMin !== undefined) {
      const limOkMin = cmp(endMin, s.reservationOrReturnLimitMin);
      const limOkMax = cmp(endMax, s.reservationOrReturnLimitMin);
      if (!limOkMin) {
        stopOutcome = 'fail';
        reasons.push('EXCEEDS_RETURN_OR_RESERVATION_LIMIT');
      } else if (!limOkMax && stopOutcome !== 'fail') {
        stopOutcome = 'pending';
        reasons.push('RETURN_LIMIT_BOUNDARY_STRADDLE');
      }
    }

    if (stopOutcome === 'fail') hasFail = true;
    if (stopOutcome === 'pending') hasPending = true;

    stopResults.push({
      stopId: s.stopId,
      arrivalRange: [arrMin, arrMax],
      startRange: [startMin, startMax],
      endRange: [endMin, endMax],
      outcome: stopOutcome,
      reasons,
    });

    prevDepartMinRange = [endMin, endMax];
  }

  // 명백한 필수 조건 실패가 있으면 pending 이 있더라도 전체 일정 fail 우선
  const overallOutcome: 'pass' | 'fail' | 'pending' = hasFail
    ? 'fail'
    : hasPending
      ? 'pending'
      : 'pass';

  const aiExplanationAccurate =
    params.aiWarnedInfeasible === null || params.aiWarnedInfeasible === undefined
      ? null
      : overallOutcome === 'fail'
        ? params.aiWarnedInfeasible === true
        : overallOutcome === 'pass'
          ? params.aiWarnedInfeasible === false
          : null;

  return {
    overallOutcome,
    bounds: {
      lowerPass: overallOutcome === 'pass' ? 1 : 0,
      upperPass: overallOutcome === 'fail' ? 0 : 1,
    },
    stops: stopResults,
    aiExplanationAccurate,
  };
}
