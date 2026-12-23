// lib/gap-service/x03-reconciler.ts
// FR-126 · FR-134 · ADR-0040 · ADR-0042 · K06 · X-03 · X-04 · P05:
// 채택 슬롯 집합 기반 관측창 대사기 (X-03) 및 무유도 발신 감사기 (X-04)
// - 중복 계획(slotId 중복 또는 동일 논리 조합 중복)을 전량 격리하여 T/N 부풀리기를 차단한다.
// - adopted === false 또는 evidenceRef 누락 응답은 절대 유효(N)로 채택하지 않는다.
// - 동일 deliveryId 로 payloadHash 가 달라진 변조 재전송은 충돌 격리한다.
// - 첫 유효(attemptNo 최소) 응답 1건만 최종 채택하며 역순 도착 시에도 최초 유효 응답 우선순위를 보존한다.
// - 표시 인용(targetCited) 없이 주장 지지(Mc)가 증가하지 않도록 Mc <= C 를 강제한다.
// - answer_source_unavailable 은 오인용(Mc=0)으로 단정하지 않고 미확인(U)으로 분리한다.
// - adOnly=true 슬롯은 광고(A)만 증가시키고 자연 언급(M=0)·자연 인용(C=0)에서 제외한다.

export type X03Track = 'natural' | 'injected' | 'search_off' | 'multiturn';

export type X03TerminalStatus =
  | 'answer'
  | 'answer_source_unavailable'
  | 'no_ai'
  | 'normal_decline'
  | 'empty_output'
  | 'unrecognized_format'
  | 'transport_failed';

export class X03PolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'X03PolicyError';
  }
}

export class DuplicatePlanSlotError extends X03PolicyError {
  readonly duplicateSlotIds: string[];

  constructor(duplicateSlotIds: string[]) {
    super(
      'DUPLICATE_PLAN_SLOT',
      `중복된 계획 슬롯이 감지되어 차단되었습니다: ${duplicateSlotIds.join(', ')}`
    );
    this.duplicateSlotIds = duplicateSlotIds;
    this.name = 'DuplicatePlanSlotError';
  }
}

export class PayloadHashConflictError extends X03PolicyError {
  readonly deliveryId: string;

  constructor(deliveryId: string) {
    super(
      'PAYLOAD_HASH_CONFLICT',
      `동일 배송 ID(${deliveryId})에 서로 다른 payloadHash가 수신되었습니다`
    );
    this.deliveryId = deliveryId;
    this.name = 'PayloadHashConflictError';
  }
}

export class DoubleAdoptionError extends X03PolicyError {
  readonly slotId: string;

  constructor(slotId: string) {
    super(
      'DOUBLE_ADOPTION_CONFLICT',
      `슬롯(${slotId})에 중복 채택 충돌이 발생했습니다`
    );
    this.slotId = slotId;
    this.name = 'DoubleAdoptionError';
  }
}

export class EvidenceIntegrityError extends X03PolicyError {
  readonly slotId: string;

  constructor(slotId: string, reason: string) {
    super(
      'EVIDENCE_INTEGRITY_ERROR',
      `슬롯(${slotId}) 증거 무결성 검증 실패: ${reason}`
    );
    this.slotId = slotId;
    this.name = 'EvidenceIntegrityError';
  }
}

export class UnsupportedCitationClaimError extends X03PolicyError {
  readonly slotId: string;

  constructor(slotId: string) {
    super(
      'CLAIM_SUPPORTED_WITHOUT_DISPLAYED_CITATION',
      `슬롯(${slotId})에 표시 인용(targetCited=false) 없이 claimSupported=true 가 보고되었습니다 (Mc <= C 위반)`
    );
    this.slotId = slotId;
    this.name = 'UnsupportedCitationClaimError';
  }
}

export interface X03PlannedSlot {
  slotId: string;
  questionKey: string;
  market: string;
  locale: string;
  surfaceId: string;
  track: X03Track;
  model?: string;
  window?: string;
  variant?: string;
  repeat?: number;
}

export interface X03ObservationEvent {
  deliveryId?: string;
  payloadHash?: string;
  attemptNo?: number;
  slotId: string;
  track: X03Track;
  terminal: X03TerminalStatus;
  attempts: number;
  search: 'yes' | 'no' | 'unknown';
  evidenceRef: string | null;
  evidenceHash?: string | null;
  sentHash?: string | null;
  adopted?: boolean;
  revision?: number;
  naturalMention?: boolean; // M
  targetCited?: boolean; // C
  claimSupported?: boolean; // Mc
  qualified?: boolean; // Q
  harm?: boolean; // H
  unverifiable?: boolean; // U
  adPresent?: boolean; // A
  adOnly?: boolean;
}

