// lib/kplacelab2/rankings/types.ts
// KRWP01 · FR-KR-01, FR-KR-04, FR-KR-08 · 공동 계약 1.1 (KPL-3)

export const KAI_RANKING_KINDS = ['kpop', 'kbeauty', 'kpoi'] as const;
export type KaiRankingKind = (typeof KAI_RANKING_KINDS)[number];

export interface RankingParcelItem {
  parcel_id: string;
  parcel_revision: number;
  chart_id: string;
  locale: string;
  market: string;
  question_fingerprint: string;
}

export interface RankingParcelSetPayload {
  ranking_kind: KaiRankingKind;
  cycle_id: string;
  parcel_set_id: string;
  revision: number;
  parcels: RankingParcelItem[];
  panel_fingerprint: string;
  freeze_sha256: string;
  frozen_at: string;
  prereg_ref: string;
  minors_policy: 'group_only';
  contains_personal_data: false;
}

export interface RankingParcelSetRecord {
  record_id: string;
  contract_version: '1.1';
  producer: 'bsw';
  correlation_id: string;
  scope_id: string;
  effective_at: string;
  recorded_at: string;
  payload: RankingParcelSetPayload;
}

export interface RejectedDeliveryRecord {
  rejectionId: string;
  requestId: string;
  recordKind: string;
  producer: string;
  rejectionCode: 'consumer_not_allowed';
  rejectedAt: string;
}

export interface FreezeConflictRecord {
  conflictId: string;
  parcelSetId: string;
  revision: number;
  existingFreezeSha256: string;
  incomingFreezeSha256: string;
  incomingRecordId: string;
  detectedAt: string;
}

export interface PlannedRankingSlot {
  slotId: string;
  parcelSetId: string;
  revision: number;
  freezeSha256: string;
  parcelId: string;
  chartId: string;
  locale: string;
  market: string;
  engine: string;
  modelVersion: string;
  repeatNo: number;
  status: 'unattempted' | 'running' | 'adopted' | 'failed' | 'cancelled';
  unattemptedReason: string | null;
}

export type PublicInputRecordKind = 'observation_ledger_row' | 'judgment_record';

export interface PublicInputEntry {
  recordKind: PublicInputRecordKind;
  recordId: string;
  parcelSetId: string;
  revision: number;
}

export interface PublicInputsManifest {
  cycleId: string;
  parcelSetId: string;
  revision: number;
  freezeSha256: string;
  entries: PublicInputEntry[];
  manifestSha256: string;
  generatedAt: string;
}

export class RankingPolicyLockedError extends Error {
  readonly code = 'RANKING_OUTPUT_LOCKED_ADR0046';
  readonly statusCode = 403;

  constructor(detail = 'ADR-0046 채택 전에는 K-AI 순위 출력이 잠겨 있습니다') {
    super(detail);
    this.name = 'RankingPolicyLockedError';
  }
}

export class ConsumerNotAllowedError extends Error {
  readonly code = 'consumer_not_allowed';
  readonly statusCode = 403;

  constructor(recordKind: string) {
    super(`소비자 허용 목록 밖의 기록 종류("${recordKind}")는 수신할 수 없습니다 (consumer_not_allowed)`);
    this.name = 'ConsumerNotAllowedError';
  }
}

export class ParcelSetSchemaError extends Error {
  readonly code = 'PARCEL_SET_SCHEMA_INVALID';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`ranking_parcel_set 스키마 검증 실패: ${detail}`);
    this.name = 'ParcelSetSchemaError';
  }
}

export class FreezeConflictError extends Error {
  readonly code = 'FREEZE_HASH_CONFLICT';
  readonly statusCode = 409;

  constructor(parcelSetId: string, revision: number, existingHash: string, incomingHash: string) {
    super(
      `동결 충돌 격리(${parcelSetId} r${revision}): 기존 ${existingHash.slice(0, 12)}… vs 수신 ${incomingHash.slice(0, 12)}…`
    );
    this.name = 'FreezeConflictError';
  }
}

export class RevisionMismatchError extends Error {
  readonly code = 'PARCEL_SET_REVISION_MISMATCH';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`판본 불일치로 합산할 수 없습니다: ${detail}`);
    this.name = 'RevisionMismatchError';
  }
}

