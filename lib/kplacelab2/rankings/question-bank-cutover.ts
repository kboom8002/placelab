// lib/kplacelab2/rankings/question-bank-cutover.ts
// KRWP06 · FR-KR-17 · 질문 은행 전환일 설정(기본 null = 사람 결정 대기) · 옛 경로 읽기 전용 · BSW 필지 번호 매핑

import type { FanQuestionBankRow, QuestionItemV01 } from '../../fan-prior/types';
import {
  LegacyQuestionPathReadOnlyError,
  type QuestionBankCutoverConfig,
} from './types';

const DATE_ONLY_RE = /^\d{4}-\d\d-\d\d$/;

export function getQuestionBankCutoverConfig(overrides?: {
  legacyReadOnly?: boolean;
  cutoverDate?: string | null;
  decisionRef?: string | null;
  envCutoverDate?: string | undefined;
  envLegacyReadOnly?: string | undefined;
}): QuestionBankCutoverConfig {
  const rawEnvDate =
    overrides && 'envCutoverDate' in overrides
      ? overrides.envCutoverDate
      : process.env.K_AI_QUESTION_BANK_CUTOVER_DATE;
  const rawEnvRo =
    overrides && 'envLegacyReadOnly' in overrides
      ? overrides.envLegacyReadOnly
      : process.env.K_AI_LEGACY_QUESTION_PATH_READ_ONLY;

  const candidateDate =
    overrides?.cutoverDate !== undefined
      ? overrides.cutoverDate
      : rawEnvDate?.trim() || null;

  const cutoverDate = candidateDate && DATE_ONLY_RE.test(candidateDate) ? candidateDate : null;
  const legacyReadOnly =
    overrides?.legacyReadOnly !== undefined
      ? overrides.legacyReadOnly
      : rawEnvRo === 'true';

  return {
    configKey: 'dmoment_direct_ingest',
    legacyReadOnly,
    cutoverDate,
    decisionRef: overrides?.decisionRef ?? null,
    updatedBy: 'config',
    updatedAt: new Date().toISOString(),
  };
}

export function evaluateLegacyQuestionPathAccess(args: {
  method: 'GET' | 'POST';
  config: QuestionBankCutoverConfig;
  nowIso: string;
}): {
  allowed: boolean;
  mode?: 'read_only' | 'writable_until_cutover';
  reason?: 'legacy_read_only' | 'cutover_date_reached';
} {
  if (args.method === 'GET') {
    return { allowed: true, mode: 'read_only' };
  }
  if (args.config.legacyReadOnly) {
    return { allowed: false, reason: 'legacy_read_only' };
  }
  if (args.config.cutoverDate) {
    const today = args.nowIso.slice(0, 10);
    if (DATE_ONLY_RE.test(today) && today >= args.config.cutoverDate) {
      return { allowed: false, reason: 'cutover_date_reached' };
    }
  }
  return { allowed: true, mode: 'writable_until_cutover' };
}

export function assertLegacyQuestionPathWritable(args: {
  config: QuestionBankCutoverConfig;
  nowIso: string;
}): void {
  const result = evaluateLegacyQuestionPathAccess({
    method: 'POST',
    config: args.config,
    nowIso: args.nowIso,
  });
  if (!result.allowed) {
    throw new LegacyQuestionPathReadOnlyError(result.reason ?? 'legacy_read_only');
  }
}

/**
 * question_ai_perception 묶음 내보내기용:
 * BSW 필지로 들어온 질문만 선택해 question_id에 bswParcelId를 기록하고 원래 출처·빈도를 보존한다.
 * 옛 직접 반입(dmoment_direct) 질문은 합치지 않는다.
 */
export function exportBswParcelQuestionsForBundle(
  rows: readonly FanQuestionBankRow[]
): QuestionItemV01[] {
  return rows
    .filter((r) => typeof r.bswParcelId === 'string' && r.bswParcelId.trim().length > 0)
    .sort((a, b) => (a.bswParcelId as string).localeCompare(b.bswParcelId as string))
    .map((r) => ({
      question_id: (r.bswParcelId as string).trim(),
      text: r.canonicalText,
      lang: r.lang,
      kind: r.kind,
      entity_id: r.entityId,
      frequency: r.frequency,
      source: r.source,
    }));
}

export interface LegacyReadOnlyQuestionSummary {
  questionId: string;
  text: string;
  lang: string;
  kind: FanQuestionBankRow['kind'];
  entityId: string | null;
  frequency: number | null;
  source: FanQuestionBankRow['source'];
  ingestChannel: 'dmoment_direct';
  readOnly: true;
}

export function listLegacyReadOnlyQuestions(
  rows: readonly FanQuestionBankRow[]
): LegacyReadOnlyQuestionSummary[] {
  return rows
    .filter((r) => r.ingestChannel === 'dmoment_direct')
    .sort((a, b) => a.questionId.localeCompare(b.questionId))
    .map((r) => ({
      questionId: r.questionId,
      text: r.canonicalText,
      lang: r.lang,
      kind: r.kind,
      entityId: r.entityId,
      frequency: r.frequency,
      source: r.source,
      ingestChannel: 'dmoment_direct' as const,
      readOnly: true as const,
    }));
}
