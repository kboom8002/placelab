// lib/kplacelab2/rankings/stability-gate.ts
// KRWP02 · FR-KR-05 · 공동 계약 1.1 ops_event 검증 및 문턱 0 안정성 검사

import crypto from 'node:crypto';
import {
  OpsEventSchemaError,
  type KaiRankingKind,
  type OpsEventProducer,
  type OpsEventSeverity,
  type OpsEventType,
  type OpsEventV11Record,
  type StabilityFormatRecommendation,
  type StabilityReportRecord,
  type StoredOpsEventRecord,
  type VolatileQuestionSummary,
} from './types';

export const TOP1_FLIP_THRESHOLD = 0.3;
export const ENGINE_TOP5_OVERLAP_SPLIT_MAX = 2;
export const QUESTION_PREVIEW_MAX_LEN = 12;

const MESSAGE_CODE_RE = /^[a-z0-9_]{3,64}$/;
const ISO_DATETIME_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;

const ALLOWED_PRODUCERS = new Set<OpsEventProducer>([
  'bsw',
  'kplacelab',
  'd-moment',
  'personalab',
  'control-tower',
  'aihompyhub',
  'esdc',
  'book-to-life',
  'tf-studio',
]);

const ALLOWED_EVENT_TYPES = new Set<OpsEventType>([
  'run.completed',
  'freeze.completed',
  'stability.breach',
  'model.changed',
  'correction.requested',
  'correction.resolved',
  'cost.threshold',
  'review_hours.threshold',
  'export.requested',
  'publication.ready',
  'gate.ready',
  'guardrail.violation',
  'approval.used',
  'approval.revoked',
  'scorecard.changed',
]);

const ALLOWED_SEVERITIES = new Set<OpsEventSeverity>(['info', 'warn', 'block']);

const TOP_LEVEL_KEYS = new Set([
  'record_id',
  'contract_version',
  'producer',
  'correlation_id',
  'scope_id',
  'effective_at',
  'recorded_at',
  'payload',
]);

const PAYLOAD_KEYS = new Set([
  'event_type',
  'severity',
  'subject_refs',
  'metric',
  'message_code',
  'occurred_at',
  'contains_personal_data',
]);

const METRIC_KEYS = new Set(['name', 'value', 'threshold']);

function isNonEmptyString(value: unknown, maxLen = 160): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= maxLen;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * 공동 계약 1.1 ops_event.schema.json 엄격 검증.
 * 자유 문장 message_code, 개인정보 플래그 true, 추가 필드를 모두 거부한다.
 */
