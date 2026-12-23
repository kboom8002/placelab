// lib/kplacelab2/rankings/contract-v1-1-adapter.ts
// KRWP01 · KR-04 · KR-08 · 공동 계약 1.1 수신 어댑터:
//  - 소비자 허용 목록 (ranking_parcel_set / ai_entity_persona / approval_token 허용)
//  - fan_aggregate / order_experiment / fan_question_demand 업무 저장 전 consumer_not_allowed 거부
//  - ranking_parcel_set 엄격 스키마 검증 (additionalProperties: false -> customer_id 등 거부)
//  - 동일 (parcel_set_id, revision) 다른 freeze_sha256 충돌 격리 (두 지문 모두 보존)

import crypto from 'node:crypto';
import { z } from 'zod';
import { assertRankingScopeBoundary } from './scope-guard';
import type { RankingLedgerStore } from './store';
import {
  ConsumerNotAllowedError,
  FreezeConflictError,
  ParcelSetSchemaError,
  type RankingParcelSetRecord,
} from './types';

export const ALLOWED_CONSUMERS_FOR_KPLACELAB = new Set<string>([
  'ranking_parcel_set',
  'ai_entity_persona',
  'approval_token',
]);

const ISO_DT_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
const HEX64_RE = /^[a-f0-9]{64}$/;
const CYCLE_ID_RE = /^\d{4}-\d\d(-[a-z0-9]+)?$/;
const CHART_ID_RE = /^(AV(0[1-9]|1[0-2])|KB-[A-Z0-9-]+|KP-[A-Z0-9-]+)$/;

const RankingParcelItemSchema = z
  .object({
    parcel_id: z.string().min(1).max(160),
    parcel_revision: z.number().int().min(1),
    chart_id: z.string().regex(CHART_ID_RE),
    locale: z.string().min(1).max(160),
    market: z.string().min(1).max(160),
    question_fingerprint: z.string().regex(HEX64_RE),
  })
  .strict();

const RankingParcelSetPayloadSchema = z
  .object({
    ranking_kind: z.enum(['kpop', 'kbeauty', 'kpoi']),
    cycle_id: z.string().regex(CYCLE_ID_RE),
    parcel_set_id: z.string().min(1).max(160),
    revision: z.number().int().min(1),
    parcels: z.array(RankingParcelItemSchema).min(1),
    panel_fingerprint: z.string().regex(HEX64_RE),
    freeze_sha256: z.string().regex(HEX64_RE),
    frozen_at: z.string().regex(ISO_DT_RE),
    prereg_ref: z.string().min(1).max(160),
    minors_policy: z.literal('group_only'),
    contains_personal_data: z.literal(false),
  })
  .strict();

export const RankingParcelSetRecordSchema = z
  .object({
    record_id: z.string().min(1).max(160),
    contract_version: z.literal('1.1'),
    producer: z.literal('bsw'),
    correlation_id: z.string().min(1).max(160),
    scope_id: z.string().min(1).max(160),
    effective_at: z.string().regex(ISO_DT_RE),
    recorded_at: z.string().regex(ISO_DT_RE),
    payload: RankingParcelSetPayloadSchema,
  })
  .strict();

export function isRecordAllowedForKplacelab(recordKind: string): boolean {
  return ALLOWED_CONSUMERS_FOR_KPLACELAB.has(recordKind);
}

export interface ReceiveSharedContractParams {
  recordKind: string;
  record: unknown;
  requestId: string;
  producer?: string;
  store: RankingLedgerStore;
  /** 외부 서명 규격 확정 시 주입하는 검증 훅 (기본 미설정) */
  verifySignature?: (raw: unknown) => boolean;
  nowIso?: string;
}

export async function receiveSharedContractV11Record(
  params: ReceiveSharedContractParams
): Promise<{
  outcome: 'created' | 'replayed' | 'accepted_private_only';
  recordKind: string;
  record?: RankingParcelSetRecord;
}> {
  const nowIso = params.nowIso ?? new Date().toISOString();

  // 1) 소비자 허용 목록 우선 검사 (업무 저장 전 거부, payload 비저장)
  if (!isRecordAllowedForKplacelab(params.recordKind)) {
    await params.store.recordRejection({
      rejectionId: `rej_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      requestId: params.requestId,
      recordKind: params.recordKind,
      producer: params.producer ?? 'unknown',
      rejectionCode: 'consumer_not_allowed',
      rejectedAt: nowIso,
    });
    throw new ConsumerNotAllowedError(params.recordKind);
  }

  // 2) ranking_parcel_set 처리
  if (params.recordKind === 'ranking_parcel_set') {
    if (params.verifySignature && !params.verifySignature(params.record)) {
      throw new ParcelSetSchemaError('signature verification failed');
    }

    const parsedResult = RankingParcelSetRecordSchema.safeParse(params.record);
    if (!parsedResult.success) {
      const detail = parsedResult.error.issues
        .map((i) => `${i.path.join('.') || 'root'}: ${i.message}`)
        .join('; ');
      throw new ParcelSetSchemaError(detail);
    }

    const parsed = parsedResult.data as RankingParcelSetRecord;
    assertRankingScopeBoundary({
      rankingKind: parsed.payload.ranking_kind,
      scopeId: parsed.scope_id,
    });

    const existing = await params.store.getParcelSet(
      parsed.payload.parcel_set_id,
      parsed.payload.revision
    );
    if (existing) {
      if (existing.payload.freeze_sha256 !== parsed.payload.freeze_sha256) {
        await params.store.recordFreezeConflict({
          conflictId: `cnf_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
          parcelSetId: parsed.payload.parcel_set_id,
          revision: parsed.payload.revision,
          existingFreezeSha256: existing.payload.freeze_sha256,
          incomingFreezeSha256: parsed.payload.freeze_sha256,
          incomingRecordId: parsed.record_id,
          detectedAt: nowIso,
        });
        throw new FreezeConflictError(
          parsed.payload.parcel_set_id,
          parsed.payload.revision,
          existing.payload.freeze_sha256,
          parsed.payload.freeze_sha256
        );
      }
      return { outcome: 'replayed', recordKind: params.recordKind, record: existing };
    }

    await params.store.saveParcelSet(parsed);
    return { outcome: 'created', recordKind: params.recordKind, record: parsed };
  }

  // 3) ai_entity_persona 및 approval_token 은 공개 순위 입력과 분리된 전용 경로에서만 수용
  return { outcome: 'accepted_private_only', recordKind: params.recordKind };
}
