// lib/kplacelab2/rankings/ai-perception-profile.ts
// KRWP06 · FR-KR-17 · 공동 계약 1.1 ai_perception_profile 엄격 검증(F10/F11) 및 생성기

import crypto from 'node:crypto';
import { assertNoCompositeScoreKey } from './chart-engine';
import { assertRankingScopeBoundary } from './scope-guard';
import {
  AiPerceptionProfileSchemaError,
  KAI_RANKING_KINDS,
  type AiPerceptionMeasurementConditionV11,
  type AiPerceptionMetricV11,
  type AiPerceptionProfileRecordV11,
  type AiPerceptionStabilityV11,
  type KaiRankingKind,
} from './types';

export const AI_PERCEPTION_PROFILE_CONSUMERS = [
  'personalab',
  'd-moment',
  'control-tower',
  'bsw',
] as const;

const ISO_DATETIME_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
const CYCLE_ID_RE = /^\d{4}-\d\d(-[a-z0-9]+)?$/;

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
  'entity_ref',
  'ranking_kind',
  'cycle_id',
  'parcel_set_ref',
  'locale',
  'market',
  'model_family',
  'model_version',
  'metrics',
  'stability',
  'measurement_condition',
  'data_origin',
  'contains_personal_data',
]);

const PARCEL_REF_KEYS = new Set(['parcel_set_id', 'revision']);
const METRIC_KEYS = new Set([
  'metric_id',
  'numerator',
  'denominator',
  'estimate',
  'ci_low',
  'ci_high',
  'method',
]);
const STABILITY_KEYS = new Set(['top1_flip_rate', 'engine_overlap_top5', 'repeats']);
const CONDITION_KEYS = new Set(['prompt_version', 'search_enabled', 'observed_from', 'observed_to']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyStr(v: unknown, maxLen = 160): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= maxLen;
}

function isUnitNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1;
}

/**
 * 공동 계약 1.1 ai_perception_profile.schema.json 엄격 검증.
 * 합성 지수(kaivi_index 등)와 추가 속성을 모두 거부한다 (F11).
 */
