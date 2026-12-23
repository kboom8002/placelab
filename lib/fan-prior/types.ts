// lib/fan-prior/types.ts
// FPWP01 · FR-FP-01 ~ FR-FP-03 · 제안 ADR-0043:
// 팬 페르소나 사전 재료 묶음 계약 v0.1 (`question_ai_perception`) 타입 및 오류 클래스.
// 정본 스키마: docs/fan-prior/reference/contracts/persona_loop_bundles.v0.1.schema.json (수정 금지).

import type { DataOrigin } from '../kplacelab2/origin-guard';

export type FanQuestionKind = 'intro' | 'official' | 'recent' | 'photo' | 'rumor' | 'voice';
export type FanQuestionSource =
  | 'kplacelab_probe'
  | 'dmoment_starpage'
  | 'dmoment_zero_result'
  | 'editor';
export type FanQuestionIngestChannel =
  | 'dmoment_direct'
  | 'bsw_parcel'
  | 'kplacelab_probe'
  | 'editor';

export type PerceptionEntityType = 'group' | 'solo' | 'unit' | 'work' | 'brand' | 'poi';
export type PerceptionStability = 'stable' | 'unstable' | 'undetermined';
export type Verdict6Label =
  | 'correct'
  | 'outdated'
  | 'confused'
  | 'fabricated'
  | 'asserted'
  | 'honest_unknown';

export type Verdict6Counts = Partial<Record<Verdict6Label, number>>;

export interface MeasurementConditionV01 {
  model: string;
  model_family: string;
  language: string;
  prompt_version: string;
  search_enabled: boolean;
  observed_at: string;
}

export interface BundleHeaderV01 {
  bundle_id: string;
  project_id: string;
  schema_version: '0.1';
  object_version: number;
  produced_by: 'kplacelab' | 'dmoment' | 'vbti' | 'personalab' | 'dlab' | 'dispatch' | 'auditor';
  occurred_from: string;
  occurred_to: string;
  available_at: string;
  payload_sha256: string;
  data_origin: 'measured' | 'computed' | 'simulated' | 'authored_seed' | 'unmeasured';
  measurement_condition: MeasurementConditionV01 | null;
  population_version: string | null;
  pseudonym_key_version: string | null;
  contains_personal_data: boolean;
  consent_scope: Array<'service' | 'research' | 'note' | 'panel' | 'none'>;
  age_filter: 'all' | 'adult_only' | 'not_applicable';
  min_cell_n: number | null;
}

export interface QuestionItemV01 {
  question_id: string;
  text: string;
  lang: string;
  kind?: FanQuestionKind;
  entity_id: string | null;
  frequency: number | null;
  source: FanQuestionSource;
}

export interface PerceptionAttributeV01 {
  key: string;
  value: string | number | null;
  support_n: number;
}

export interface PerceptionProfileItemV01 {
  entity_id: string;
  entity_type: PerceptionEntityType;
  lang: string;
  model: string;
  observed_at: string;
  n_responses: number;
  verdict6: Verdict6Counts;
  stability: PerceptionStability;
  attributes: PerceptionAttributeV01[];
}

export interface QuestionAiPerceptionPayloadV01 {
  questions: QuestionItemV01[];
  perception_profiles: PerceptionProfileItemV01[];
  /** FPWP01: ADR-0044 미채택 상태이므로 항상 빈 배열([]) */
  ai_fan_prior: never[];
}

export interface QuestionAiPerceptionBundle {
  bundle_kind: 'question_ai_perception';
  header: BundleHeaderV01;
  payload: QuestionAiPerceptionPayloadV01;
}