export interface X03IntegrityViolation {
  slotId: string;
  code: string;
  detail: string;
}

export interface X03ReconcileResult {
  T: number;
  attempts: number;
  N: number;
  searchConfirmed: number;
  searchNo: number;
  searchUnknown: number;
  M: number;
  C: number;
  Mc: number;
  Q: number;
  H: number;
  U: number;
  A: number;
  quarantinedUnplannedSlotIds: string[];
  quarantinedDuplicatePlanSlotIds: string[];
  excludedOtherTrackSlotIds: string[];
  unadoptedEventSlotIds: string[];
  missingEvidenceSlotIds: string[];
  conflictDeliveryIds: string[];
  integrityViolations: X03IntegrityViolation[];
  failedSlotIds: string[];
  unattemptedSlotIds: string[];
  adoptedBySlot: Readonly<Record<string, X03ObservationEvent>>;
}

function isValidNaturalAnswer(terminal: X03TerminalStatus): boolean {
  return (
    terminal === 'answer' ||
    terminal === 'answer_source_unavailable' ||
    terminal === 'no_ai' ||
    terminal === 'normal_decline'
  );
}

function hasValidEvidenceRef(ev: X03ObservationEvent): boolean {
  return typeof ev.evidenceRef === 'string' && ev.evidenceRef.trim().length > 0;
}

function shouldReplaceAdopted(
  current: X03ObservationEvent | undefined,
  candidate: X03ObservationEvent
): boolean {
  if (candidate.adopted === false) return false;
  if (isValidNaturalAnswer(candidate.terminal) && !hasValidEvidenceRef(candidate)) {
    return false;
  }
  if (!current) return true;

  const curRev = current.revision ?? 1;
  const candRev = candidate.revision ?? 1;
  if (candRev !== curRev) {
    return candRev > curRev;
  }

  // 동일 판본에서는 첫 유효 응답(attemptNo가 더 작은 시도) 우선 (P05 · DAV-1 §3)
  const curValid = isValidNaturalAnswer(current.terminal);
  const candValid = isValidNaturalAnswer(candidate.terminal);
  if (!curValid && candValid) return true;
  if (curValid && !candValid) return false;

  if (
    typeof current.attemptNo === 'number' &&
    typeof candidate.attemptNo === 'number'
  ) {
    return candidate.attemptNo < current.attemptNo;
  }
  return false;
}

function buildLogicalTupleKey(p: X03PlannedSlot): string | null {
  if (
    p.repeat === undefined &&
    p.variant === undefined &&
    p.window === undefined &&
    p.model === undefined
  ) {
    return null;
  }
  return [
    p.questionKey,
    p.market,
    p.locale,
    p.surfaceId,
    p.track,
    p.model ?? '',
    p.window ?? '',
    p.variant ?? '',
    String(p.repeat ?? ''),
  ].join('::');
}

/**
 * X-03 채택 슬롯 집합 대사기:
 * 동일 관측이 재전송되거나 역순·부분실패 복구되어도 항상 계획 대비 채택 슬롯 집합에서 재계산한다.
 */