export function validateAiPerceptionProfileV11(input: unknown): AiPerceptionProfileRecordV11 {
  if (!isPlainObject(input)) {
    throw new AiPerceptionProfileSchemaError('객체 형식이 아닙니다');
  }
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new AiPerceptionProfileSchemaError(`허용되지 않은 최상위 필드: ${key}`);
    }
  }
  if (!isNonEmptyStr(input.record_id)) throw new AiPerceptionProfileSchemaError('record_id 오류');
  if (input.contract_version !== '1.1') {
    throw new AiPerceptionProfileSchemaError('contract_version 은 1.1 이어야 합니다');
  }
  if (input.producer !== 'kplacelab') {
    throw new AiPerceptionProfileSchemaError('producer 는 kplacelab 이어야 합니다');
  }
  if (!isNonEmptyStr(input.correlation_id)) throw new AiPerceptionProfileSchemaError('correlation_id 오류');
  if (!isNonEmptyStr(input.scope_id)) throw new AiPerceptionProfileSchemaError('scope_id 오류');
  if (typeof input.effective_at !== 'string' || !ISO_DATETIME_RE.test(input.effective_at)) {
    throw new AiPerceptionProfileSchemaError('effective_at 형식 오류');
  }
  if (typeof input.recorded_at !== 'string' || !ISO_DATETIME_RE.test(input.recorded_at)) {
    throw new AiPerceptionProfileSchemaError('recorded_at 형식 오류');
  }

  if (!isPlainObject(input.payload)) {
    throw new AiPerceptionProfileSchemaError('payload 누락');
  }
  const p = input.payload;
  for (const key of Object.keys(p)) {
    if (!PAYLOAD_KEYS.has(key)) {
      throw new AiPerceptionProfileSchemaError(`허용되지 않은 payload 필드(합성 지수 등 금지): ${key}`);
    }
  }

  if (!isNonEmptyStr(p.entity_ref)) throw new AiPerceptionProfileSchemaError('entity_ref 오류');
  if (typeof p.ranking_kind !== 'string' || !(KAI_RANKING_KINDS as readonly string[]).includes(p.ranking_kind)) {
    throw new AiPerceptionProfileSchemaError('ranking_kind 오류');
  }
  assertRankingScopeBoundary({ rankingKind: p.ranking_kind, entityRef: p.entity_ref });

  if (typeof p.cycle_id !== 'string' || !CYCLE_ID_RE.test(p.cycle_id)) {
    throw new AiPerceptionProfileSchemaError('cycle_id 형식 오류');
  }

  if (!isPlainObject(p.parcel_set_ref)) {
    throw new AiPerceptionProfileSchemaError('parcel_set_ref 누락');
  }
  for (const key of Object.keys(p.parcel_set_ref)) {
    if (!PARCEL_REF_KEYS.has(key)) {
      throw new AiPerceptionProfileSchemaError(`허용되지 않은 parcel_set_ref 필드: ${key}`);
    }
  }
  if (
    !isNonEmptyStr(p.parcel_set_ref.parcel_set_id) ||
    typeof p.parcel_set_ref.revision !== 'number' ||
    !Number.isInteger(p.parcel_set_ref.revision) ||
    p.parcel_set_ref.revision < 1
  ) {
    throw new AiPerceptionProfileSchemaError('parcel_set_ref 값 오류');
  }

  if (!isNonEmptyStr(p.locale)) throw new AiPerceptionProfileSchemaError('locale 오류');
  if (!isNonEmptyStr(p.market)) throw new AiPerceptionProfileSchemaError('market 오류');
  if (!isNonEmptyStr(p.model_family)) throw new AiPerceptionProfileSchemaError('model_family 오류');
  if (!isNonEmptyStr(p.model_version)) throw new AiPerceptionProfileSchemaError('model_version 오류');

  if (!Array.isArray(p.metrics) || p.metrics.length < 1) {
    throw new AiPerceptionProfileSchemaError('metrics 는 1개 이상이어야 합니다');
  }
  for (const m of p.metrics) {
    if (!isPlainObject(m)) throw new AiPerceptionProfileSchemaError('metrics 항목 형식 오류');
    for (const key of Object.keys(m)) {
      if (!METRIC_KEYS.has(key)) {
        throw new AiPerceptionProfileSchemaError(`허용되지 않은 metric 필드: ${key}`);
      }
    }
    if (!isNonEmptyStr(m.metric_id)) throw new AiPerceptionProfileSchemaError('metric_id 오류');
    assertNoCompositeScoreKey(m.metric_id);
    if (
      typeof m.numerator !== 'number' ||
      !Number.isInteger(m.numerator) ||
      m.numerator < 0 ||
      typeof m.denominator !== 'number' ||
      !Number.isInteger(m.denominator) ||
      m.denominator < 0
    ) {
      throw new AiPerceptionProfileSchemaError('numerator/denominator 는 0 이상 정수여야 합니다');
    }
    if (!isUnitNumber(m.estimate) || !isUnitNumber(m.ci_low) || !isUnitNumber(m.ci_high)) {
      throw new AiPerceptionProfileSchemaError('estimate/ci_low/ci_high 는 0~1 범위 숫자여야 합니다');
    }
    if (!isNonEmptyStr(m.method)) throw new AiPerceptionProfileSchemaError('method 누락');
  }

  if (!isPlainObject(p.stability)) throw new AiPerceptionProfileSchemaError('stability 누락');
  for (const key of Object.keys(p.stability)) {
    if (!STABILITY_KEYS.has(key)) throw new AiPerceptionProfileSchemaError(`허용되지 않은 stability 필드: ${key}`);
  }
  if (
    !isUnitNumber(p.stability.top1_flip_rate) ||
    typeof p.stability.engine_overlap_top5 !== 'number' ||
    !Number.isInteger(p.stability.engine_overlap_top5) ||
    p.stability.engine_overlap_top5 < 0 ||
    p.stability.engine_overlap_top5 > 5 ||
    typeof p.stability.repeats !== 'number' ||
    !Number.isInteger(p.stability.repeats) ||
    p.stability.repeats < 1
  ) {
    throw new AiPerceptionProfileSchemaError('stability 값 오류');
  }

  if (!isPlainObject(p.measurement_condition)) {
    throw new AiPerceptionProfileSchemaError('measurement_condition 누락');
  }
  for (const key of Object.keys(p.measurement_condition)) {
    if (!CONDITION_KEYS.has(key)) {
      throw new AiPerceptionProfileSchemaError(`허용되지 않은 measurement_condition 필드: ${key}`);
    }
  }
  if (
    !isNonEmptyStr(p.measurement_condition.prompt_version) ||
    typeof p.measurement_condition.search_enabled !== 'boolean' ||
    typeof p.measurement_condition.observed_from !== 'string' ||
    !ISO_DATETIME_RE.test(p.measurement_condition.observed_from) ||
    typeof p.measurement_condition.observed_to !== 'string' ||
    !ISO_DATETIME_RE.test(p.measurement_condition.observed_to)
  ) {
    throw new AiPerceptionProfileSchemaError('measurement_condition 값 오류');
  }

  if (p.data_origin !== 'measured' && p.data_origin !== 'computed') {
    throw new AiPerceptionProfileSchemaError('data_origin 은 measured 또는 computed 여야 합니다');
  }
  if (p.contains_personal_data !== false) {
    throw new AiPerceptionProfileSchemaError('contains_personal_data 는 false 여야 합니다');
  }

  return input as unknown as AiPerceptionProfileRecordV11;
}

export function buildAiPerceptionProfileV11(args: {
  recordId?: string;
  correlationId: string;
  scopeId: string;
  entityRef: string;
  rankingKind: KaiRankingKind;
  cycleId: string;
  parcelSetId: string;
  revision: number;
  locale: string;
  market: string;
  modelFamily: string;
  modelVersion: string;
  metrics: AiPerceptionMetricV11[];
  stability: AiPerceptionStabilityV11;
  measurementCondition: AiPerceptionMeasurementConditionV11;
  dataOrigin: 'measured' | 'computed';
  effectiveAt?: string;
  recordedAt: string;
}): {
  record: AiPerceptionProfileRecordV11;
  consumers: string[];
} {
  const candidate: AiPerceptionProfileRecordV11 = {
    record_id: args.recordId ?? `kpl-app-${crypto.randomBytes(6).toString('hex')}`,
    contract_version: '1.1',
    producer: 'kplacelab',
    correlation_id: args.correlationId,
    scope_id: args.scopeId,
    effective_at: args.effectiveAt ?? args.recordedAt,
    recorded_at: args.recordedAt,
    payload: {
      entity_ref: args.entityRef,
      ranking_kind: args.rankingKind,
      cycle_id: args.cycleId,
      parcel_set_ref: {
        parcel_set_id: args.parcelSetId,
        revision: args.revision,
      },
      locale: args.locale,
      market: args.market,
      model_family: args.modelFamily,
      model_version: args.modelVersion,
      metrics: args.metrics,
      stability: args.stability,
      measurement_condition: args.measurementCondition,
      data_origin: args.dataOrigin,
      contains_personal_data: false,
    },
  };

  const validated = validateAiPerceptionProfileV11(candidate);
  return {
    record: validated,
    consumers: [...AI_PERCEPTION_PROFILE_CONSUMERS],
  };
}
