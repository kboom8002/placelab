// lib/kplacelab2/rankings/approval-gate.ts
// KRWP03 · FR-KR-07, FR-KR-09 · 공동 계약 1.1 approval_token 검증·소진 및 C07 측정 역할 고객 조회 차단

import crypto from 'node:crypto';
import type { AppRole } from '@/lib/auth/roles';
import { validateOpsEventV11 } from './stability-gate';
import type { RankingLedgerStore } from './store';
import {
  ApprovalTokenError,
  CustomerReadForbiddenError,
  type ApprovalTokenApproverRole,
  type ApprovalTokenDecisionKind,
  type ApprovalTokenRecord,
  type ApprovalTokenTargetSystem,
  type ControlTowerPublicKeyDescriptor,
  type ControlTowerPublicKeyInput,
  type OpsEventV11Record,
} from './types';

const ISO_DATETIME_RE = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
const HEX64_RE = /^[a-f0-9]{64}$/;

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
  'token_id',
  'decision_kind',
  'target_system',
  'target_refs',
  'conditions',
  'approvers',
  'decided_at',
  'not_before',
  'expires_at',
  'signature_key_ref',
  'contains_personal_data',
]);

const CONDITION_KEYS = new Set([
  'legal_check',
  'min_cell_n',
  'age_filter',
  'paying_customer_count',
  'prenotice_recorded',
  'gate_table_ref',
]);

const ALLOWED_DECISION_KINDS = new Set<ApprovalTokenDecisionKind>([
  'publish_chart',
  'pass_gate',
  'export_aggregate',
  'release_persona_external',
]);

const ALLOWED_ROLES = new Set<ApprovalTokenApproverRole>([
  'exec',
  'question_editor',
  'measurement_lead',
  'analyst',
  'independent_reader',
  'publication_desk',
  'sales_cs',
  'legal_reviewer',
  'persona_researcher',
  'dm_editor',
  'dm_data_lead',
  'auditor',
]);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function isNonEmptyStr(v: unknown, maxLen = 160): v is string {
  return typeof v === 'string' && v.length >= 1 && v.length <= maxLen;
}

function assertRolePair(
  kind: ApprovalTokenDecisionKind,
  roles: readonly ApprovalTokenApproverRole[]
): void {
  const set = new Set(roles);
  if (kind === 'publish_chart') {
    const hasDesk = set.has('publication_desk');
    const hasMeasure = set.has('measurement_lead') || set.has('analyst');
    if (!(hasDesk && hasMeasure)) {
      throw new ApprovalTokenError(
        'invalid_approver_role',
        'publish_chart 승인자는 publication_desk 와 measurement_lead(또는 analyst) 조합이어야 합니다'
      );
    }
    return;
  }
  if (kind === 'export_aggregate') {
    if (!(set.has('dm_data_lead') && set.has('legal_reviewer'))) {
      throw new ApprovalTokenError(
        'invalid_approver_role',
        'export_aggregate 승인자는 dm_data_lead 와 legal_reviewer 조합이어야 합니다'
      );
    }
    return;
  }
  if (kind === 'release_persona_external') {
    if (!(set.has('persona_researcher') && set.has('exec'))) {
      throw new ApprovalTokenError(
        'invalid_approver_role',
        'release_persona_external 승인자는 persona_researcher 와 exec 조합이어야 합니다'
      );
    }
    return;
  }
  if (kind === 'pass_gate') {
    if (!set.has('exec') || set.has('sales_cs')) {
      throw new ApprovalTokenError(
        'invalid_approver_role',
        'pass_gate 승인자에는 exec 가 포함되어야 하며 sales_cs 는 참여할 수 없습니다'
      );
    }
  }
}