export function validateOpsEventV11(input: unknown): OpsEventV11Record {
  if (!isPlainObject(input)) {
    throw new OpsEventSchemaError('객체 형식이 아닙니다');
  }
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new OpsEventSchemaError(`허용되지 않은 최상위 필드: ${key}`);
    }
  }
  if (!isNonEmptyString(input.record_id)) throw new OpsEventSchemaError('record_id 누락/형식 오류');
  if (input.contract_version !== '1.1') throw new OpsEventSchemaError('contract_version 은 1.1 이어야 합니다');
  if (typeof input.producer !== 'string' || !ALLOWED_PRODUCERS.has(input.producer as OpsEventProducer)) {
    throw new OpsEventSchemaError('유효하지 않은 producer');
  }
  if (!isNonEmptyString(input.correlation_id)) throw new OpsEventSchemaError('correlation_id 누락/형식 오류');
  if (!isNonEmptyString(input.scope_id)) throw new OpsEventSchemaError('scope_id 누락/형식 오류');
  if (typeof input.effective_at !== 'string' || !ISO_DATETIME_RE.test(input.effective_at)) {
    throw new OpsEventSchemaError('effective_at ISO date-time 형식 오류');
  }
  if (typeof input.recorded_at !== 'string' || !ISO_DATETIME_RE.test(input.recorded_at)) {
    throw new OpsEventSchemaError('recorded_at ISO date-time 형식 오류');
  }

  if (!isPlainObject(input.payload)) throw new OpsEventSchemaError('payload 누락/형식 오류');
  const p = input.payload;
  for (const key of Object.keys(p)) {
    if (!PAYLOAD_KEYS.has(key)) {
      throw new OpsEventSchemaError(`허용되지 않은 payload 필드: ${key}`);
    }
  }
  if (typeof p.event_type !== 'string' || !ALLOWED_EVENT_TYPES.has(p.event_type as OpsEventType)) {
    throw new OpsEventSchemaError('유효하지 않은 event_type');
  }
  if (typeof p.severity !== 'string' || !ALLOWED_SEVERITIES.has(p.severity as OpsEventSeverity)) {
    throw new OpsEventSchemaError('유효하지 않은 severity');
  }
  if (
    !Array.isArray(p.subject_refs) ||
    p.subject_refs.length < 1 ||
    !p.subject_refs.every((ref) => isNonEmptyString(ref))
  ) {
    throw new OpsEventSchemaError('subject_refs 는 비어 있지 않은 문자열 배열이어야 합니다');
  }
  if (p.metric !== undefined) {
    if (!isPlainObject(p.metric)) throw new OpsEventSchemaError('metric 형식 오류');
    for (const key of Object.keys(p.metric)) {
      if (!METRIC_KEYS.has(key)) throw new OpsEventSchemaError(`허용되지 않은 metric 필드: ${key}`);
    }
    if (!isNonEmptyString(p.metric.name)) throw new OpsEventSchemaError('metric.name 형식 오류');
    if (typeof p.metric.value !== 'number' || !Number.isFinite(p.metric.value)) {
      throw new OpsEventSchemaError('metric.value 는 유한한 숫자여야 합니다');
    }
    if (typeof p.metric.threshold !== 'number' || !Number.isFinite(p.metric.threshold)) {
      throw new OpsEventSchemaError('metric.threshold 는 유한한 숫자여야 합니다');
    }
  }
  if (typeof p.message_code !== 'string' || !MESSAGE_CODE_RE.test(p.message_code)) {
    throw new OpsEventSchemaError('message_code 는 ^[a-z0-9_]{3,64}$ 규칙을 따라야 합니다 (자유 문장 금지)');
  }
  if (typeof p.occurred_at !== 'string' || !ISO_DATETIME_RE.test(p.occurred_at)) {
    throw new OpsEventSchemaError('occurred_at ISO date-time 형식 오류');
  }
  if (p.contains_personal_data !== false) {
    throw new OpsEventSchemaError('contains_personal_data 는 false 여야 합니다');
  }

  return input as unknown as OpsEventV11Record;
}

export function buildChartSubjectRef(rankingKind: KaiRankingKind, chartId: string, cycleId: string): string {
  return `chart:${rankingKind}:${chartId}:${cycleId}`;
}

export function buildStabilityBreachOpsEvent(args: {
  recordId?: string;
  correlationId: string;
  scopeId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  cycleId: string;
  top1FlipRate: number;
  occurredAt: string;
  recordedAt?: string;
}): OpsEventV11Record {
  const nowIso = args.recordedAt ?? args.occurredAt;
  const event: OpsEventV11Record = {
    record_id: args.recordId ?? `kpl-ev-${crypto.randomBytes(6).toString('hex')}`,
    contract_version: '1.1',
    producer: 'kplacelab',
    correlation_id: args.correlationId,
    scope_id: args.scopeId,
    effective_at: args.occurredAt,
    recorded_at: nowIso,
    payload: {
      event_type: 'stability.breach',
      severity: 'block',
      subject_refs: [buildChartSubjectRef(args.rankingKind, args.chartId, args.cycleId)],
      metric: {
        name: 'top1_flip_rate',
        value: Number(args.top1FlipRate.toFixed(4)),
        threshold: TOP1_FLIP_THRESHOLD,
      },
      message_code: 'top1_flip_over_threshold',
      occurred_at: args.occurredAt,
      contains_personal_data: false,
    },
  };
  return validateOpsEventV11(event);
}

