// lib/fan-prior/question-bank.ts
// FPWP01 · FR-FP-01 · FR-FP-02:
// D-MOMENT 팬 질문 묶음 반입·검증·병합(대표 문장 미개작 + 별칭 보존 + 건수 합산) 및 질문 은행 내보내기.
// v0.2 호환: ingestChannel('dmoment_direct' | 'bsw_parcel') 및 bswParcelId 열 지원.

import { createAdminClient } from '../supabase/server';
import {
  assertNoForbiddenOutputKeys,
  assertNoPersonaStructureKeys,
  assertNoPseudonymOrPii,
  assertNotPublicUnitRef,
  assertValidBcp47,
  computePayloadSha256,
  isFanPriorDmomentIngestEnabled,
} from './guards';
import {
  FanPriorFeatureDisabledError,
  FanPriorFirewallError,
  FanPriorValidationError,
  type BswParcelQuestionInput,
  type FanQuestionBankRow,
  type FanQuestionIngestChannel,
  type FanQuestionKind,
  type FanQuestionSource,
  type QuestionIngestLogRow,
  type QuestionItemV01,
} from './types';

const VALID_KINDS = new Set<FanQuestionKind>([
  'intro',
  'official',
  'recent',
  'photo',
  'rumor',
  'voice',
]);
const VALID_SOURCES = new Set<FanQuestionSource>([
  'kplacelab_probe',
  'dmoment_starpage',
  'dmoment_zero_result',
  'editor',
]);

export function normalizeQuestionKey(
  text: string,
  lang: string,
  entityId: string | null,
  kind: FanQuestionKind
): string {
  const collapsed = text
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[?.!？！。]+$/g, '')
    .trim();
  return `${lang.trim()}::${entityId ?? '_none'}::${kind}::${collapsed}`;
}

export interface FanQuestionBankStore {
  getByLangAndKey(lang: string, normalizedKey: string): Promise<FanQuestionBankRow | null>;
  upsertRow(row: FanQuestionBankRow): Promise<void>;
  listAll(): Promise<FanQuestionBankRow[]>;
  getIngestLog(bundleId: string): Promise<QuestionIngestLogRow | null>;
  recordIngestLog(log: QuestionIngestLogRow): Promise<void>;
}

export function createInMemoryQuestionBankStore(): FanQuestionBankStore {
  const rowsById = new Map<string, FanQuestionBankRow>();
  const idByLangKey = new Map<string, string>();
  const logsByBundle = new Map<string, QuestionIngestLogRow>();

  return {
    async getByLangAndKey(lang, normalizedKey) {
      const id = idByLangKey.get(`${lang}::${normalizedKey}`);
      return id ? structuredClone(rowsById.get(id) ?? null) : null;
    },
    async upsertRow(row) {
      rowsById.set(row.questionId, structuredClone(row));
      idByLangKey.set(`${row.lang}::${row.normalizedKey}`, row.questionId);
    },
    async listAll() {
      return Array.from(rowsById.values())
        .map((r) => structuredClone(r))
        .sort((a, b) => a.questionId.localeCompare(b.questionId));
    },
    async getIngestLog(bundleId) {
      return structuredClone(logsByBundle.get(bundleId) ?? null);
    },
    async recordIngestLog(log) {
      logsByBundle.set(log.bundleId, structuredClone(log));
    },
  };
}