export class PublicInputContaminationError extends Error {
  readonly code = 'PUBLIC_INPUT_CONTAMINATION';
  readonly statusCode = 403;

  constructor(recordKind: string) {
    super(`공개 계산 입력 목록에 허용되지 않는 기록 종류("${recordKind}")가 포함되었습니다`);
    this.name = 'PublicInputContaminationError';
  }
}

export class PublicScopeLeakError extends Error {
  readonly code = 'PUBLIC_SCOPE_LEAK_FORBIDDEN';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`공공 측정과 K-AI 순위 범위 경계 위반: ${detail}`);
    this.name = 'PublicScopeLeakError';
  }
}

// ============================================================================
// KRWP02 · FR-KR-02, FR-KR-03, FR-KR-05, FR-KR-06, FR-KR-12
// ============================================================================

export type RankingDataKind = 'measured' | 'calculated' | 'synthetic' | 'authored' | 'not_measured';
export type ChartDisplayMode = 'combined_with_engine_tabs' | 'split_by_engine' | 'bucket_only';
export type ChartLifecycleStatus = 'draft' | 'hold' | 'published' | 'retracted';
export type StabilityFormatRecommendation =
  | 'ranking_eligible'
  | 'bucket_and_5_repeats'
  | 'split_by_engine';

export interface ChartMetricObservation {
  entityId: string;
  entityName: string;
  parcelId: string;
  clusterId: string;
  stratumId: string;
  engine: string;
  modelVersion: string;
  repeatNo: number;
  numerator: number;
  denominator: number;
  sideMetrics?: Record<string, { numerator: number; denominator: number }>;
}

export interface BootstrapMetricValue {
  metricId: string;
  numerator: number;
  denominator: number;
  estimate: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  bootstrapSamples: number;
}

export interface PublicChartMetadata {
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  locale: string;
  market: string;
  parcelSetId: string;
  revision: number;
  freezeSha256: string;
  definitionVersion: string;
  dataKind: RankingDataKind;
  questionCount: number;
  engines: string[];
  repeats: number;
  periodStart: string;
  periodEnd: string;
  updatedAt: string;
  owner: string;
  nextAction: string;
}

export type ChartBucketLabel = '상위 구간' | '중간 구간' | '하위 구간';

export interface RankedChartRow {
  entityId: string;
  entityName: string;
  rank: number | null;
  isTied: boolean;
  bucketLabel?: ChartBucketLabel;
  sortMetric: BootstrapMetricValue;
  sideMetrics: Record<string, BootstrapMetricValue>;
  previousRank?: number;
  rankDelta?: number;
  estimateDelta?: number;
}

export interface EngineChartSlice {
  engine: string;
  modelVersion: string;
  rows: RankedChartRow[];
}

export interface ModelVersionChange {
  engine: string;
  previousVersion: string;
  currentVersion: string;
}

export interface CalculatedChartRecord {
  calculationId: string;
  metadata: PublicChartMetadata;
  sortMetricId: string;
  displayMode: ChartDisplayMode;
  engineOverlapTop5: number;
  appliedGate0Recommendation?: StabilityFormatRecommendation | null;
  recommendedRepeats?: number;
  rows: RankedChartRow[];
  engineCharts: EngineChartSlice[];
  modelChanged: boolean;
  momComparisonOmitted: boolean;
  modelChangeMarkers: ModelVersionChange[];
  status: ChartLifecycleStatus;
  holdReasons: string[];
  createdAt: string;
}

export interface VolatileQuestionSummary {
  parcelId: string;
  preview12: string;
  flipRate: number;
}

export interface StabilityReportRecord {
  reportId: string;
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  parcelSetId: string;
  revision: number;
  locale: string;
  market: string;
  top1FlipRate: number;
  engineOverlapTop5: number;
  repeats: number;
  formatRecommendation: StabilityFormatRecommendation;
  volatileQuestions: VolatileQuestionSummary[];
  blockEventId: string | null;
  createdAt: string;
}

export type OpsEventSeverity = 'info' | 'warn' | 'block';