export function validateApprovalTokenV11(input: unknown): ApprovalTokenRecord {
  if (!isPlainObject(input)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', '객체 형식이 아닙니다');
  }
  for (const key of Object.keys(input)) {
    if (!TOP_LEVEL_KEYS.has(key)) {
      throw new ApprovalTokenError('approval_token_schema_invalid', `허용되지 않은 필드: ${key}`);
    }
  }
  if (!isNonEmptyStr(input.record_id)) throw new ApprovalTokenError('approval_token_schema_invalid', 'record_id 오류');
  if (input.contract_version !== '1.1') {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'contract_version 은 1.1 이어야 합니다');
  }
  if (input.producer !== 'control-tower') {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'producer 는 control-tower 여야 합니다');
  }
  if (!isNonEmptyStr(input.correlation_id)) throw new ApprovalTokenError('approval_token_schema_invalid', 'correlation_id 오류');
  if (!isNonEmptyStr(input.scope_id)) throw new ApprovalTokenError('approval_token_schema_invalid', 'scope_id 오류');
  if (typeof input.effective_at !== 'string' || !ISO_DATETIME_RE.test(input.effective_at)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'effective_at 형식 오류');
  }
  if (typeof input.recorded_at !== 'string' || !ISO_DATETIME_RE.test(input.recorded_at)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'recorded_at 형식 오류');
  }

  if (!isPlainObject(input.payload)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'payload 누락');
  }
  const p = input.payload;
  for (const key of Object.keys(p)) {
    if (!PAYLOAD_KEYS.has(key)) {
      throw new ApprovalTokenError('approval_token_schema_invalid', `허용되지 않은 payload 필드: ${key}`);
    }
  }

  if (!isNonEmptyStr(p.token_id)) throw new ApprovalTokenError('approval_token_schema_invalid', 'token_id 오류');
  if (typeof p.decision_kind !== 'string' || !ALLOWED_DECISION_KINDS.has(p.decision_kind as ApprovalTokenDecisionKind)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'decision_kind 오류');
  }
  const decisionKind = p.decision_kind as ApprovalTokenDecisionKind;

  if (!['kplacelab', 'd-moment', 'bsw', 'personalab'].includes(String(p.target_system))) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'target_system 오류');
  }
  if (!Array.isArray(p.target_refs) || p.target_refs.length < 1) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'target_refs 오류');
  }
  for (const ref of p.target_refs) {
    if (!isPlainObject(ref) || Object.keys(ref).some((k) => k !== 'ref' && k !== 'sha256')) {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'target_refs 항목 형식 오류');
    }
    if (!isNonEmptyStr(ref.ref) || typeof ref.sha256 !== 'string' || !HEX64_RE.test(ref.sha256)) {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'target_refs ref/sha256 오류');
    }
  }

  if (!isPlainObject(p.conditions)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'conditions 누락');
  }
  for (const key of Object.keys(p.conditions)) {
    if (!CONDITION_KEYS.has(key)) {
      throw new ApprovalTokenError('approval_token_schema_invalid', `허용되지 않은 condition 필드: ${key}`);
    }
  }

  if (!Array.isArray(p.approvers) || p.approvers.length !== 2) {
    throw new ApprovalTokenError('approval_token_schema_invalid', '승인자는 정확히 2명이어야 합니다');
  }
  const staffRefs = new Set<string>();
  const roles: ApprovalTokenApproverRole[] = [];
  for (const ap of p.approvers) {
    if (!isPlainObject(ap) || Object.keys(ap).some((k) => k !== 'role' && k !== 'staff_ref')) {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'approvers 항목 형식 오류');
    }
    if (typeof ap.role !== 'string' || !ALLOWED_ROLES.has(ap.role as ApprovalTokenApproverRole)) {
      throw new ApprovalTokenError('invalid_approver_role', '알 수 없는 승인자 역할');
    }
    if (!isNonEmptyStr(ap.staff_ref)) {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'staff_ref 오류');
    }
    if (staffRefs.has(ap.staff_ref)) {
      throw new ApprovalTokenError('duplicate_approver_staff_ref', '같은 사람이 두 번 승인할 수 없습니다');
    }
    staffRefs.add(ap.staff_ref);
    roles.push(ap.role as ApprovalTokenApproverRole);
  }

  assertRolePair(decisionKind, roles);

  if (decisionKind === 'publish_chart') {
    if (p.conditions.legal_check !== true) {
      throw new ApprovalTokenError('legal_check_missing', 'publish_chart 는 법무 확인이 필수입니다');
    }
    if (p.conditions.prenotice_recorded !== true) {
      throw new ApprovalTokenError('prenotice_not_recorded', 'publish_chart 는 사전 통지 기록이 필수입니다');
    }
    if (
      typeof p.conditions.paying_customer_count !== 'number' ||
      !Number.isInteger(p.conditions.paying_customer_count) ||
      p.conditions.paying_customer_count < 0
    ) {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'paying_customer_count 는 0 이상 정수여야 합니다');
    }
  } else if (decisionKind === 'export_aggregate') {
    if (p.conditions.legal_check !== true) {
      throw new ApprovalTokenError('legal_check_missing', 'export_aggregate 는 법무 확인이 필수입니다');
    }
    if (typeof p.conditions.min_cell_n !== 'number' || p.conditions.min_cell_n < 30) {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'min_cell_n 은 30 이상이어야 합니다');
    }
    if (p.conditions.age_filter !== 'logged_in_14plus') {
      throw new ApprovalTokenError('approval_token_schema_invalid', 'age_filter 는 logged_in_14plus 여야 합니다');
    }
  }

  for (const dtField of ['decided_at', 'not_before', 'expires_at'] as const) {
    if (typeof p[dtField] !== 'string' || !ISO_DATETIME_RE.test(p[dtField] as string)) {
      throw new ApprovalTokenError('approval_token_schema_invalid', `${dtField} 형식 오류`);
    }
  }
  if (!isNonEmptyStr(p.signature_key_ref)) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'signature_key_ref 누락');
  }
  if (p.contains_personal_data !== false) {
    throw new ApprovalTokenError('approval_token_schema_invalid', 'contains_personal_data 는 false 여야 합니다');
  }

  return input as unknown as ApprovalTokenRecord;
}