export function createSupabaseQuestionBankStore(): FanQuestionBankStore {
  return {
    async getByLangAndKey(lang, normalizedKey) {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('fp_question_bank')
        .select('*')
        .eq('lang', lang)
        .eq('normalized_key', normalizedKey)
        .maybeSingle();
      if (error || !data) return null;
      return {
        questionId: String(data.question_id),
        normalizedKey: String(data.normalized_key),
        canonicalText: String(data.canonical_text),
        aliases: Array.isArray(data.aliases) ? data.aliases.map(String) : [],
        lang: String(data.lang),
        kind: data.kind as FanQuestionKind,
        entityId: data.entity_id ? String(data.entity_id) : null,
        frequency: data.frequency === null || data.frequency === undefined ? null : Number(data.frequency),
        source: data.source as FanQuestionSource,
        ingestChannel: data.ingest_channel as FanQuestionIngestChannel,
        bswParcelId: data.bsw_parcel_id ? String(data.bsw_parcel_id) : null,
        excludedFromElicitationAndPublic: data.kind === 'rumor',
        createdAt: String(data.created_at),
        updatedAt: String(data.updated_at),
      };
    },
    async upsertRow(row) {
      const admin = createAdminClient();
      const { error } = await admin.from('fp_question_bank').upsert({
        question_id: row.questionId,
        normalized_key: row.normalizedKey,
        canonical_text: row.canonicalText,
        aliases: row.aliases,
        lang: row.lang,
        kind: row.kind,
        entity_id: row.entityId,
        frequency: row.frequency,
        source: row.source,
        ingest_channel: row.ingestChannel,
        bsw_parcel_id: row.bswParcelId,
        updated_at: row.updatedAt,
      });
      if (error) {
        throw new Error(`fp_question_bank upsert failed: ${error.message}`);
      }
    },
    async listAll() {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('fp_question_bank')
        .select('*')
        .order('question_id', { ascending: true });
      if (error || !data) return [];
      return data.map((d) => ({
        questionId: String(d.question_id),
        normalizedKey: String(d.normalized_key),
        canonicalText: String(d.canonical_text),
        aliases: Array.isArray(d.aliases) ? d.aliases.map(String) : [],
        lang: String(d.lang),
        kind: d.kind as FanQuestionKind,
        entityId: d.entity_id ? String(d.entity_id) : null,
        frequency: d.frequency === null || d.frequency === undefined ? null : Number(d.frequency),
        source: d.source as FanQuestionSource,
        ingestChannel: d.ingest_channel as FanQuestionIngestChannel,
        bswParcelId: d.bsw_parcel_id ? String(d.bsw_parcel_id) : null,
        excludedFromElicitationAndPublic: d.kind === 'rumor',
        createdAt: String(d.created_at),
        updatedAt: String(d.updated_at),
      }));
    },
    async getIngestLog(bundleId) {
      const admin = createAdminClient();
      const { data, error } = await admin
        .from('fp_question_ingest_log')
        .select('*')
        .eq('bundle_id', bundleId)
        .maybeSingle();
      if (error || !data) return null;
      return {
        bundleId: String(data.bundle_id),
        payloadSha256: String(data.payload_sha256),
        objectVersion: Number(data.object_version),
        acceptedCount: Number(data.accepted_count),
        mergedCount: Number(data.merged_count),
        status: data.status as 'accepted' | 'rejected',
        ingestedAt: String(data.ingested_at),
      };
    },
    async recordIngestLog(log) {
      const admin = createAdminClient();
      const { error } = await admin.from('fp_question_ingest_log').insert({
        bundle_id: log.bundleId,
        payload_sha256: log.payloadSha256,
        object_version: log.objectVersion,
        accepted_count: log.acceptedCount,
        merged_count: log.mergedCount,
        status: log.status,
        ingested_at: log.ingestedAt,
      });
      if (error) {
        throw new Error(`fp_question_ingest_log insert failed: ${error.message}`);
      }
    },
  };
}

export interface IngestDmomentQuestionsOptions {
  featureEnabled?: boolean;
  minFrequency?: number;
  nowIso?: string;
  cutoverDate?: string | null;
}