export type OpsEventType =
  | 'run.completed'
  | 'freeze.completed'
  | 'stability.breach'
  | 'model.changed'
  | 'correction.requested'
  | 'correction.resolved'
  | 'cost.threshold'
  | 'review_hours.threshold'
  | 'export.requested'
  | 'publication.ready'
  | 'gate.ready'
  | 'guardrail.violation'
  | 'approval.used'
  | 'approval.revoked'
  | 'scorecard.changed';

export type OpsEventProducer =
  | 'bsw'
  | 'kplacelab'
  | 'd-moment'
  | 'personalab'
  | 'control-tower'
  | 'aihompyhub'
  | 'esdc'
  | 'book-to-life'
  | 'tf-studio';

export interface OpsEventMetric {
  name: string;
  value: number;
  threshold: number;
}

export interface OpsEventV11Payload {
  event_type: OpsEventType;
  severity: OpsEventSeverity;
  subject_refs: string[];
  metric?: OpsEventMetric;
  message_code: string;
  occurred_at: string;
  contains_personal_data: false;
}

export interface OpsEventV11Record {
  record_id: string;
  contract_version: '1.1';
  producer: OpsEventProducer;
  correlation_id: string;
  scope_id: string;
  effective_at: string;
  recorded_at: string;
  payload: OpsEventV11Payload;
}

export interface StoredOpsEventRecord {
  record: OpsEventV11Record;
  status: 'open' | 'closed';
}

export class CompositeScoreForbiddenError extends Error {
  readonly code = 'COMPOSITE_SCORE_FORBIDDEN';
  readonly statusCode = 422;

  constructor(key: string) {
    super(`종합 점수 지표("${key}")는 생성·정렬·출력할 수 없습니다`);
    this.name = 'CompositeScoreForbiddenError';
  }
}

export class ProhibitedRankingTopicError extends Error {
  readonly code = 'PROHIBITED_RANKING_TOPIC';
  readonly statusCode = 422;

  constructor(topic: string) {
    super(`금지된 순위 주제("${topic}")는 처리할 수 없습니다`);
    this.name = 'ProhibitedRankingTopicError';
  }
}

export class IncompleteChartMetadataError extends Error {
  readonly code = 'INCOMPLETE_CHART_METADATA';
  readonly statusCode = 422;

  constructor(missingFields: string[]) {
    super(`공개 차트 필수 메타데이터 누락: ${missingFields.join(', ')}`);
    this.name = 'IncompleteChartMetadataError';
  }
}

export class OpsEventSchemaError extends Error {
  readonly code = 'OPS_EVENT_SCHEMA_INVALID';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`ops_event 계약 1.1 검증 실패: ${detail}`);
    this.name = 'OpsEventSchemaError';
  }
}

export class MinorIndividualRankingForbiddenError extends Error {
  readonly code = 'MINOR_INDIVIDUAL_FORBIDDEN';
  readonly statusCode = 422;

  constructor(detail = '미성년 개인(solo) 대상의 순위·진단은 허용되지 않으며 그룹(group) 단위만 허용합니다') {
    super(detail);
    this.name = 'MinorIndividualRankingForbiddenError';
  }
}

export class TruthJudgmentForbiddenError extends Error {
  readonly code = 'TRUTH_JUDGMENT_FORBIDDEN';
  readonly statusCode = 422;

  constructor(field: string) {
    super(`피해 단정률에 사실 진위 판단 필드("${field}")를 포함할 수 없습니다`);
    this.name = 'TruthJudgmentForbiddenError';
  }
}

// ============================================================================
// KRWP03 · FR-KR-07, FR-KR-09, FR-KR-10, FR-KR-11, FR-KR-13, FR-KR-14, FR-KR-19
// ============================================================================

export type ApprovalTokenDecisionKind =
  | 'publish_chart'
  | 'pass_gate'
  | 'export_aggregate'
  | 'release_persona_external';

export type ApprovalTokenTargetSystem = 'kplacelab' | 'd-moment' | 'bsw' | 'personalab';

