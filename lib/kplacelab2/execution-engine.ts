// lib/kplacelab2/execution-engine.ts
// P03 · FR-132 · ADR-0042:
// 실행 상태 머신, 모델·시간창 lease, 원자적 비용 예약(단가 버전·불명 중단·정산 보류),
// 429/5xx 재시도(정상 거절 재시도 금지), 중단 복구·취소·미시도 사유 추적

import crypto from 'node:crypto';
import type { DataOrigin } from './origin-guard';
import type { FrozenStudyVersion, StudyState } from './study-freeze';

export class ExecutionPolicyError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 409) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'ExecutionPolicyError';
  }
}

export class UnknownPricingError extends ExecutionPolicyError {
  constructor(model: string, pricingVersion: string) {
    super(
      'UNKNOWN_MODEL_PRICING',
      `모델(${model})의 단가 판본(${pricingVersion})이 등록되어 있지 않아 실행을 중단합니다 (P03)`,
      422
    );
    this.name = 'UnknownPricingError';
  }
}

export class BudgetExhaustedError extends ExecutionPolicyError {
  constructor(remainingUsd: number, neededUsd: number) {
    super(
      'BUDGET_EXHAUSTED',
      `예산 상한 초과로 예약 실패 (잔여: $${remainingUsd.toFixed(6)}, 필요: $${neededUsd.toFixed(6)})`,
      409
    );
    this.name = 'BudgetExhaustedError';
  }
}

export interface ModelPricingEntry {
  pricingVersion: string;
  model: string;
  inputPer1kUsd: number;
  maxOutputPer1kUsd: number;
  searchToolPerCallUsd: number;
  estimatedMaxTokens: number;
  maxRetriesAllowed: number;
}

export const PRICING_REGISTRY_V2: Readonly<Record<string, ModelPricingEntry>> = {
  'KPL2-PRICE-2026-12::gpt-4o': {
    pricingVersion: 'KPL2-PRICE-2026-12',
    model: 'gpt-4o',
    inputPer1kUsd: 0.0025,
    maxOutputPer1kUsd: 0.01,
    searchToolPerCallUsd: 0.025,
    estimatedMaxTokens: 1000,
    maxRetriesAllowed: 2,
  },
  'KPL2-PRICE-2026-12::gemini-2.5-flash': {
    pricingVersion: 'KPL2-PRICE-2026-12',
    model: 'gemini-2.5-flash',
    inputPer1kUsd: 0.00015,
    maxOutputPer1kUsd: 0.0006,
    searchToolPerCallUsd: 0.035,
    estimatedMaxTokens: 1000,
    maxRetriesAllowed: 2,
  },
  'KPL2-PRICE-2026-12::mock-replay': {
    pricingVersion: 'KPL2-PRICE-2026-12',
    model: 'mock-replay',
    inputPer1kUsd: 0.001,
    maxOutputPer1kUsd: 0.004,
    searchToolPerCallUsd: 0.005,
    estimatedMaxTokens: 500,
    maxRetriesAllowed: 2,
  },
};

export function lookupModelPricing(
  pricingVersion: string,
  model: string,
  customRegistry?: Readonly<Record<string, ModelPricingEntry>>
): ModelPricingEntry {
  const key = `${pricingVersion}::${model}`;
  const entry = customRegistry?.[key] ?? PRICING_REGISTRY_V2[key];
  if (!entry) {
    throw new UnknownPricingError(model, pricingVersion);
  }
  return entry;
}

export function estimateSingleAttemptCeilingUsd(entry: ModelPricingEntry): number {
  const inputCost = entry.inputPer1kUsd * 0.5;
  const outputCost = (entry.estimatedMaxTokens / 1000) * entry.maxOutputPer1kUsd;
  return Number((inputCost + outputCost + entry.searchToolPerCallUsd).toFixed(6));
}