export async function validateAndIngestDmomentQuestions(
  rawBundle: unknown,
  store: FanQuestionBankStore,
  options?: IngestDmomentQuestionsOptions
): Promise<{
  bundleId: string;
  acceptedCount: number;
  insertedCount: number;
  mergedCount: number;
  idempotentReplay: boolean;
}> {
  if (!isFanPriorDmomentIngestEnabled(options?.featureEnabled)) {
    throw new FanPriorFeatureDisabledError('fan_prior_dmoment_ingest_enabled');
  }

  // FR-FP-12: 전환일 이후 D-MOMENT 직접 반입 거부 (410)
  const checkNowIso = options?.nowIso ?? new Date().toISOString();
  const cutoverDate = options?.cutoverDate?.trim() || null;
  if (cutoverDate && /^\d{4}-\d{2}-\d{2}$/.test(cutoverDate) && checkNowIso.slice(0, 10) >= cutoverDate) {
    throw new FanPriorFirewallError(
      'DMOMENT_DIRECT_INGEST_CLOSED_AFTER_CUTOVER',
      `전환일(${cutoverDate}) 이후 D-MOMENT 직접 질문 반입은 닫혔습니다 (FR-FP-12)`,
      410
    );
  }

  if (!rawBundle || typeof rawBundle !== 'object') {
    throw new FanPriorValidationError('INVALID_BUNDLE', '유효한 JSON 객체 묶음이 아닙니다');
  }

  // R2 개인정보·식별자 및 pk_* 가명 키 차단 (가장 먼저 수행)
  assertNoPseudonymOrPii(rawBundle);

  const bundle = rawBundle as Record<string, unknown>;
  if (bundle.bundle_kind !== 'question_ai_perception') {
    throw new FanPriorValidationError(
      'INVALID_BUNDLE_KIND',
      `bundle_kind는 question_ai_perception 이어야 합니다 (수신: ${String(bundle.bundle_kind)})`
    );
  }

  const header = bundle.header as Record<string, unknown> | undefined;
  const payload = bundle.payload as Record<string, unknown> | undefined;
  if (!header || !payload) {
    throw new FanPriorValidationError('MISSING_HEADER_OR_PAYLOAD', 'header 또는 payload가 누락되었습니다');
  }

  if (header.contains_personal_data !== false) {
    throw new FanPriorFirewallError(
      'PERSONAL_DATA_NOT_ALLOWED',
      '팬 질문 반입 묶음은 contains_personal_data=false 이어야 합니다'
    );
  }

  const bundleId = String(header.bundle_id ?? '').trim();
  const objectVersion = Number(header.object_version ?? 0);
  const availableAt = String(header.available_at ?? '');
  const occurredTo = String(header.occurred_to ?? '');
  if (!bundleId || bundleId.length < 8 || !Number.isInteger(objectVersion) || objectVersion < 1) {
    throw new FanPriorValidationError('INVALID_HEADER_FIELDS', 'bundle_id 또는 object_version이 유효하지 않습니다');
  }
  if (availableAt && occurredTo && availableAt < occurredTo) {
    throw new FanPriorValidationError('R3_TIME_ORDER_VIOLATION', 'available_at이 occurred_to보다 앞섭니다 (R3)');
  }

  // R1 내용 해시 검증
  const expectedHash = computePayloadSha256(payload);
  if (header.payload_sha256 !== expectedHash) {
    throw new FanPriorValidationError(
      'R1_PAYLOAD_HASH_MISMATCH',
      `payload_sha256 불일치 (기대: ${expectedHash})`
    );
  }

  assertNoForbiddenOutputKeys(payload);

  // 멱등성 체크
  const existingLog = await store.getIngestLog(bundleId);
  if (existingLog) {
    if (existingLog.payloadSha256 !== expectedHash) {
      throw new FanPriorValidationError(
        'BUNDLE_ID_HASH_CONFLICT',
        `동일 bundle_id(${bundleId})에 서로 다른 payload_sha256이 수신되었습니다`,
        409
      );
    }
    return {
      bundleId,
      acceptedCount: existingLog.acceptedCount,
      insertedCount: 0,
      mergedCount: existingLog.mergedCount,
      idempotentReplay: true,
    };
  }

  const questions = payload.questions;
  if (!Array.isArray(questions)) {
    throw new FanPriorValidationError('INVALID_QUESTIONS_ARRAY', 'payload.questions는 배열이어야 합니다');
  }

  const minFrequency = options?.minFrequency ?? 1;
  const nowIso = options?.nowIso ?? new Date().toISOString();
  let insertedCount = 0;
  let mergedCount = 0;

  for (const rawQ of questions) {
    if (!rawQ || typeof rawQ !== 'object') {
      throw new FanPriorValidationError('INVALID_QUESTION_ITEM', '질문 항목이 객체가 아닙니다');
    }
    const q = rawQ as Record<string, unknown>;
    const questionId = String(q.question_id ?? '').trim();
    const text = String(q.text ?? '');
    const lang = String(q.lang ?? '').trim();
    const kind = String(q.kind ?? 'intro') as FanQuestionKind;
    const source = String(q.source ?? '') as FanQuestionSource;
    const entityId = q.entity_id === null || q.entity_id === undefined ? null : String(q.entity_id).trim();
    const frequency = q.frequency === null || q.frequency === undefined ? null : Number(q.frequency);

    if (!questionId || !text.trim()) {
      throw new FanPriorValidationError('MISSING_QUESTION_FIELDS', 'question_id와 text는 필수입니다');
    }
    assertValidBcp47(lang);
    if (!VALID_KINDS.has(kind)) {
      throw new FanPriorValidationError('INVALID_QUESTION_KIND', `허용되지 않는 질문 종류: ${kind}`);
    }
    if (!VALID_SOURCES.has(source)) {
      throw new FanPriorValidationError('INVALID_QUESTION_SOURCE', `허용되지 않는 질문 출처: ${source}`);
    }
    assertNotPublicUnitRef(entityId);

    if (frequency !== null) {
      if (!Number.isInteger(frequency) || frequency < minFrequency) {
        throw new FanPriorValidationError(
          'INVALID_QUESTION_FREQUENCY',
          `질문(${questionId}) 건수(${frequency})가 최소 기준(${minFrequency}) 미만입니다`
        );
      }
    }

    const normalizedKey = normalizeQuestionKey(text, lang, entityId, kind);
    const existing = await store.getByLangAndKey(lang, normalizedKey);
    if (existing) {
      // 대표 문장(canonicalText)은 절대 고쳐 쓰지 않고, 다른 표기는 aliases에 보존한다
      const aliases = [...existing.aliases];
      if (text !== existing.canonicalText && !aliases.includes(text)) {
        aliases.push(text);
      }
      const nextFreq =
        frequency === null
          ? existing.frequency
          : existing.frequency === null
            ? frequency
            : existing.frequency + frequency;

      await store.upsertRow({
        ...existing,
        aliases,
        frequency: nextFreq,
        updatedAt: nowIso,
      });
      mergedCount += 1;
    } else {
      await store.upsertRow({
        questionId,
        normalizedKey,
        canonicalText: text,
        aliases: [],
        lang,
        kind,
        entityId,
        frequency,
        source,
        ingestChannel: 'dmoment_direct',
        bswParcelId: null,
        excludedFromElicitationAndPublic: kind === 'rumor',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      insertedCount += 1;
    }
  }

  await store.recordIngestLog({
    bundleId,
    payloadSha256: expectedHash,
    objectVersion,
    acceptedCount: questions.length,
    mergedCount,
    status: 'accepted',
    ingestedAt: nowIso,
  });

  return {
    bundleId,
    acceptedCount: questions.length,
    insertedCount,
    mergedCount,
    idempotentReplay: false,
  };
}

export interface FrozenQuestionInput {
  questionId: string;
  text: string;
  lang: string;
  kind: FanQuestionKind;
  entityId: string | null;
  source?: 'kplacelab_probe' | 'editor';
  ingestChannel?: FanQuestionIngestChannel;
  bswParcelId?: string | null;
}

export async function addKPlaceLabFrozenQuestions(
  questions: readonly FrozenQuestionInput[],
  store: FanQuestionBankStore,
  nowIso = new Date().toISOString()
): Promise<{ inserted: number; merged: number }> {
  let inserted = 0;
  let merged = 0;

  for (const q of questions) {
    assertNoPseudonymOrPii(q);
    assertValidBcp47(q.lang);
    assertNotPublicUnitRef(q.entityId);
    if (!VALID_KINDS.has(q.kind)) {
      throw new FanPriorValidationError('INVALID_QUESTION_KIND', `허용되지 않는 질문 종류: ${q.kind}`);
    }
    const normalizedKey = normalizeQuestionKey(q.text, q.lang, q.entityId, q.kind);
    const existing = await store.getByLangAndKey(q.lang, normalizedKey);
    if (existing) {
      const aliases = [...existing.aliases];
      if (q.text !== existing.canonicalText && !aliases.includes(q.text)) {
        aliases.push(q.text);
      }
      await store.upsertRow({
        ...existing,
        aliases,
        bswParcelId: existing.bswParcelId ?? q.bswParcelId ?? null,
        updatedAt: nowIso,
      });
      merged += 1;
    } else {
      await store.upsertRow({
        questionId: q.questionId,
        normalizedKey,
        canonicalText: q.text,
        aliases: [],
        lang: q.lang,
        kind: q.kind,
        entityId: q.entityId,
        frequency: null, // kplacelab 단독 질문은 frequency=null
        source: q.source ?? 'kplacelab_probe',
        ingestChannel: q.ingestChannel ?? 'kplacelab_probe',
        bswParcelId: q.bswParcelId ?? null,
        excludedFromElicitationAndPublic: q.kind === 'rumor',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      inserted += 1;
    }
  }

  return { inserted, merged };
}

/**
 * 계약 v0.1 스키마(additionalProperties: false)에 맞춰 내부 컬럼(aliases, ingestChannel 등)을 제거해 직렬화.
 */
export function exportQuestionBankForBundle(rows: readonly FanQuestionBankRow[]): QuestionItemV01[] {
  return [...rows]
    .sort((a, b) => a.questionId.localeCompare(b.questionId))
    .map((r) => ({
      question_id: r.questionId,
      text: r.canonicalText,
      lang: r.lang,
      kind: r.kind,
      entity_id: r.entityId,
      frequency: r.frequency,
      source: r.source,
    }));
}

/**
 * FR-FP-12 (v0.2): BSW 필지 번호로 들어온 질문만 적재한다.
 */
export async function ingestBswParcelQuestions(
  questions: readonly BswParcelQuestionInput[],
  store: FanQuestionBankStore,
  nowIso = new Date().toISOString()
): Promise<{ inserted: number; merged: number }> {
  let inserted = 0;
  let merged = 0;

  for (const q of questions) {
    assertNoPseudonymOrPii(q);
    assertNoPersonaStructureKeys(q);
    assertValidBcp47(q.lang);
    assertNotPublicUnitRef(q.entityId);

    const parcelId = q.bswParcelId?.trim();
    if (!parcelId) {
      throw new FanPriorValidationError('MISSING_BSW_PARCEL_ID', 'BSW 필지 번호(bswParcelId)가 필요합니다');
    }
    if (!VALID_KINDS.has(q.kind)) {
      throw new FanPriorValidationError('INVALID_QUESTION_KIND', `허용되지 않는 질문 종류: ${q.kind}`);
    }
    if (!VALID_SOURCES.has(q.source)) {
      throw new FanPriorValidationError('INVALID_QUESTION_SOURCE', `허용되지 않는 질문 출처: ${q.source}`);
    }
    if (!q.text.trim()) {
      throw new FanPriorValidationError('MISSING_QUESTION_FIELDS', '질문 문장이 비어 있습니다');
    }

    const normalizedKey = normalizeQuestionKey(q.text, q.lang, q.entityId, q.kind);
    const existing = await store.getByLangAndKey(q.lang, normalizedKey);
    if (existing) {
      const aliases = [...existing.aliases];
      if (q.text !== existing.canonicalText && !aliases.includes(q.text)) {
        aliases.push(q.text);
      }
      const nextFreq =
        q.frequency === null
          ? existing.frequency
          : existing.frequency === null
            ? q.frequency
            : existing.frequency + q.frequency;
      await store.upsertRow({
        ...existing,
        aliases,
        frequency: nextFreq,
        ingestChannel: 'bsw_parcel',
        bswParcelId: parcelId,
        updatedAt: nowIso,
      });
      merged += 1;
    } else {
      await store.upsertRow({
        questionId: parcelId,
        normalizedKey,
        canonicalText: q.text,
        aliases: [],
        lang: q.lang,
        kind: q.kind,
        entityId: q.entityId,
        frequency: q.frequency,
        source: q.source,
        ingestChannel: 'bsw_parcel',
        bswParcelId: parcelId,
        excludedFromElicitationAndPublic: q.kind === 'rumor',
        createdAt: nowIso,
        updatedAt: nowIso,
      });
      inserted += 1;
    }
  }

  return { inserted, merged };
}

/**
 * FR-FP-12 (v0.2): BSW 필지 번호가 있는 질문만 내보내며 question_id에 bswParcelId를 적는다.
 * 옛 dmoment_direct 행은 읽기 전용으로 남기고 새 묶음에 합치지 않는다.
 */
export function exportQuestionBankV02(rows: readonly FanQuestionBankRow[]): QuestionItemV01[] {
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