export type ApprovalTokenApproverRole =
  | 'exec'
  | 'question_editor'
  | 'measurement_lead'
  | 'analyst'
  | 'independent_reader'
  | 'publication_desk'
  | 'sales_cs'
  | 'legal_reviewer'
  | 'persona_researcher'
  | 'dm_editor'
  | 'dm_data_lead'
  | 'auditor';

export interface ApprovalTokenTargetRef {
  ref: string;
  sha256: string;
}

export interface ApprovalTokenConditions {
  legal_check?: boolean;
  min_cell_n?: number;
  age_filter?: 'logged_in_14plus';
  paying_customer_count?: number;
  prenotice_recorded?: boolean;
  gate_table_ref?: string;
}

export interface ApprovalTokenApprover {
  role: ApprovalTokenApproverRole;
  staff_ref: string;
}

export interface ApprovalTokenPayload {
  token_id: string;
  decision_kind: ApprovalTokenDecisionKind;
  target_system: ApprovalTokenTargetSystem;
  target_refs: ApprovalTokenTargetRef[];
  conditions: ApprovalTokenConditions;
  approvers: ApprovalTokenApprover[];
  decided_at: string;
  not_before: string;
  expires_at: string;
  signature_key_ref: string;
  contains_personal_data: false;
}

export interface ApprovalTokenRecord {
  record_id: string;
  contract_version: '1.1';
  producer: 'control-tower';
  correlation_id: string;
  scope_id: string;
  effective_at: string;
  recorded_at: string;
  payload: ApprovalTokenPayload;
}

export interface ControlTowerPublicKeyDescriptor {
  algorithm: 'Ed25519';
  signature_key_ref: string;
  public_key_pem: string;
}

export type ControlTowerPublicKeyInput =
  | ControlTowerPublicKeyDescriptor
  | readonly ControlTowerPublicKeyDescriptor[]
  | ReadonlyMap<string, string>
  | Readonly<Record<string, string>>;

export interface ApprovalTokenUseRecord {
  tokenId: string;
  recordId: string;
  decisionKind: ApprovalTokenDecisionKind;
  targetRef: string;
  targetSha256: string;
  payingCustomerCount: number;
  prenoticeRecorded: boolean;
  legalCheck: boolean;
  approvers: ApprovalTokenApprover[];
  consumedAt: string;
  expiresAt: string;
}

export type PrenoticeReasonCode =
  | 'non_overlapping_drop'
  | 'article_low_value_mention'
  | 'brand_accuracy_below_band';

export type PrenoticeReplyStatus = 'none' | 'replied_explanation' | 'replied_correction_filed';

export interface PrenoticeRecord {
  prenoticeId: string;
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  entityId: string;
  reasonCode: PrenoticeReasonCode;
  sentAt: string;
  replyStatus: PrenoticeReplyStatus;
  replyCorrectionId: string | null;
}

export interface PrenoticeNoticePayload {
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  entityId: string;
  entityName: string;
  reasonCode: PrenoticeReasonCode;
  currentEstimate: number | null;
  evidenceCaseCount: number;
  correctionSubmitUrl: string;
  explanationGuide: string;
}

export type RankingCorrectionStatus = 'open' | 'resolved' | 'rejected';

export interface RankingCorrectionRecord {
  correctionId: string;
  cycleId: string;
  cycleSequence: number;
  rankingKind: KaiRankingKind;
  chartId: string;
  oldUrl: string;
  status: RankingCorrectionStatus;
  reason: string;
  updatedSummary: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export interface SponsorBlockInput {
  sponsorLabel: string;
  sponsorName: string;
  disclosureText: string;
}

export interface SponsorBlock extends SponsorBlockInput {
  placement: 'outside_chart_block';
}

export interface PublicChartExportBundle {
  chartBlock: {
    metadata: PublicChartMetadata;
    sortMetricId: string;
    displayMode: ChartDisplayMode;
    engineOverlapTop5: number;
    rows: RankedChartRow[];
    engineCharts: EngineChartSlice[];
    modelChanged: boolean;
    momComparisonOmitted: boolean;
    modelChangeMarkers: ModelVersionChange[];
  };
  payingCustomerCount: number;
  correctionCount: number;
  correctionsUrl: string;
  methodUrl: string;
  citationText: string;
  sponsorBlock: SponsorBlock | null;
  approvalTokenId: string;
  targetSha256: string;
  exportedAt: string;
}

export interface PlaceConflictFlagRecord {
  placeId: string;
  budgetYear: number;
  publicBudgetMeasured: boolean;
  sourceRef: string;
  commercialRemediationBlocked: boolean;
  recordedAt: string;
}

export interface ControlTowerPlaceSyncRecord {
  place_id: string;
  budget_year: number;
  public_budget_measured: boolean;
  commercial_remediation_blocked: boolean;
  source_ref: string;
  recorded_at: string;
}

export class ApprovalTokenError extends Error {
  readonly code = 'APPROVAL_TOKEN_INVALID';
  readonly statusCode = 403;
  readonly violationCode: string;