export interface QuestionFlipCandidate {
  parcelId: string;
  questionText: string;
  flipRate: number;
}

export interface ComputeGate0StabilityInput {
  reportId?: string;
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  parcelSetId: string;
  revision: number;
  locale: string;
  market: string;
  repeats: number;
  top1FlipRate: number;
  engineOverlapTop5: number;
  correlationId: string;
  scopeId: string;
  occurredAt: string;
  questionFlipCandidates: QuestionFlipCandidate[];
  volatileThreshold?: number;
}

export function computeGate0Stability(input: ComputeGate0StabilityInput): {
  report: StabilityReportRecord;
  opsEvent: OpsEventV11Record | null;
} {
  const volatileThreshold = input.volatileThreshold ?? TOP1_FLIP_THRESHOLD;
  const flipRate = Math.max(0, Math.min(1, Number(input.top1FlipRate.toFixed(4))));
  const overlap = Math.max(0, Math.min(5, Math.floor(input.engineOverlapTop5)));

  // 요동 문항은 식별자와 앞 12자만 보존 (전문 저장 금지)
  const volatileQuestions: VolatileQuestionSummary[] = input.questionFlipCandidates
    .filter((q) => q.flipRate > volatileThreshold)
    .sort((a, b) => b.flipRate - a.flipRate || a.parcelId.localeCompare(b.parcelId))
    .map((q) => ({
      parcelId: q.parcelId,
      preview12: q.questionText.slice(0, QUESTION_PREVIEW_MAX_LEN),
      flipRate: Number(q.flipRate.toFixed(4)),
    }));

  let formatRecommendation: StabilityFormatRecommendation = 'ranking_eligible';
  let opsEvent: OpsEventV11Record | null = null;

  if (flipRate > TOP1_FLIP_THRESHOLD) {
    formatRecommendation = 'bucket_and_5_repeats';
    opsEvent = buildStabilityBreachOpsEvent({
      correlationId: input.correlationId,
      scopeId: input.scopeId,
      rankingKind: input.rankingKind,
      chartId: input.chartId,
      cycleId: input.cycleId,
      top1FlipRate: flipRate,
      occurredAt: input.occurredAt,
    });
  } else if (overlap <= ENGINE_TOP5_OVERLAP_SPLIT_MAX) {
    formatRecommendation = 'split_by_engine';
  }

  const report: StabilityReportRecord = {
    reportId: input.reportId ?? `stab-${crypto.randomBytes(6).toString('hex')}`,
    cycleId: input.cycleId,
    rankingKind: input.rankingKind,
    chartId: input.chartId,
    parcelSetId: input.parcelSetId,
    revision: input.revision,
    locale: input.locale,
    market: input.market,
    top1FlipRate: flipRate,
    engineOverlapTop5: overlap,
    repeats: Math.max(1, Math.floor(input.repeats)),
    formatRecommendation,
    volatileQuestions,
    blockEventId: opsEvent?.record_id ?? null,
    createdAt: input.occurredAt,
  };

  return { report, opsEvent };
}

/**
 * 열린 block 사건이 특정 대상(예: chart:kpop:AV02:2027-01-test)만 차단하는지 판정한다 (F29/F30).
 */
export function isTargetBlockedByOpenEvents(args: {
  targetRef: string;
  action: string;
  openEvents: readonly StoredOpsEventRecord[];
}): { blocked: boolean; blockingEventIds: string[]; messageCodes: string[] } {
  const blockingEventIds: string[] = [];
  const messageCodes: string[] = [];

  for (const entry of args.openEvents) {
    if (entry.status !== 'open') continue;
    const ev = entry.record;
    if (ev.payload.severity !== 'block') continue;
    if (!ev.payload.subject_refs.includes(args.targetRef)) continue;
    blockingEventIds.push(ev.record_id);
    messageCodes.push(ev.payload.message_code);
  }

  return {
    blocked: blockingEventIds.length > 0,
    blockingEventIds,
    messageCodes,
  };
}