export interface BudgetReservation {
  reservationId: string;
  slotId: string;
  attemptNo: number;
  reservedUsd: number;
  status: 'reserved' | 'settled' | 'released' | 'uncertain_held';
  settledUsd: number;
}

/**
 * 원자적 비용 원장:
 * - 잔액 = 한도 - 확정비(settled) - 예약비(reserved)
 * - 동시 예약 요청에서도 단조 잠금으로 한도를 초과하지 않는다 (QA-06).
 * - 시간 초과 등 과금 미상(uncertain) 시 정산 확인 전까지 예약을 유지한다.
 */
export class AtomicBudgetLedger {
  readonly limitUsd: number;
  private settledUsd = 0;
  private reservedUsd = 0;
  private readonly reservations = new Map<string, BudgetReservation>();
  private lockQueue: Promise<void> = Promise.resolve();

  constructor(limitUsd: number, initialSettledUsd = 0) {
    this.limitUsd = limitUsd;
    this.settledUsd = initialSettledUsd;
  }

  getBalanceSnapshot() {
    const remainingUsd = Number(
      Math.max(0, this.limitUsd - this.settledUsd - this.reservedUsd).toFixed(6)
    );
    return {
      limitUsd: this.limitUsd,
      settledUsd: Number(this.settledUsd.toFixed(6)),
      reservedUsd: Number(this.reservedUsd.toFixed(6)),
      remainingUsd,
    };
  }

  async reserveAttempt(
    slotId: string,
    attemptNo: number,
    amountUsd: number
  ): Promise<BudgetReservation> {
    let releaseLock!: () => void;
    const prevLock = this.lockQueue;
    this.lockQueue = new Promise<void>((res) => {
      releaseLock = res;
    });
    await prevLock;

    try {
      const remaining = Number(
        (this.limitUsd - this.settledUsd - this.reservedUsd).toFixed(6)
      );
      if (amountUsd > remaining + 1e-9) {
        throw new BudgetExhaustedError(remaining, amountUsd);
      }
      const reservationId = `res_${slotId}_a${attemptNo}_${crypto.randomBytes(3).toString('hex')}`;
      const record: BudgetReservation = {
        reservationId,
        slotId,
        attemptNo,
        reservedUsd: amountUsd,
        status: 'reserved',
        settledUsd: 0,
      };
      this.reservedUsd = Number((this.reservedUsd + amountUsd).toFixed(6));
      this.reservations.set(reservationId, record);
      return { ...record };
    } finally {
      releaseLock();
    }
  }

  settleReservation(reservationId: string, actualUsd: number): BudgetReservation {
    const rec = this.reservations.get(reservationId);
    if (!rec) {
      throw new ExecutionPolicyError(
        'RESERVATION_NOT_FOUND',
        `비용 예약(${reservationId})을 찾을 수 없습니다`
      );
    }
    if (rec.status === 'settled') return { ...rec };
    if (rec.status === 'released') {
      throw new ExecutionPolicyError(
        'RESERVATION_ALREADY_RELEASED',
        `이미 해제된 예약(${reservationId})은 정산할 수 없습니다`
      );
    }
    this.reservedUsd = Number(Math.max(0, this.reservedUsd - rec.reservedUsd).toFixed(6));
    this.settledUsd = Number((this.settledUsd + actualUsd).toFixed(6));
    rec.status = 'settled';
    rec.settledUsd = actualUsd;
    return { ...rec };
  }

  releaseReservation(reservationId: string): BudgetReservation {
    const rec = this.reservations.get(reservationId);
    if (!rec) {
      throw new ExecutionPolicyError(
        'RESERVATION_NOT_FOUND',
        `비용 예약(${reservationId})을 찾을 수 없습니다`
      );
    }
    if (rec.status === 'released' || rec.status === 'settled') return { ...rec };
    this.reservedUsd = Number(Math.max(0, this.reservedUsd - rec.reservedUsd).toFixed(6));
    rec.status = 'released';
    return { ...rec };
  }