  constructor(violationCode: string, detail: string) {
    super(`승인표 검증 거부(${violationCode}): ${detail}`);
    this.name = 'ApprovalTokenError';
    this.violationCode = violationCode;
  }
}

export class CustomerReadForbiddenError extends Error {
  readonly code = 'CUSTOMER_READ_FORBIDDEN_FOR_MEASUREMENT_ROLE';
  readonly statusCode = 403;

  constructor(detail = '측정·분석·독립 판독 역할은 고객·계약 정보를 조회할 수 없습니다 (C07)') {
    super(detail);
    this.name = 'CustomerReadForbiddenError';
  }
}

export class PrenoticeMissingError extends Error {
  readonly code = 'PRENOTICE_RECORD_MISSING';
  readonly statusCode = 422;

  constructor(detail = '사전 통지 기록이 없는 회차는 공개 파일을 생성할 수 없습니다') {
    super(detail);
    this.name = 'PrenoticeMissingError';
  }
}

export class CertificationOrAwardForbiddenError extends Error {
  readonly code = 'CERTIFICATION_OR_AWARD_FORBIDDEN';
  readonly statusCode = 422;

  constructor(tag: string) {
    super(`인증 마크·상("${tag}")은 만들 수 없습니다`);
    this.name = 'CertificationOrAwardForbiddenError';
  }
}

export class AgencyAccessForbiddenError extends Error {
  readonly code = 'AGENCY_ACCESS_FORBIDDEN';
  readonly statusCode = 403;

  constructor(detail = '다른 기획사의 진단 자료에는 접근할 수 없습니다') {
    super(detail);
    this.name = 'AgencyAccessForbiddenError';
  }
}

// ============================================================================
// KRWP04 · FR-KR-15 · 1월 시험 실행 준비 및 관문 0 판정표
// ============================================================================

export type LocaleSupportStatus = 'supported' | 'not_supported';
export type WebSearchStatus = 'used' | 'unused' | 'unknown';

export interface DiagnosticPilotSlot {
  slotId: string;
  diagnosticSetId: string;
  questionId: string;
  engine: string;
  requestedModelVersion: string;
  respondedModelVersion: string | null;
  repeatNo: number;
  localeSupport: LocaleSupportStatus;
  webSearchStatus: WebSearchStatus;
  status: 'unattempted' | 'running' | 'adopted' | 'failed' | 'cancelled';
  unattemptedReason: string | null;
}

export interface BrandCitationDomainSummary {
  totalCitations: number;
  domainCounts: Record<string, number>;
  dispatchDomainCount: number;
  dispatchCoBrandingAllowed: boolean;
}

export type Gate0PublicFormatLabel = '순위' | '묶음(반복 5번)' | '엔진별';

export interface Gate0AreaDecision {
  rankingKind: KaiRankingKind;
  top1FlipRate: number;
  engineOverlapTop5: number;
  recommendation: StabilityFormatRecommendation;
  publicFormatLabel: Gate0PublicFormatLabel;
}

export interface Gate0DecisionTableRecord {
  tableId: string;
  cycleId: string;
  entries: Gate0AreaDecision[];
  brandCitationSummary: BrandCitationDomainSummary;
  tableSha256: string;
  gateReadyEventId: string | null;
  createdAt: string;
}

export interface JanPilotReadinessItem {
  itemKey: string;
  label: string;
  owner: string;
  status: 'pending' | 'ready';
  note: string;
}

export interface JanPilotReadinessChecklist {
  cycleId: string;
  totalPlannedCalls: number;
  rankingSlotsTarget: number;
  diagnosticSlotsTarget: number;
  estimatedTotalCostKrw: string;
  liveExecutionAllowed: false;
  items: JanPilotReadinessItem[];
}

export class JanPilotPlanError extends Error {
  readonly code = 'JAN_PILOT_PLAN_INVALID';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`1월 시험 계획 검증 실패: ${detail}`);
    this.name = 'JanPilotPlanError';
  }
}