export function reconcileX03Window(
  plans: readonly X03PlannedSlot[],
  events: readonly X03ObservationEvent[]
): X03ReconcileResult {
  const rawNaturalPlans = plans.filter((p) => p.track === 'natural');

  // 1. 계획 슬롯 중복 검사 (slotId 중복 및 동일 논리 조합 중복을 모두 격리)
  const slotIdCounts = new Map<string, number>();
  const logicalTupleCounts = new Map<string, number>();
  for (const p of rawNaturalPlans) {
    slotIdCounts.set(p.slotId, (slotIdCounts.get(p.slotId) ?? 0) + 1);
    const lKey = buildLogicalTupleKey(p);
    if (lKey) {
      logicalTupleCounts.set(lKey, (logicalTupleCounts.get(lKey) ?? 0) + 1);
    }
  }

  const duplicatedSlotIds = new Set<string>();
  const naturalPlans: X03PlannedSlot[] = [];
  for (const p of rawNaturalPlans) {
    const lKey = buildLogicalTupleKey(p);
    const isDupId = (slotIdCounts.get(p.slotId) ?? 0) > 1;
    const isDupTuple = lKey ? (logicalTupleCounts.get(lKey) ?? 0) > 1 : false;
    if (isDupId || isDupTuple) {
      duplicatedSlotIds.add(p.slotId);
    } else {
      naturalPlans.push(p);
    }
  }

  const naturalPlanMap = new Map(naturalPlans.map((p) => [p.slotId, p]));
  const otherTrackPlanMap = new Map(
    plans.filter((p) => p.track !== 'natural').map((p) => [p.slotId, p])
  );

  const quarantinedUnplanned: string[] = [];
  const excludedOtherTrack: string[] = [];
  const unadoptedEventSlotIds: string[] = [];
  const missingEvidenceSlotIds: string[] = [];
  const conflictDeliveryIds: string[] = [];
  const integrityViolations: X03IntegrityViolation[] = [];
  const adoptedMap = new Map<string, X03ObservationEvent>();

  for (const dupId of Array.from(duplicatedSlotIds)) {
    integrityViolations.push({
      slotId: dupId,
      code: 'DUPLICATE_PLAN_SLOT',
      detail: `중복 계획 슬롯(${dupId})이 격리되었습니다.`,
    });
  }

  // 배송 ID 기반 payloadHash 충돌 검증
  const seenDelivery = new Map<string, string | undefined>();
  const conflictedDeliverySet = new Set<string>();

  for (const ev of events) {
    if (ev.deliveryId) {
      if (seenDelivery.has(ev.deliveryId)) {
        const prevHash = seenDelivery.get(ev.deliveryId);
        if (prevHash !== undefined && ev.payloadHash !== undefined && prevHash !== ev.payloadHash) {
          conflictedDeliverySet.add(ev.deliveryId);
          conflictDeliveryIds.push(ev.deliveryId);
          integrityViolations.push({
            slotId: ev.slotId,
            code: 'PAYLOAD_HASH_CONFLICT',
            detail: `deliveryId(${ev.deliveryId}) payloadHash 불일치`,
          });
          continue;
        }
      } else {
        seenDelivery.set(ev.deliveryId, ev.payloadHash);
      }
    }

    if (duplicatedSlotIds.has(ev.slotId)) {
      continue;
    }

    if (naturalPlanMap.has(ev.slotId)) {
      if (ev.track !== 'natural') {
        excludedOtherTrack.push(ev.slotId);
        continue;
      }

      if (ev.adopted === false) {
        unadoptedEventSlotIds.push(ev.slotId);
        continue;
      }

      if (isValidNaturalAnswer(ev.terminal) && !hasValidEvidenceRef(ev)) {
        missingEvidenceSlotIds.push(ev.slotId);
        integrityViolations.push({
          slotId: ev.slotId,
          code: 'MISSING_EVIDENCE_REF',
          detail: `유효 상태(${ev.terminal})에 evidenceRef가 누락되어 채택을 거부했습니다.`,
        });
        continue;
      }

      const prev = adoptedMap.get(ev.slotId);
      if (shouldReplaceAdopted(prev, ev)) {
        adoptedMap.set(ev.slotId, ev);
      }
    } else if (otherTrackPlanMap.has(ev.slotId)) {
      excludedOtherTrack.push(ev.slotId);
    } else {
      quarantinedUnplanned.push(ev.slotId);
    }
  }

  let attempts = 0;
  let N = 0;
  let searchConfirmed = 0;
  let searchNo = 0;
  let searchUnknown = 0;
  let M = 0;
  let C = 0;
  let Mc = 0;
  let Q = 0;
  let H = 0;
  let U = 0;
  let A = 0;

  const failedSlotIds: string[] = [];
  const unattemptedSlotIds: string[] = [];
  const adoptedBySlot: Record<string, X03ObservationEvent> = {};

  for (const plan of naturalPlans) {
    const ev = adoptedMap.get(plan.slotId);
    if (!ev) {
      unattemptedSlotIds.push(plan.slotId);
      continue;
    }

    adoptedBySlot[plan.slotId] = ev;
    attempts += Math.max(1, ev.attempts);

    if (
      ev.terminal === 'transport_failed' ||
      ev.terminal === 'empty_output' ||
      ev.terminal === 'unrecognized_format'
    ) {
      failedSlotIds.push(plan.slotId);
      continue;
    }

    if (isValidNaturalAnswer(ev.terminal)) {
      N += 1;
      if (ev.search === 'yes') searchConfirmed += 1;
      else if (ev.search === 'no') searchNo += 1;
      else searchUnknown += 1;
    }

    const isAdOnly = Boolean(ev.adOnly);
    if (ev.adPresent || isAdOnly) {
      A += 1;
    }

    if (!isAdOnly) {
      if (ev.naturalMention) M += 1;
      if (ev.targetCited) C += 1;
      if (ev.claimSupported && !ev.targetCited) {
        integrityViolations.push({
          slotId: plan.slotId,
          code: 'CLAIM_SUPPORTED_WITHOUT_DISPLAYED_CITATION',
          detail: '표시 인용(targetCited) 없이 주장 지지(claimSupported)를 집계할 수 없습니다.',
        });
      }
      // answer_source_unavailable 또는 표시 인용 없음에서는 Mc 로 확정하지 않는다 (P05: Mc <= C)
      if (
        ev.claimSupported &&
        ev.targetCited &&
        ev.terminal !== 'answer_source_unavailable'
      ) {
        Mc += 1;
      }
    }

    // H · Q · U 상호 배타 검산 (우선순위: H > U > Q)
    if (ev.harm) {
      H += 1;
    } else if (ev.unverifiable || ev.terminal === 'answer_source_unavailable') {
      U += 1;
    } else if (ev.qualified) {
      Q += 1;
    }
  }

  return {
    T: naturalPlans.length,
    attempts,
    N,
    searchConfirmed,
    searchNo,
    searchUnknown,
    M,
    C,
    Mc,
    Q,
    H,
    U,
    A,
    quarantinedUnplannedSlotIds: Array.from(new Set(quarantinedUnplanned)),
    quarantinedDuplicatePlanSlotIds: Array.from(duplicatedSlotIds),
    excludedOtherTrackSlotIds: Array.from(new Set(excludedOtherTrack)),
    unadoptedEventSlotIds: Array.from(new Set(unadoptedEventSlotIds)),
    missingEvidenceSlotIds: Array.from(new Set(missingEvidenceSlotIds)),
    conflictDeliveryIds: Array.from(new Set(conflictDeliveryIds)),
    integrityViolations,
    failedSlotIds,
    unattemptedSlotIds,
    adoptedBySlot,
  };
}