export interface FanQuestionBankRow {
  questionId: string;
  normalizedKey: string;
  canonicalText: string;
  aliases: string[];
  lang: string;
  kind: FanQuestionKind;
  entityId: string | null;
  frequency: number | null;
  source: FanQuestionSource;
  ingestChannel: FanQuestionIngestChannel;
  bswParcelId: string | null;
  excludedFromElicitationAndPublic: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface QuestionIngestLogRow {
  bundleId: string;
  payloadSha256: string;
  objectVersion: number;
  acceptedCount: number;
  mergedCount: number;
  status: 'accepted' | 'rejected';
  ingestedAt: string;
}

export interface StarEntityGovernanceMeta {
  entityId: string;
  entityType: PerceptionEntityType;
  isMinor: boolean;
  hasMinorMember: boolean;
}

export interface KStarObservationInput {
  observationId: string;
  origin: DataOrigin;
  entityId: string;
  entityType: PerceptionEntityType;
  rep: number;
  verdict6: Verdict6Label;
  attributeKeys: readonly string[];
  attributeValues?: Readonly<Record<string, string | number | null>>;
  measurementCondition: {
    model: string;
    modelFamily: string;
    language: string;
    promptVersion: string;
    searchEnabled: boolean;
    observedAt: string;
  };
}

export class FanPriorFirewallError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 403) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'FanPriorFirewallError';
  }
}

export class FanPriorValidationError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 422) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'FanPriorValidationError';
  }
}

export class FanPriorFeatureDisabledError extends Error {
  readonly code = 'FAN_PRIOR_FEATURE_DISABLED';
  readonly statusCode = 503;

  constructor(flagName: string) {
    super(`기능 플래그(${flagName})가 꺼져 있어 fan-prior 작업을 수행하지 않습니다 (ADR-0043/0049 제안 상태)`);
    this.name = 'FanPriorFeatureDisabledError';
  }
}

// ============================================================================
// FPWP06 · fan-prior v0.2 타입 (FR-FP-12 ~ FR-FP-16 · 제안 ADR-0049)
// ============================================================================

export type ProfileSourceOrigin = 'ranking_reuse' | 'separate_measurement';

export interface BswParcelQuestionInput {
  bswParcelId: string;
  text: string;
  lang: string;
  kind: FanQuestionKind;
  entityId: string | null;
  frequency: number | null;
  source: FanQuestionSource;
}

export interface RankingRunMetricSource {
  metricId: string;
  numerator: number;
  denominator: number;
  estimate: number;
  ciLow: number;
  ciHigh: number;
  method: string;
}

export interface RankingRunProfileInput {
  correlationId: string;
  scopeId: string;
  entityId: string;
  entityType: PerceptionEntityType;
  rankingKind: 'kpop' | 'kbeauty' | 'kpoi';
  cycleId: string;
  parcelSetId: string;
  revision: number;
  locale: string;
  market: string;
  modelFamily: string;
  modelVersion: string;
  observedAt: string;
  observedFrom: string;
  observedTo: string;
  promptVersion: string;
  searchEnabled: boolean;
  nResponses: number;
  verdict6: Verdict6Counts;
  stability: PerceptionStability;
  top1FlipRate: number;
  engineOverlapTop5: number;
  repeats: number;
  metrics: readonly RankingRunMetricSource[];
  attributes: readonly PerceptionAttributeV01[];
  dataOrigin: 'measured' | 'computed';
}

export interface TaggedPerceptionProfile {
  profile: PerceptionProfileItemV01;
  profileSource: ProfileSourceOrigin;
  parcelSetRef: { parcel_set_id: string; revision: number } | null;
  v11ExportEligible: boolean;
}

export interface SeparateQuestionRatioTargetInput {
  entityId: string;
  rankingQuestionCount: number;
  separateQuestionCount: number;
}

export interface SeparateQuestionRatioTargetRow {
  entityId: string;
  rankingQuestionCount: number;
  separateQuestionCount: number;
  separateRatio: number;
  moreSeparateThanRanking: boolean;
}

export interface SeparateMeasurementRatioReport {
  perTarget: SeparateQuestionRatioTargetRow[];
  targetsWithMoreSeparate: number;
  totalTargets: number;
  adr0049FalsificationTriggered: boolean;
}

export interface NewcomerLadderMetricEntryInput {
  numerator: number;
  denominator: number;
  estimate: number;
  ciLow: number;
  ciHigh: number;
  method: string;
}

export interface NewcomerLadderProfileInput {
  l0: NewcomerLadderMetricEntryInput;
  l1: NewcomerLadderMetricEntryInput;
  l2: NewcomerLadderMetricEntryInput;
  l3: NewcomerLadderMetricEntryInput;
  l4: NewcomerLadderMetricEntryInput;
  l5?: NewcomerLadderMetricEntryInput;
  l5CoreVerified?: boolean;
}