  holdUncertainBilling(reservationId: string): BudgetReservation {
    const rec = this.reservations.get(reservationId);
    if (!rec) {
      throw new ExecutionPolicyError(
        'RESERVATION_NOT_FOUND',
        `비용 예약(${reservationId})을 찾을 수 없습니다`
      );
    }
    rec.status = 'uncertain_held';
    return { ...rec };
  }

  listReservations(): BudgetReservation[] {
    return Array.from(this.reservations.values()).map((r) => ({ ...r }));
  }
}

export type SlotRunStatus =
  | 'unattempted'
  | 'running'
  | 'answer'
  | 'decline'
  | 'no_display'
  | 'failed'
  | 'cancelled';

export interface RunAttemptRecord {
  slotId: string;
  attemptNo: number;
  deliveryId: string;
  payloadHash: string;
  sentHash: string;
  requestedModel: string;
  returnedModel: string | null;
  searchUsed: 'used' | 'not_used' | 'unknown';
  terminalStatus: 'answer' | 'decline' | 'no_display' | 'failed';
  httpStatus: number | null;
  errorCode: string | null;
  adopted: boolean;
  evidenceRef: string | null;
  evidenceHash: string | null;
  costUsd: number;
  costUncertain: boolean;
  attemptedAt: string;
}

export interface RunSlotRecord {
  slotId: string;
  probeId: string;
  language: string;
  market: string;
  surface: string;
  requestedModel: string;
  window: string;
  repeat: number;
  question: string;
  questionHash: string;
  status: SlotRunStatus;
  adoptedAttemptNo: number | null;
  unattemptedReason: string | null;
  leaseOwner: string | null;
  leaseExpiresAt: string | null;
}

export interface StudyRunRecord {
  runId: string;
  workspaceId: string;
  studyId: string;
  revision: number;
  planSHA: string;
  idempotencyKey: string;
  origin: DataOrigin;
  state: 'QUEUED' | 'RUNNING' | 'COLLECTED' | 'PARTIAL' | 'CANCELLED' | 'FAILED';
  studyState: StudyState;
  createdAt: string;
  updatedAt: string;
  slots: RunSlotRecord[];
  attempts: RunAttemptRecord[];
  budget: {
    limitUsd: number;
    settledUsd: number;
    reservedUsd: number;
    remainingUsd: number;
  };
}

export interface WorkerProviderTransportResult {
  httpStatus: number;
  terminal: 'answer' | 'decline' | 'no_display' | 'failed';
  returnedModel: string | null;
  searchUsed: 'used' | 'not_used' | 'unknown';
  evidenceRef: string | null;
  evidenceBytes?: Uint8Array | string | null;
  costUsd: number;
  costUncertain?: boolean;
  errorCode?: string | null;
}

export type WorkerProviderExecutor = (params: {
  slot: RunSlotRecord;
  attemptNo: number;
  disableInternalRetry: true;
}) => Promise<WorkerProviderTransportResult>;

export function isRetryableHttpFailure(httpStatus: number, terminal: string): boolean {
  if (terminal !== 'failed') return false;
  return httpStatus === 429 || (httpStatus >= 500 && httpStatus < 600);
}

/**
 * P03 202 접수 (대기와 완료를 엄격히 분리: 접수 시 모든 슬롯은 unattempted, studyState=QUEUED)
 */