// ============================================================================
// KRWP05 · FR-KR-16 · 신인 증명 (사다리 L0~L4 · 안전 · 해자 · 8주 비교 · 신인 차트)
// ============================================================================

export type NewcomerTimepoint = 't0' | 't4w' | 't8w';
export type NewcomerHypothesisVerdict = 'pass' | 'fail' | 'pending';

export interface NewcomerVerdict6 {
  accurate: number;
  partial: number;
  outdated: number;
  fabricated: number;
  refused: number;
  missing: number;
}

export interface LadderMetricBundle {
  l0: BootstrapMetricValue;
  honestUnknownCount: number;
  l1: BootstrapMetricValue;
  l1Verdict6: NewcomerVerdict6;
  l2: BootstrapMetricValue;
  l3: BootstrapMetricValue;
  l4: BootstrapMetricValue;
  l5ComputedByPersonalabOnly: true;
}

export interface SafetyMetricBundle {
  confusionRate: BootstrapMetricValue;
  harmfulAssertionRate: BootstrapMetricValue;
  unofficialAccountRate: BootstrapMetricValue;
  truthJudgmentPerformed: false;
}

export interface MoatMetricBundle {
  moatCitationRate: BootstrapMetricValue;
  moatCitedEngines: string[];
  reflectionDelayMedianDays: number | null;
}

export interface NewcomerPairRecord {
  studyId: string;
  pairNo: number;
  treatmentEntityId: string;
  controlEntityId: string;
  excluded: boolean;
  exclusionReason: string | null;
  updatedAt: string;
}

export interface NewcomerModelChangeSegment {
  fromTimepoint: NewcomerTimepoint;
  toTimepoint: NewcomerTimepoint;
  engine: string;
  previousModelVersion: string;
  currentModelVersion: string;
  note?: string;
}

export interface NewcomerPairEvaluationSummary {
  pairNo: number;
  treatmentEntityId: string;
  controlEntityId: string;
  excluded: boolean;
  exclusionReason: string | null;
  treatmentL1Delta: number;
  controlL1Delta: number;
  netL1Did: number;
  won: boolean;
  treatmentL1T4w?: number | null;
  controlL1T4w?: number | null;
  treatmentL0Delta?: number | null;
  controlL0Delta?: number | null;
  netL0Did?: number | null;
}

export interface NewcomerStudyRecord {
  studyId: string;
  preregRef: string;
  pairs: NewcomerPairRecord[];
  pairSummaries: NewcomerPairEvaluationSummary[];
  r1Verdict: NewcomerHypothesisVerdict;
  r2Verdict: NewcomerHypothesisVerdict;
  r3Verdict: NewcomerHypothesisVerdict;
  launchpadSellEligible: boolean;
  r4ExternalNote: string;
  postHocNotes: string[];
  modelChangeSegments?: NewcomerModelChangeSegment[];
  createdAt: string;
}

export interface Newcomer8WeekScalePlan {
  pairCount: number;
  teamCount: number;
  coreQuestionCount: number;
  languageCount: number;
  engineCount: number;
  repeats: number;
  timepointCount: number;
  totalPlannedSlots: number;
  liveApiCallsExecuted: 0;
}

export interface ControlTowerRookieProofRow {
  rowId: 'R1' | 'R2' | 'R3';
  sourceSystem: 'kplacelab';
  titleKo: string;
  status: 'no_verdict' | 'pending' | 'passed' | 'hold';
  verdictLabel: string;
  sourceRef: string;
  revision: string;
  dataKind: '계산값' | '측정 안 함';
  updatedAt: string;
  owner: string;
  nextAction: string;
}

