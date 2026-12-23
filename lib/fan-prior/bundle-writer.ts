// lib/fan-prior/bundle-writer.ts
// FPWP01 · FR-FP-02 · FR-FP-03:
// 계약 v0.1 `question_ai_perception` 묶음 조립기 및 파일 출력기 (<bundle_kind>/<YYYYMMDD>/<bundle_id>.json + .sha256).
// ai_fan_prior는 ADR-0044 미채택 상태이므로 FPWP01에서 항상 빈 배열([])로 고정한다.

import fs from 'node:fs';
import path from 'node:path';
import {
  assertNoForbiddenOutputKeys,
  assertNoPersonaStructureKeys,
  assertNoPseudonymOrPii,
  assertNotSimulatedDataOrigin,
  computePayloadSha256,
  isFanPriorExportEnabled,
  ISO_DATETIME_RE,
} from './guards';
import {
  FanPriorFeatureDisabledError,
  FanPriorValidationError,
  type MeasurementConditionV01,
  type PerceptionProfileItemV01,
  type QuestionAiPerceptionBundle,
  type QuestionAiPerceptionPayloadV01,
  type QuestionItemV01,
} from './types';

export interface BuildQuestionAiPerceptionBundleParams {
  bundleId: string;
  projectId: string;
  objectVersion: number;
  occurredFrom: string;
  occurredTo: string;
  availableAt: string;
  measurementCondition: MeasurementConditionV01 | null;
  questions: readonly QuestionItemV01[];
  perceptionProfiles: readonly PerceptionProfileItemV01[];
  featureEnabled?: boolean;
}

export function buildQuestionAiPerceptionBundle(
  params: BuildQuestionAiPerceptionBundleParams
): QuestionAiPerceptionBundle {
  if (!isFanPriorExportEnabled(params.featureEnabled)) {
    throw new FanPriorFeatureDisabledError('fan_prior_export_enabled');
  }

  if (!params.bundleId || params.bundleId.trim().length < 8) {
    throw new FanPriorValidationError('INVALID_BUNDLE_ID', 'bundleId는 8자 이상이어야 합니다');
  }
  if (!params.projectId || !params.projectId.trim()) {
    throw new FanPriorValidationError('INVALID_PROJECT_ID', 'projectId가 필요합니다');
  }
  if (!Number.isInteger(params.objectVersion) || params.objectVersion < 1) {
    throw new FanPriorValidationError('INVALID_OBJECT_VERSION', 'objectVersion은 1 이상의 정수여야 합니다');
  }
  for (const [label, ts] of [
    ['occurredFrom', params.occurredFrom],
    ['occurredTo', params.occurredTo],
    ['availableAt', params.availableAt],
  ] as const) {
    if (!ISO_DATETIME_RE.test(ts)) {
      throw new FanPriorValidationError('INVALID_ISO_DATETIME', `${label} 형식이 ISO-8601이 아닙니다: ${ts}`);
    }
  }
  if (params.availableAt < params.occurredTo) {
    throw new FanPriorValidationError('R3_TIME_ORDER_VIOLATION', 'availableAt은 occurredTo보다 앞설 수 없습니다 (R3)');
  }
  if (params.perceptionProfiles.length > 0 && !params.measurementCondition) {
    throw new FanPriorValidationError(
      'MISSING_MEASUREMENT_CONDITION',
      'perceptionProfiles가 포함된 묶음은 measurement_condition이 필수입니다 (INV-7)'
    );
  }

  const payload: QuestionAiPerceptionPayloadV01 = {
    questions: params.questions.map((q) => ({
      question_id: q.question_id,
      text: q.text,
      lang: q.lang,
      ...(q.kind ? { kind: q.kind } : {}),
      entity_id: q.entity_id,
      frequency: q.frequency,
      source: q.source,
    })),
    perception_profiles: params.perceptionProfiles.map((p) => ({
      entity_id: p.entity_id,
      entity_type: p.entity_type,
      lang: p.lang,
      model: p.model,
      observed_at: p.observed_at,
      n_responses: p.n_responses,
      verdict6: { ...p.verdict6 },
      stability: p.stability,
      attributes: p.attributes.map((a) => ({
        key: a.key,
        value: a.value,
        support_n: a.support_n,
      })),
    })),
    // FPWP01: ADR-0044 미채택 -> ai_fan_prior 빈 배열 고정
    ai_fan_prior: [],
  };

  assertNoPseudonymOrPii(payload);
  assertNoForbiddenOutputKeys(payload);
  assertNoPersonaStructureKeys(payload);
  assertNotSimulatedDataOrigin(payload);

  const bundle: QuestionAiPerceptionBundle = {
    bundle_kind: 'question_ai_perception',
    header: {
      bundle_id: params.bundleId.trim(),
      project_id: params.projectId.trim(),
      schema_version: '0.1',
      object_version: params.objectVersion,
      produced_by: 'kplacelab',
      occurred_from: params.occurredFrom,
      occurred_to: params.occurredTo,
      available_at: params.availableAt,
      payload_sha256: computePayloadSha256(payload),
      data_origin: 'measured',
      measurement_condition: params.measurementCondition
        ? {
            model: params.measurementCondition.model,
            model_family: params.measurementCondition.model_family,
            language: params.measurementCondition.language,
            prompt_version: params.measurementCondition.prompt_version,
            search_enabled: params.measurementCondition.search_enabled,
            observed_at: params.measurementCondition.observed_at,
          }
        : null,
      population_version: null,
      pseudonym_key_version: null,
      contains_personal_data: false,
      consent_scope: ['none'],
      age_filter: 'not_applicable',
      min_cell_n: null,
    },
    payload,
  };

  assertNoPseudonymOrPii(bundle);
  return bundle;
}

export function writeBundleToExchangeDir(
  bundle: QuestionAiPerceptionBundle,
  baseDir?: string
): { bundlePath: string; shaPath: string; payloadSha256: string } {
  const rootDir = baseDir ?? process.env.PERSONA_LOOP_EXCHANGE_DIR;
  if (!rootDir || !rootDir.trim()) {
    throw new FanPriorValidationError(
      'MISSING_EXCHANGE_DIR',
      'PERSONA_LOOP_EXCHANGE_DIR 환경 변수 또는 출력 경로가 지정되지 않았습니다'
    );
  }

  const dateDir = bundle.header.available_at.slice(0, 10).replace(/-/g, '');
  const targetDir = path.join(rootDir, bundle.bundle_kind, dateDir);
  fs.mkdirSync(targetDir, { recursive: true });

  const bundlePath = path.join(targetDir, `${bundle.header.bundle_id}.json`);
  const shaPath = path.join(targetDir, `${bundle.header.bundle_id}.sha256`);

  fs.writeFileSync(bundlePath, JSON.stringify(bundle, null, 2) + '\n', 'utf8');
  fs.writeFileSync(shaPath, `${bundle.header.payload_sha256}  ${bundle.header.bundle_id}.json\n`, 'utf8');

  return {
    bundlePath,
    shaPath,
    payloadSha256: bundle.header.payload_sha256,
  };
}