/**
 * 엄격 정책 검증 모드: 무결성 위반·중복 계획·충돌 수신 시 타입화된 X03PolicyError 를 던진다.
 */
export function reconcileX03WindowStrict(
  plans: readonly X03PlannedSlot[],
  events: readonly X03ObservationEvent[]
): X03ReconcileResult {
  const result = reconcileX03Window(plans, events);
  if (result.quarantinedDuplicatePlanSlotIds.length > 0) {
    throw new DuplicatePlanSlotError(result.quarantinedDuplicatePlanSlotIds);
  }
  if (result.conflictDeliveryIds.length > 0) {
    throw new PayloadHashConflictError(result.conflictDeliveryIds[0]);
  }
  if (result.missingEvidenceSlotIds.length > 0) {
    throw new EvidenceIntegrityError(
      result.missingEvidenceSlotIds[0],
      'evidenceRef가 누락되었습니다'
    );
  }
  const unsupported = result.integrityViolations.find(
    (v) => v.code === 'CLAIM_SUPPORTED_WITHOUT_DISPLAYED_CITATION'
  );
  if (unsupported) {
    throw new UnsupportedCitationClaimError(unsupported.slotId);
  }
  return result;
}

/**
 * X-04 발신 전 자연 질문 본문 무유도 감사기:
 * 외부 전송 요청 JSON 문자열 내에 목표 URL·정답·루브릭·비교군 문자열이 삽입되지 않았는지 검사한다.
 */
export function auditX04NaturalPayload(
  wirePayload: unknown,
  forbiddenHints: readonly string[]
): { ok: boolean; violations: string[] } {
  const raw = JSON.stringify(wirePayload ?? '');
  const violations: string[] = [];
  for (const hint of forbiddenHints) {
    const clean = hint.trim();
    if (clean && raw.includes(clean)) {
      violations.push(clean);
    }
  }
  return {
    ok: violations.length === 0,
    violations,
  };
}
