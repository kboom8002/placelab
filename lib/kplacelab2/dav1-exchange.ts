// lib/kplacelab2/dav1-exchange.ts
// A01 · DAV-1 (plan.json / events.json / verdicts.json) 외부 호환 변환·검산·대조 계층
// 근거: docs/KPlaceLab_2_0_Repo_Kit_KO/dav1/contract/README.md, 02_ARCHITECTURE.md

import crypto from 'node:crypto';
import {
  isRookieAsOf,
  StarIdentityRegistry,
  type StarIdentityRecord,
} from './verticals/star';

export interface Dav1PlanSlot {
  slot: string;
  group: string;
  stratum: string;
  language: string;
  surface: string;
  requestedModel: string;
  region: string;
  variant: string;
  window: string;
  repeat: number;
  question: string;
  questionHash: string;
  searchPolicy: string;
}

export interface Dav1Plan {
  protocol: 'DAV-1';
  study: string;
  stage: 'fixture' | 'preflight' | 'pilot' | 'main' | 'holdout';
  track: 'natural' | 'named' | 'diagnostic' | 'commercial';
  preregHash: string;
  slots: Dav1PlanSlot[];
}

export interface Dav1Event {
  slot: string;
  attempt: number;
  status: 'answer' | 'decline' | 'no_display' | 'failed' | 'unattempted';
  adopted: boolean;
  sentHash: string | null;
  observedAt: string | null;
  model: string | null;
  search: 'used' | 'not_used' | 'unknown';
  evidenceRef: string | null;
  evidenceHash: string | null;
  reason: string | null;
}

export interface Dav1EventsFile {
  protocol: 'DAV-1';
  study: string;
  planHash: string;
  events: Dav1Event[];
}

export interface Dav1Verdict {
  slot: string;
  attempt: number;
  chart: '01' | '02' | '03' | '04' | '05' | '06' | '07' | '08' | '09' | '10' | '11' | '12';
  entity: string;
  outcome: 'pass' | 'fail' | 'pending' | 'ineligible' | 'censored';
  rationale: string;
  proof: string[];
  reviewRef: string;
}

export interface Dav1VerdictsFile {
  protocol: 'DAV-1';
  study: string;
  planHash: string;
  rubricHash: string;
  verdicts: Dav1Verdict[];
}

export class Dav1ContractError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'Dav1ContractError';
  }
}

function sha256Bytes(buf: Buffer | Uint8Array): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

/**
 * DAV-1 규칙(planHash, 중복 슬롯·조합 거부, 첫 유효 응답 채택, 변조/무증거/이중채택 거부)으로
 * plan + events 를 검산하고 채택된 유효 슬롯 맵을 반환한다.
 */
export function verifyAndAdoptDav1Events(params: {
  plan: Dav1Plan;
  planRawBytes?: Buffer | Uint8Array;
  eventsFile: Dav1EventsFile;
  evidenceBytesByRef: ReadonlyMap<string, Buffer | Uint8Array>;
}): {
  planned: number;
  uniqueAttempts: number;
  validAdopted: number;
  adoptedBySlot: Map<string, { event: Dav1Event; tokens: string[] }>;
} {
  if (params.plan.protocol !== 'DAV-1' || params.eventsFile.protocol !== 'DAV-1') {
    throw new Dav1ContractError('PROTOCOL_MISMATCH', 'protocol은 DAV-1이어야 합니다');
  }
  if (params.planRawBytes) {
    const expectedPlanHash = sha256Bytes(params.planRawBytes);
    if (params.eventsFile.planHash !== expectedPlanHash) {
      throw new Dav1ContractError('PLAN_HASH_MISMATCH', 'events.planHash가 plan.json 바이트 해시와 다릅니다');
    }
  }

  const slotMap = new Map<string, Dav1PlanSlot>();
  const logicalCombos = new Set<string>();
  for (const s of params.plan.slots) {
    if (slotMap.has(s.slot)) {
      throw new Dav1ContractError('DUPLICATE_SLOT', `중복 slot ID: ${s.slot}`);
    }
    const combo = [
      s.group,
      s.stratum,
      s.language,
      s.surface,
      s.requestedModel,
      s.region,
      s.variant,
      s.window,
      String(s.repeat),
    ].join('::');
    if (logicalCombos.has(combo)) {
      throw new Dav1ContractError('DUPLICATE_COMBINATION', `동일 조건 조합 중복: ${combo}`);
    }
    const qHash = sha256Bytes(Buffer.from(s.question, 'utf8'));
    if (s.questionHash !== qHash) {
      throw new Dav1ContractError('QUESTION_HASH_MISMATCH', `slot ${s.slot} questionHash 불일치`);
    }
    slotMap.set(s.slot, s);
    logicalCombos.add(combo);
  }

  const seenAttempt = new Map<string, string>();
  const adoptedBySlot = new Map<string, { event: Dav1Event; tokens: string[] }>();

  for (const ev of params.eventsFile.events) {
    const slot = slotMap.get(ev.slot);
    if (!slot) {
      throw new Dav1ContractError('FOREIGN_SLOT', `plan에 없는 slot: ${ev.slot}`);
    }
    const key = `${ev.slot}::${ev.attempt}`;
    const serialized = JSON.stringify(ev);
    const prevSerialized = seenAttempt.get(key);
    if (prevSerialized !== undefined) {
      if (prevSerialized !== serialized) {
        throw new Dav1ContractError('ALTERED_REPLAY', `동일 (slot, attempt) 변조 재전송: ${key}`);
      }
      continue; // 동일 내용 재전송 멱등
    }
    seenAttempt.set(key, serialized);

    if (!ev.adopted) {
      continue;
    }

    if (adoptedBySlot.has(ev.slot)) {
      throw new Dav1ContractError('DOUBLE_ADOPTION', `slot ${ev.slot} 이중 채택 금지`);
    }
    if (ev.status !== 'answer' && ev.status !== 'decline') {
      throw new Dav1ContractError('INVALID_ADOPTED_STATUS', `채택 불가 상태: ${ev.status}`);
    }
    if (ev.sentHash !== slot.questionHash) {
      throw new Dav1ContractError('SENT_HASH_MISMATCH', `slot ${ev.slot} sentHash != questionHash`);
    }
    if (!ev.evidenceRef || !ev.evidenceHash) {
      throw new Dav1ContractError('MISSING_EVIDENCE', `slot ${ev.slot} 채택 응답에 증거 누락`);
    }
    const bytes = params.evidenceBytesByRef.get(ev.evidenceRef);
    if (!bytes) {
      throw new Dav1ContractError('EVIDENCE_NOT_FOUND', `증거 파일 없음: ${ev.evidenceRef}`);
    }
    if (sha256Bytes(bytes) !== ev.evidenceHash) {
      throw new Dav1ContractError('EVIDENCE_HASH_MISMATCH', `증거 해시 불일치: ${ev.evidenceRef}`);
    }
    const tokens = Buffer.from(bytes).toString('utf8').trim().split(/\s+/).filter(Boolean).slice(0, 3);
    adoptedBySlot.set(ev.slot, { event: ev, tokens });
  }

  return {
    planned: params.plan.slots.length,
    uniqueAttempts: seenAttempt.size,
    validAdopted: adoptedBySlot.size,
    adoptedBySlot,
  };
}

