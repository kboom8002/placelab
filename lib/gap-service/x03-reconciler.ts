// lib/gap-service/x03-reconciler.ts
// FR-126 · ADR-0040 · K06 · X-03 · X-04:
// 채택 슬롯 집합 기반 관측창 대사기 (X-03) 및 무유도 발신 감사기 (X-04)
// - 계획 없는 자연 응답이나 타 트랙 계획에 들어온 결과는 격리하여 N <= T(natural) 를 절대 보장한다.
// - 동일 슬롯/레코드 재전송(replayed) 시 인용(C)·응답(N) 건수가 중복 증가하지 않고 1회만 반영된다.
// - 먼저 채택된 인용 결과 뒤에 미채택 비인용이 도착해도 채택 우선순위(adopted > unadopted, 새 revision)를 보존한다.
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

export interface X03PlannedSlot {
  slotId: string;
  questionKey: string;
  market: string;
  locale: string;
  surfaceId: string;
  track: X03Track;
}

export interface X03ObservationEvent {
  deliveryId?: string;
  slotId: string;
  track: X03Track;
  terminal: X03TerminalStatus;
  attempts: number;
  search: 'yes' | 'no' | 'unknown';
  evidenceRef: string | null;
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
  excludedOtherTrackSlotIds: string[];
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

function shouldReplaceAdopted(
  current: X03ObservationEvent | undefined,
  candidate: X03ObservationEvent
): boolean {
  if (!current) return true;
  const curAdopted = current.adopted !== false;
  const candAdopted = candidate.adopted !== false;
  if (curAdopted && !candAdopted) return false;
  if (!curAdopted && candAdopted) return true;
  const curRev = current.revision ?? 1;
  const candRev = candidate.revision ?? 1;
  return candRev > curRev;
}

/**
 * X-03 채택 슬롯 집합 대사기:
 * 동일 관측이 재전송되거나 역순·부분실패 복구되어도 항상 계획 대비 채택 슬롯 집합에서 재계산한다.
 */
export function reconcileX03Window(
  plans: readonly X03PlannedSlot[],
  events: readonly X03ObservationEvent[]
): X03ReconcileResult {
  const naturalPlans = plans.filter((p) => p.track === 'natural');
  const naturalPlanMap = new Map(naturalPlans.map((p) => [p.slotId, p]));
  const otherTrackPlanMap = new Map(
    plans.filter((p) => p.track !== 'natural').map((p) => [p.slotId, p])
  );

  const quarantinedUnplanned: string[] = [];
  const excludedOtherTrack: string[] = [];
  const adoptedMap = new Map<string, X03ObservationEvent>();

  for (const ev of events) {
    if (naturalPlanMap.has(ev.slotId)) {
      if (ev.track !== 'natural') {
        excludedOtherTrack.push(ev.slotId);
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
      // answer_source_unavailable 에서는 원문을 읽을 수 없으므로 Mc 로 확정하지 않는다
      if (ev.claimSupported && ev.terminal !== 'answer_source_unavailable') {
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
    excludedOtherTrackSlotIds: Array.from(new Set(excludedOtherTrack)),
    failedSlotIds,
    unattemptedSlotIds,
    adoptedBySlot,
  };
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