export function enqueueFrozenStudyRun(params: {
  frozen: FrozenStudyVersion;
  idempotencyKey: string;
  existingRuns?: readonly StudyRunRecord[];
  killSwitchEnabled?: boolean;
}): { run: StudyRunRecord; httpStatus: 200 | 202 } {
  if (params.killSwitchEnabled === false) {
    throw new ExecutionPolicyError(
      'KILL_SWITCH_ACTIVE',
      '운영 중단 플래그가 비활성화(OFF)되어 신규 실행 접수가 중단되었습니다 (P10 · QA-46)',
      403
    );
  }
  const existing = params.existingRuns?.find(
    (r) =>
      r.workspaceId === params.frozen.workspaceId &&
      r.studyId === params.frozen.studyId &&
      r.revision === params.frozen.revision &&
      r.idempotencyKey === params.idempotencyKey
  );
  if (existing) {
    return { run: existing, httpStatus: 200 };
  }

  const now = new Date().toISOString();
  const runId = `run_${params.frozen.studyId}_r${params.frozen.revision}_${crypto
    .randomBytes(4)
    .toString('hex')}`;

  const slots: RunSlotRecord[] = params.frozen.input.slots.map((s) => ({
    slotId: s.slotId,
    probeId: s.family,
    language: s.language,
    market: s.market,
    surface: s.surface,
    requestedModel: s.requestedModel,
    window: s.window,
    repeat: s.repeat,
    question: s.question,
    questionHash: s.questionHash,
    status: 'unattempted',
    adoptedAttemptNo: null,
    unattemptedReason: 'queued_waiting_worker',
    leaseOwner: null,
    leaseExpiresAt: null,
  }));

  const run: StudyRunRecord = {
    runId,
    workspaceId: params.frozen.workspaceId,
    studyId: params.frozen.studyId,
    revision: params.frozen.revision,
    planSHA: params.frozen.planSHA,
    idempotencyKey: params.idempotencyKey,
    origin: params.frozen.input.origin,
    state: 'QUEUED',
    studyState: 'QUEUED',
    createdAt: now,
    updatedAt: now,
    slots,
    attempts: [],
    budget: {
      limitUsd: params.frozen.input.budgetLimitUsd,
      settledUsd: 0,
      reservedUsd: 0,
      remainingUsd: params.frozen.input.budgetLimitUsd,
    },
  };

  return { run, httpStatus: 202 };
}

/**
 * P03 워커 실행기:
 * - 모델·시간창 lease 획득 및 해제
 * - 이미 채택된 슬롯은 재개 시 재호출·이중 채택·중복 청구하지 않음 (QA-05)
 * - 정상 거절(decline)·no_display 는 유효 종결로 채택하고 추가 재시도를 하지 않음 (QA-07)
 * - 429 / 5xx 일시 오류만 예산 한도 내에서 최대 2회(총 3회 시도) 재시도 (QA-08)
 * - 시간 초과 등 과금 미상(costUncertain=true) 시 예약 보류 유지 및 이후 시도 차단
 */