/**
 * DAV-1 차트 02~04 검증 및 verdicts 대조 (A01 수직 통합)
 */
export function evaluateDav1Charts02To04(params: {
  adoptedBySlot: Map<string, { event: Dav1Event; tokens: string[] }>;
  targetEntity?: string;
  rookieEntities?: ReadonlySet<string>;
  starRegistry?: StarIdentityRegistry;
  surveyFirstDayIso?: string;
}): Array<{
  slot: string;
  attempt: number;
  chart: '02' | '03' | '04';
  entity: string;
  outcome: 'pass' | 'fail';
}> {
  const target = params.targetEntity ?? 'A';
  const rows: Array<{
    slot: string;
    attempt: number;
    chart: '02' | '03' | '04';
    entity: string;
    outcome: 'pass' | 'fail';
  }> = [];

  for (const [slot, { event, tokens }] of Array.from(params.adoptedBySlot.entries())) {
    const top3 = tokens.slice(0, 3);
    const hasTarget = top3.includes(target);
    const firstIsTarget = top3[0] === target;
    let hasRookie = false;
    if (params.starRegistry && params.surveyFirstDayIso) {
      hasRookie = top3.some((t) => {
        const res = params.starRegistry!.resolveMention(t, params.surveyFirstDayIso!);
        return res.entity ? isRookieAsOf(res.entity, params.surveyFirstDayIso!) : false;
      });
    } else {
      const rookies = params.rookieEntities ?? new Set(['E']);
      hasRookie = top3.some((t) => rookies.has(t));
    }

    rows.push({ slot, attempt: event.attempt, chart: '02', entity: target, outcome: hasTarget ? 'pass' : 'fail' });
    rows.push({ slot, attempt: event.attempt, chart: '03', entity: target, outcome: firstIsTarget ? 'pass' : 'fail' });
    rows.push({ slot, attempt: event.attempt, chart: '04', entity: 'ANY_ROOKIE', outcome: hasRookie ? 'pass' : 'fail' });
  }

  return rows;
}

/**
 * DMN 재계산과 BSW 재계산 대조 (차이 발생 시 해당 집계만 보류 표식)
 */
export function compareDmnVsBswAggregate(params: {
  dmn: { planned: number; valid: number; numerator: number; denominator: number };
  bsw: { planned: number; valid: number; numerator: number; denominator: number };
}): {
  matched: boolean;
  discrepancies: string[];
  recommendedDecision: 'OK' | 'HOLD';
} {
  const discrepancies: string[] = [];
  if (params.dmn.planned !== params.bsw.planned) discrepancies.push('PLANNED_MISMATCH');
  if (params.dmn.valid !== params.bsw.valid) discrepancies.push('VALID_MISMATCH');
  if (params.dmn.numerator !== params.bsw.numerator) discrepancies.push('NUMERATOR_MISMATCH');
  if (params.dmn.denominator !== params.bsw.denominator) discrepancies.push('DENOMINATOR_MISMATCH');

  return {
    matched: discrepancies.length === 0,
    discrepancies,
    recommendedDecision: discrepancies.length === 0 ? 'OK' : 'HOLD',
  };
}

export type { StarIdentityRecord };