function buildTokenEvent(args: {
  eventType: 'approval.used' | 'guardrail.violation';
  severity: 'info' | 'block';
  messageCode: string;
  correlationId: string;
  scopeId: string;
  subjectRef: string;
  occurredAt: string;
}): OpsEventV11Record {
  return validateOpsEventV11({
    record_id: `kpl-ev-${crypto.randomBytes(6).toString('hex')}`,
    contract_version: '1.1',
    producer: 'kplacelab',
    correlation_id: args.correlationId,
    scope_id: args.scopeId,
    effective_at: args.occurredAt,
    recorded_at: args.occurredAt,
    payload: {
      event_type: args.eventType,
      severity: args.severity,
      subject_refs: [args.subjectRef],
      message_code: args.messageCode,
      occurred_at: args.occurredAt,
      contains_personal_data: false,
    },
  });
}

export type ApprovalSignatureVerifier = (token: ApprovalTokenRecord) => boolean;

const BASE64_STRICT_RE = /^[A-Za-z0-9+/]*={0,2}$/;

/**
 * 관제 S36(control-tower/lib/approvals/signing.ts)과 바이트 단위로 일치하는 정준 JSON 직렬화.
 */
export function canonicalizeApprovalTokenJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeApprovalTokenJson(item)).join(',')}]`;
  }
  const pairs = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${pairs.map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeApprovalTokenJson(v)}`).join(',')}}`;
}

function normalizeAndValidateEd25519PublicKeyPem(rawPem: string, keyRef: string): string {
  const normalized = rawPem.replace(/\\n/g, '\n').trim();
  if (!normalized) {
    throw new ApprovalTokenError('approval_public_key_invalid', `공개 키(${keyRef}) PEM 이 비어 있습니다`);
  }
  if (/PRIVATE KEY/i.test(normalized)) {
    throw new ApprovalTokenError(
      'approval_public_key_invalid',
      `개인 키는 kplacelab 공개 키 검증기에 등록할 수 없습니다(${keyRef})`
    );
  }
  try {
    const keyObj = crypto.createPublicKey(normalized);
    if (keyObj.type !== 'public' || keyObj.asymmetricKeyType !== 'ed25519') {
      throw new ApprovalTokenError(
        'approval_public_key_invalid',
        `Ed25519 공개 키가 아닙니다(${keyRef})`
      );
    }
  } catch (err) {
    if (err instanceof ApprovalTokenError) throw err;
    throw new ApprovalTokenError(
      'approval_public_key_invalid',
      `공개 키(${keyRef}) PEM 파싱에 실패했습니다`
    );
  }
  return normalized;
}

/**
 * 관제 공개 키 응답(GET /api/approvals/public-key) 형식을 검증·정규화한다.
 */
export function parseControlTowerPublicKeyDescriptor(input: unknown): ControlTowerPublicKeyDescriptor {
  if (!isPlainObject(input)) {
    throw new ApprovalTokenError('approval_public_key_invalid', '공개 키 응답이 객체 형식이 아닙니다');
  }
  if (input.algorithm !== 'Ed25519') {
    throw new ApprovalTokenError('approval_public_key_invalid', '지원 알고리즘은 Ed25519 뿐입니다');
  }
  if (!isNonEmptyStr(input.signature_key_ref)) {
    throw new ApprovalTokenError('approval_public_key_invalid', 'signature_key_ref 누락');
  }
  if (typeof input.public_key_pem !== 'string') {
    throw new ApprovalTokenError('approval_public_key_invalid', 'public_key_pem 누락');
  }
  const keyRef = input.signature_key_ref.trim();
  const publicKeyPem = normalizeAndValidateEd25519PublicKeyPem(input.public_key_pem, keyRef);
  return {
    algorithm: 'Ed25519',
    signature_key_ref: keyRef,
    public_key_pem: publicKeyPem,
  };
}

/**
 * 환경 변수에서 관제 Ed25519 공개 키 레지스트리를 읽는다.
 * 개인 키 환경 변수는 어떤 경우에도 읽지 않는다.
 */
export function loadControlTowerPublicKeyRegistryFromEnv(): ReadonlyMap<string, string> {
  const registry = new Map<string, string>();
  const singleKeyRef = process.env.CT_SIGNING_KEY_REF?.trim() || '';
  const singlePem = process.env.CT_SIGNING_PUBLIC_KEY_PEM?.replace(/\\n/g, '\n').trim() || '';
  if (singleKeyRef && singlePem) {
    const parsed = parseControlTowerPublicKeyDescriptor({
      algorithm: 'Ed25519',
      signature_key_ref: singleKeyRef,
      public_key_pem: singlePem,
    });
    registry.set(parsed.signature_key_ref, parsed.public_key_pem);
  }

  const multiRaw = process.env.CT_SIGNING_PUBLIC_KEYS_JSON?.trim() || '';
  if (multiRaw) {
    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(multiRaw);
    } catch {
      throw new ApprovalTokenError(
        'approval_public_key_invalid',
        'CT_SIGNING_PUBLIC_KEYS_JSON 파싱에 실패했습니다'
      );
    }
    if (Array.isArray(parsedJson)) {
      for (const item of parsedJson) {
        const desc = parseControlTowerPublicKeyDescriptor(item);
        registry.set(desc.signature_key_ref, desc.public_key_pem);
      }
    } else if (isPlainObject(parsedJson)) {
      for (const [keyRef, pem] of Object.entries(parsedJson)) {
        if (!keyRef.trim() || typeof pem !== 'string') {
          throw new ApprovalTokenError(
            'approval_public_key_invalid',
            `CT_SIGNING_PUBLIC_KEYS_JSON 항목(${keyRef}) 형식이 올바르지 않습니다`
          );
        }
        const desc = parseControlTowerPublicKeyDescriptor({
          algorithm: 'Ed25519',
          signature_key_ref: keyRef,
          public_key_pem: pem,
        });
        registry.set(desc.signature_key_ref, desc.public_key_pem);
      }
    } else {
      throw new ApprovalTokenError(
        'approval_public_key_invalid',
        'CT_SIGNING_PUBLIC_KEYS_JSON 은 배열 또는 객체여야 합니다'
      );
    }
  }

  return registry;
}

export function resolveControlTowerPublicKeyRegistry(
  input?: ControlTowerPublicKeyInput | null
): ReadonlyMap<string, string> {
  if (input == null) {
    return loadControlTowerPublicKeyRegistryFromEnv();
  }
  const registry = new Map<string, string>();
  if (input instanceof Map) {
    for (const [keyRef, pem] of input.entries()) {
      const desc = parseControlTowerPublicKeyDescriptor({
        algorithm: 'Ed25519',
        signature_key_ref: keyRef,
        public_key_pem: pem,
      });
      registry.set(desc.signature_key_ref, desc.public_key_pem);
    }
    return registry;
  }
  if (Array.isArray(input)) {
    for (const item of input) {
      const desc = parseControlTowerPublicKeyDescriptor(item);
      registry.set(desc.signature_key_ref, desc.public_key_pem);
    }
    return registry;
  }
  if (
    isPlainObject(input) &&
    'algorithm' in input &&
    'signature_key_ref' in input &&
    'public_key_pem' in input
  ) {
    const desc = parseControlTowerPublicKeyDescriptor(input);
    registry.set(desc.signature_key_ref, desc.public_key_pem);
    return registry;
  }
  if (isPlainObject(input)) {
    for (const [keyRef, pem] of Object.entries(input)) {
      const desc = parseControlTowerPublicKeyDescriptor({
        algorithm: 'Ed25519',
        signature_key_ref: keyRef,
        public_key_pem: pem,
      });
      registry.set(desc.signature_key_ref, desc.public_key_pem);
    }
    return registry;
  }
  throw new ApprovalTokenError('approval_public_key_invalid', '공개 키 레지스트리 형식이 올바르지 않습니다');
}

export type ApprovalSignatureVerificationResult =
  | { ok: true; keyRef: string }
  | {
      ok: false;
      violationCode:
        | 'approval_signature_missing'
        | 'approval_public_key_not_configured'
        | 'approval_signature_key_ref_unknown'
        | 'approval_signature_invalid';
      detail: string;
    };

/**
 * 관제 S36 분리 Ed25519 서명을 공개 키 레지스트리로 대조한다 (fail-closed).
 */
export function verifyControlTowerApprovalTokenSignature(args: {
  token: ApprovalTokenRecord;
  signatureB64?: string | null;
  publicKeys?: ControlTowerPublicKeyInput | null;
}): ApprovalSignatureVerificationResult {
  const sigRaw = typeof args.signatureB64 === 'string' ? args.signatureB64.trim() : '';
  if (!sigRaw) {
    return {
      ok: false,
      violationCode: 'approval_signature_missing',
      detail: '관제 승인표 분리 서명(signatureB64)이 누락되었습니다',
    };
  }
  if (!BASE64_STRICT_RE.test(sigRaw) || sigRaw.length % 4 !== 0) {
    return {
      ok: false,
      violationCode: 'approval_signature_invalid',
      detail: '승인표 서명 Base64 형식이 올바르지 않습니다',
    };
  }
  const sigBuf = Buffer.from(sigRaw, 'base64');
  if (sigBuf.length !== 64 || sigBuf.toString('base64') !== sigRaw) {
    return {
      ok: false,
      violationCode: 'approval_signature_invalid',
      detail: 'Ed25519 서명 길이가 올바르지 않습니다',
    };
  }

  let registry: ReadonlyMap<string, string>;
  try {
    registry = resolveControlTowerPublicKeyRegistry(args.publicKeys);
  } catch (err) {
    return {
      ok: false,
      violationCode: 'approval_public_key_not_configured',
      detail: err instanceof Error ? err.message : '관제 공개 키 설정을 읽을 수 없습니다',
    };
  }
  if (registry.size === 0) {
    return {
      ok: false,
      violationCode: 'approval_public_key_not_configured',
      detail: '관제 Ed25519 공개 키가 설정되지 않았습니다',
    };
  }

  const keyRef = args.token.payload.signature_key_ref;
  const publicKeyPem = registry.get(keyRef);
  if (!publicKeyPem) {
    return {
      ok: false,
      violationCode: 'approval_signature_key_ref_unknown',
      detail: `등록되지 않은 서명 키 참조(${keyRef})입니다`,
    };
  }

  try {
    const data = Buffer.from(canonicalizeApprovalTokenJson(args.token), 'utf8');
    const verified = crypto.verify(null, data, publicKeyPem, sigBuf);
    if (!verified) {
      return {
        ok: false,
        violationCode: 'approval_signature_invalid',
        detail: '관제 공개 키로 승인표 Ed25519 서명 검증에 실패했습니다',
      };
    }
    return { ok: true, keyRef };
  } catch {
    return {
      ok: false,
      violationCode: 'approval_signature_invalid',
      detail: '승인표 Ed25519 서명 검증 중 오류가 발생했습니다',
    };
  }
}

export async function verifyAndConsumeApprovalToken(args: {
  token: unknown;
  targetRef: string;
  targetSha256: string;
  nowIso: string;
  store: RankingLedgerStore;
  signatureB64?: string | null;
  publicKeys?: ControlTowerPublicKeyInput | null;
  expectedTargetSystem?: ApprovalTokenTargetSystem;
  expectedDecisionKind?: ApprovalTokenDecisionKind;
  signatureVerifier?: ApprovalSignatureVerifier;
}): Promise<{
  token: ApprovalTokenRecord;
  approvalUsedEvent: OpsEventV11Record;
}> {
  const safeCorrelation =
    isPlainObject(args.token) && isNonEmptyStr(args.token.correlation_id)
      ? args.token.correlation_id
      : 'approval-check';
  const safeScope =
    isPlainObject(args.token) && isNonEmptyStr(args.token.scope_id)
      ? args.token.scope_id
      : 'k-ai-rankings';

  const recordViolation = async (code: string): Promise<void> => {
    const ev = buildTokenEvent({
      eventType: 'guardrail.violation',
      severity: 'block',
      messageCode: code,
      correlationId: safeCorrelation,
      scopeId: safeScope,
      subjectRef: args.targetRef,
      occurredAt: args.nowIso,
    });
    await args.store.saveOpsEvent(ev, 'open');
  };

  let token: ApprovalTokenRecord;
  try {
    token = validateApprovalTokenV11(args.token);
  } catch (err) {
    const violationCode = err instanceof ApprovalTokenError ? err.violationCode : 'approval_token_schema_invalid';
    await recordViolation(violationCode);
    throw err;
  }

  if (args.expectedTargetSystem && token.payload.target_system !== args.expectedTargetSystem) {
    await recordViolation('approval_target_system_mismatch');
    throw new ApprovalTokenError(
      'approval_target_system_mismatch',
      `실행 시스템(${args.expectedTargetSystem})과 승인표 대상(${token.payload.target_system})이 다릅니다`
    );
  }

  if (args.expectedDecisionKind && token.payload.decision_kind !== args.expectedDecisionKind) {
    await recordViolation('approval_decision_kind_mismatch');
    throw new ApprovalTokenError(
      'approval_decision_kind_mismatch',
      `결정 종류(${args.expectedDecisionKind})와 승인표 종류(${token.payload.decision_kind})가 다릅니다`
    );
  }

  if (args.signatureVerifier) {
    if (!args.signatureVerifier(token)) {
      await recordViolation('approval_signature_invalid');
      throw new ApprovalTokenError('approval_signature_invalid', '승인표 서명 검증에 실패했습니다');
    }
  } else {
    const sigRes = verifyControlTowerApprovalTokenSignature({
      token,
      signatureB64: args.signatureB64,
      publicKeys: args.publicKeys,
    });
    if (!sigRes.ok) {
      await recordViolation(sigRes.violationCode);
      throw new ApprovalTokenError(sigRes.violationCode, sigRes.detail);
    }
  }

  const openEvents = await args.store.listOpenOpsEvents();
  const isRevoked = openEvents.some(
    (e) =>
      e.record.payload.event_type === 'approval.revoked' &&
      (e.record.correlation_id === token.correlation_id ||
        e.record.payload.subject_refs.includes(token.payload.token_id))
  );
  if (isRevoked) {
    await recordViolation('approval_token_revoked');
    throw new ApprovalTokenError('approval_token_revoked', '관제에서 철회된 승인표는 사용할 수 없습니다');
  }

  const nowMs = Date.parse(args.nowIso);
  const notBeforeMs = Date.parse(token.payload.not_before);
  const expiresMs = Date.parse(token.payload.expires_at);
  if (!Number.isFinite(nowMs) || nowMs < notBeforeMs) {
    await recordViolation('approval_token_not_yet_valid');
    throw new ApprovalTokenError('approval_token_not_yet_valid', '아직 유효 기간이 시작되지 않은 승인표입니다');
  }
  if (nowMs >= expiresMs) {
    await recordViolation('approval_token_expired');
    throw new ApprovalTokenError('approval_token_expired', '유효 기간이 만료된 승인표입니다');
  }

  const matchedRef = token.payload.target_refs.find((r) => r.ref === args.targetRef);
  if (!matchedRef) {
    await recordViolation('approval_target_ref_mismatch');
    throw new ApprovalTokenError('approval_target_ref_mismatch', `대상 참조(${args.targetRef})가 승인표에 없습니다`);
  }
  if (matchedRef.sha256 !== args.targetSha256) {
    await recordViolation('approval_target_hash_mismatch');
    throw new ApprovalTokenError('approval_target_hash_mismatch', '승인표 대상 해시와 실제 산출물 해시가 다릅니다');
  }

  const alreadyUsed = await args.store.hasApprovalTokenBeenUsed(token.payload.token_id);
  if (alreadyUsed) {
    await recordViolation('approval_token_already_used');
    throw new ApprovalTokenError('approval_token_already_used', '이미 사용한 승인표는 다시 쓸 수 없습니다');
  }

  await args.store.recordApprovalTokenUse({
    tokenId: token.payload.token_id,
    recordId: token.record_id,
    decisionKind: token.payload.decision_kind,
    targetRef: args.targetRef,
    targetSha256: args.targetSha256,
    payingCustomerCount: token.payload.conditions.paying_customer_count ?? 0,
    prenoticeRecorded: token.payload.conditions.prenotice_recorded === true,
    legalCheck: token.payload.conditions.legal_check === true,
    approvers: token.payload.approvers,
    consumedAt: args.nowIso,
    expiresAt: token.payload.expires_at,
  });

  const approvalUsedEvent = buildTokenEvent({
    eventType: 'approval.used',
    severity: 'info',
    messageCode: 'approval_token_consumed',
    correlationId: token.correlation_id,
    scopeId: token.scope_id,
    subjectRef: args.targetRef,
    occurredAt: args.nowIso,
  });
  await args.store.saveOpsEvent(approvalUsedEvent, 'open');

  return { token, approvalUsedEvent };
}

const MEASUREMENT_ROLES_BLOCKED_FROM_CUSTOMERS = new Set<AppRole>([
  'ops_measure',
  'ops_analyst',
  'rater_independent',
]);

/**
 * C07 역할 분리: 측정·분석·독립 판독 역할은 고객·계약 정보를 조회할 수 없다.
 */
export function assertCustomerReadAllowed(roles: readonly AppRole[]): void {
  if (roles.includes('ops_admin')) return;
  if (roles.some((r) => MEASUREMENT_ROLES_BLOCKED_FROM_CUSTOMERS.has(r))) {
    throw new CustomerReadForbiddenError();
  }
  throw new CustomerReadForbiddenError('허용되지 않은 역할입니다');
}