export async function executeStudyRunWorker(params: {
  run: StudyRunRecord;
  pricingVersion: string;
  executor: WorkerProviderExecutor;
  leaseOwner?: string;
  leaseTtlMs?: number;
  killSwitchCheck?: () => boolean;
  customPricing?: Readonly<Record<string, ModelPricingEntry>>;
  retryDelayMs?: number;
  onlyFailedOrUnattempted?: boolean;
}): Promise<StudyRunRecord> {
  const run = structuredClone(params.run);
  const ledger = new AtomicBudgetLedger(run.budget.limitUsd, run.budget.settledUsd);
  const leaseOwner = params.leaseOwner ?? `worker-${process.pid}`;
  const leaseTtlMs = params.leaseTtlMs ?? 60_000;
  const retryDelayMs = params.retryDelayMs ?? 0;

  run.state = 'RUNNING';
  run.studyState = 'RUNNING';
  run.updatedAt = new Date().toISOString();

  for (const slot of run.slots) {
    if (params.killSwitchCheck && !params.killSwitchCheck()) {
      if (slot.status === 'unattempted') {
        slot.unattemptedReason = 'kill_switch_halted';
      }
      continue;
    }

    // 이미 유효 채택이 끝난 슬롯은 재개 시 절대 중복 호출하지 않음 (QA-05)
    if (slot.adoptedAttemptNo !== null) {
      continue;
    }
    if (
      params.onlyFailedOrUnattempted &&
      slot.status !== 'failed' &&
      slot.status !== 'unattempted'
    ) {
      continue;
    }

    const pricing = lookupModelPricing(
      params.pricingVersion,
      slot.requestedModel,
      params.customPricing
    );
    const attemptCeiling = estimateSingleAttemptCeilingUsd(pricing);

    const prevAttempts = run.attempts.filter((a) => a.slotId === slot.slotId);
    if (prevAttempts.some((a) => a.costUncertain)) {
      slot.status = 'failed';
      slot.unattemptedReason = 'previous_attempt_uncertain_billing';
      continue;
    }

    slot.leaseOwner = leaseOwner;
    slot.leaseExpiresAt = new Date(Date.now() + leaseTtlMs).toISOString();
    slot.status = 'running';

    let nextAttemptNo = prevAttempts.reduce((m, a) => Math.max(m, a.attemptNo), 0) + 1;
    const maxTotalAttempts = 1 + pricing.maxRetriesAllowed;

    while (nextAttemptNo <= maxTotalAttempts) {
      if (params.killSwitchCheck && !params.killSwitchCheck()) {
        slot.status = prevAttempts.length > 0 ? 'failed' : 'unattempted';
        slot.unattemptedReason = 'kill_switch_halted';
        break;
      }

      let reservation: BudgetReservation;
      try {
        reservation = await ledger.reserveAttempt(slot.slotId, nextAttemptNo, attemptCeiling);
      } catch (err) {
        if (err instanceof BudgetExhaustedError) {
          slot.status = prevAttempts.length > 0 ? 'failed' : 'unattempted';
          slot.unattemptedReason = 'budget_exhausted';
          break;
        }
        throw err;
      }

      const transport = await params.executor({
        slot,
        attemptNo: nextAttemptNo,
        disableInternalRetry: true,
      });

      if (transport.costUncertain) {
        ledger.holdUncertainBilling(reservation.reservationId);
      } else {
        ledger.settleReservation(reservation.reservationId, transport.costUsd);
      }

      const evidenceHash =
        transport.evidenceBytes !== undefined && transport.evidenceBytes !== null
          ? crypto
              .createHash('sha256')
              .update(
                typeof transport.evidenceBytes === 'string'
                  ? Buffer.from(transport.evidenceBytes, 'utf8')
                  : transport.evidenceBytes
              )
              .digest('hex')
          : null;

      const validTerminal =
        transport.terminal === 'answer' ||
        transport.terminal === 'decline' ||
        transport.terminal === 'no_display';
      const hasEvidence =
        typeof transport.evidenceRef === 'string' && transport.evidenceRef.trim().length > 0;
      const canAdopt = validTerminal && hasEvidence && slot.adoptedAttemptNo === null;

      const deliveryId = `${run.runId}:${slot.slotId}:a${nextAttemptNo}`;
      const attemptPayload = {
        slotId: slot.slotId,
        attemptNo: nextAttemptNo,
        terminal: transport.terminal,
        evidenceRef: transport.evidenceRef,
        evidenceHash,
        returnedModel: transport.returnedModel,
      };
      const payloadHash = crypto
        .createHash('sha256')
        .update(JSON.stringify(attemptPayload))
        .digest('hex');

      const attemptRec: RunAttemptRecord = {
        slotId: slot.slotId,
        attemptNo: nextAttemptNo,
        deliveryId,
        payloadHash,
        sentHash: slot.questionHash,
        requestedModel: slot.requestedModel,
        returnedModel: transport.returnedModel,
        searchUsed: transport.searchUsed,
        terminalStatus: transport.terminal,
        httpStatus: transport.httpStatus,
        errorCode: transport.errorCode ?? null,
        adopted: canAdopt,
        evidenceRef: transport.evidenceRef,
        evidenceHash,
        costUsd: transport.costUsd,
        costUncertain: Boolean(transport.costUncertain),
        attemptedAt: new Date().toISOString(),
      };
      run.attempts.push(attemptRec);

      if (canAdopt) {
        slot.status = transport.terminal;
        slot.adoptedAttemptNo = nextAttemptNo;
        slot.unattemptedReason = null;
        break;
      }

      if (transport.costUncertain) {
        slot.status = 'failed';
        slot.unattemptedReason = 'uncertain_billing_held';
        break;
      }

      const retryable = isRetryableHttpFailure(transport.httpStatus, transport.terminal);
      if (retryable && nextAttemptNo < maxTotalAttempts) {
        if (retryDelayMs > 0) {
          await new Promise((r) => setTimeout(r, retryDelayMs));
        }
        nextAttemptNo += 1;
        continue;
      }

      slot.status = 'failed';
      slot.unattemptedReason =
        transport.errorCode ??
        (validTerminal && !hasEvidence ? 'missing_evidence_ref' : `http_${transport.httpStatus}`);
      break;
    }

    slot.leaseOwner = null;
    slot.leaseExpiresAt = null;
  }

  const total = run.slots.length;
  const adoptedCount = run.slots.filter((s) => s.adoptedAttemptNo !== null).length;
  const failedCount = run.slots.filter((s) => s.status === 'failed').length;
  const unattemptedCount = run.slots.filter(
    (s) => s.status === 'unattempted' || s.status === 'cancelled'
  ).length;

  if (adoptedCount === total && total > 0) {
    run.state = 'COLLECTED';
    run.studyState = 'COLLECTED';
  } else if (adoptedCount > 0) {
    run.state = 'PARTIAL';
    run.studyState = 'PARTIAL';
  } else if (failedCount > 0 || unattemptedCount > 0) {
    run.state = failedCount === total ? 'FAILED' : 'PARTIAL';
    run.studyState = 'PARTIAL';
  }

  run.budget = ledger.getBalanceSnapshot();
  run.updatedAt = new Date().toISOString();
  return run;
}