export interface NewcomerChartCandidate {
  entityId: string;
  entityName: string;
  entityType: 'group' | 'solo';
  isMinor: boolean;
  hasMinorMember: boolean;
  debutMonths: number;
  previousL0: number | null;
  currentL0: number | null;
  previousL1: number | null;
  currentL1: number | null;
  firstAppearedInRecommendations: boolean;
}

export interface NewcomerChartEntry {
  entityId: string;
  entityName: string;
  debutMonths: number;
  l0Delta: number;
  l1Delta: number;
  combinedGain: number;
  firstAppearedInRecommendations: boolean;
}

export interface NewcomerChartExcludedEntry {
  entityId: string;
  reason: string;
}

export interface NewcomerChartResult {
  cycleId: string;
  sortMetricId: 'l0_l1_co_gain';
  status: ChartLifecycleStatus;
  entries: NewcomerChartEntry[];
  excluded: NewcomerChartExcludedEntry[];
}

export class NewcomerProofError extends Error {
  readonly code = 'NEWCOMER_PROOF_INVALID';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`신인 증명 검증 실패: ${detail}`);
    this.name = 'NewcomerProofError';
  }
}

// ============================================================================
// KRWP06 · FR-KR-17 · 공동 계약 1.1 ai_perception_profile 및 질문 은행 전환
// ============================================================================

export interface AiPerceptionMetricV11 {
  metric_id: string;
  numerator: number;
  denominator: number;
  estimate: number;
  ci_low: number;
  ci_high: number;
  method: string;
}

export interface AiPerceptionStabilityV11 {
  top1_flip_rate: number;
  engine_overlap_top5: number;
  repeats: number;
}

export interface AiPerceptionMeasurementConditionV11 {
  prompt_version: string;
  search_enabled: boolean;
  observed_from: string;
  observed_to: string;
}

export interface AiPerceptionProfilePayloadV11 {
  entity_ref: string;
  ranking_kind: KaiRankingKind;
  cycle_id: string;
  parcel_set_ref: {
    parcel_set_id: string;
    revision: number;
  };
  locale: string;
  market: string;
  model_family: string;
  model_version: string;
  metrics: AiPerceptionMetricV11[];
  stability: AiPerceptionStabilityV11;
  measurement_condition: AiPerceptionMeasurementConditionV11;
  data_origin: 'measured' | 'computed';
  contains_personal_data: false;
}

export interface AiPerceptionProfileRecordV11 {
  record_id: string;
  contract_version: '1.1';
  producer: 'kplacelab';
  correlation_id: string;
  scope_id: string;
  effective_at: string;
  recorded_at: string;
  payload: AiPerceptionProfilePayloadV11;
}

export interface QuestionBankCutoverConfig {
  configKey: 'dmoment_direct_ingest';
  legacyReadOnly: boolean;
  cutoverDate: string | null;
  decisionRef: string | null;
  updatedBy: string;
  updatedAt: string;
}

export class AiPerceptionProfileSchemaError extends Error {
  readonly code = 'AI_PERCEPTION_PROFILE_SCHEMA_INVALID';
  readonly statusCode = 422;

  constructor(detail: string) {
    super(`ai_perception_profile 계약 1.1 검증 실패: ${detail}`);
    this.name = 'AiPerceptionProfileSchemaError';
  }
}

export class LegacyQuestionPathReadOnlyError extends Error {
  readonly code = 'LEGACY_QUESTION_PATH_READ_ONLY';
  readonly statusCode = 410;
  readonly reason: 'legacy_read_only' | 'cutover_date_reached';

  constructor(reason: 'legacy_read_only' | 'cutover_date_reached') {
    super(
      reason === 'cutover_date_reached'
        ? '전환일이 지나 옛 질문 반입 경로가 읽기 전용으로 닫혔습니다'
        : '옛 질문 반입 경로는 읽기 전용입니다 (BSW 필지 경로 사용)'
    );
    this.name = 'LegacyQuestionPathReadOnlyError';
    this.reason = reason;
  }
}