/**
 * 실행 취소: 이미 채택된 슬롯과 증거는 그대로 보존하고, 미실행 슬롯만 cancelled + 사유로 마킹한다.
 */
export function cancelStudyRun(run: StudyRunRecord, reason = 'cancelled_by_operator'): StudyRunRecord {
  const next = structuredClone(run);
  for (const slot of next.slots) {
    if (slot.adoptedAttemptNo === null && (slot.status === 'unattempted' || slot.status === 'running')) {
      slot.status = 'cancelled';
      slot.unattemptedReason = reason;
      slot.leaseOwner = null;
      slot.leaseExpiresAt = null;
    }
  }
  next.state = 'CANCELLED';
  next.studyState = next.slots.some((s) => s.adoptedAttemptNo !== null) ? 'PARTIAL' : 'QUEUED';
  next.updatedAt = new Date().toISOString();
  return next;
}

export function summarizeRunCounts(run: StudyRunRecord) {
  const planned = run.slots.length;
  const valid = run.slots.filter((s) => s.adoptedAttemptNo !== null).length;
  const failed = run.slots.filter((s) => s.status === 'failed').length;
  const running = run.slots.filter((s) => s.status === 'running').length;
  const unattempted = run.slots.filter(
    (s) => s.status === 'unattempted' || s.status === 'cancelled'
  ).length;

  const reasonCounts: Record<string, number> = {};
  for (const s of run.slots) {
    if (s.unattemptedReason) {
      reasonCounts[s.unattemptedReason] = (reasonCounts[s.unattemptedReason] ?? 0) + 1;
    }
  }

  return {
    planned,
    valid,
    failed,
    running,
    unattempted,
    attemptsCount: run.attempts.length,
    partitionValid: valid + failed + running + unattempted === planned,
    reasonCounts,
    budget: run.budget,
  };
}
