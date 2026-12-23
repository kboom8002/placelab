// lib/fan-prior/guards.ts
// FPWP01 방화벽 및 계약 검증 가드 (R1~R3 · INV-3/5/6/7/13/15 · ADR-0041 · ADR-0043)

import crypto from 'node:crypto';
import {
  FanPriorFirewallError,
  FanPriorValidationError,
  type PerceptionEntityType,
  type StarEntityGovernanceMeta,
} from './types';

// R2 개인정보 금지 키 + 수신자/고객 식별자 금지 키
const FORBIDDEN_PII_KEYS = new Set([
  'email',
  'phone',
  'name',
  'real_name',
  'nickname',
  'handle',
  'username',
  'account_id',
  'user_id',
  'ip',
  'ip_address',
  'device_id',
  'address',
  'subject_key',
  'pseudonym_key',
  'tenant_id',
  'customer_id',
  'recipient',
]);

// 순위·점유율·총점·등급·원문 금지 키 (AGENTS_addendum §4~5)
const FORBIDDEN_OUTPUT_KEYS = new Set([
  'rank',
  'ranking',
  'order_rank',
  'position_rank',
  'share',
  'sov',
  'share_of_voice',
  'score',
  'total_score',
  'total',
  'composite',
  'grade',
  'raw_text',
  'raw_answer',
  'raw_response',
  'excerpt',
  'snippet',
]);

// 페르소나 층 구조 금지 키 (FR-FP-15 · K14: BSW가 페르소나 구조를 만든다)
const FORBIDDEN_PERSONA_LAYER_KEYS = new Set([
  'persona_layer',
  'identity_layer',
  'judgment_policy',
  'affect_layer',
  'affect_profile',
  'persona_structure',
  'ai_entity_persona',
]);

const PSEUDONYM_VALUE_RE = /\bpk_[a-z0-9]{16,64}\b/i;
const PUBLIC_UNIT_REF_RE = /^(lg|sz|nat|ag)-/i;
const BCP47_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;
const CONTROLLED_ATTR_KEY_RE = /^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$/;

export const ISO_DATETIME_RE =
  /^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}(\.[0-9]+)?(Z|[+-][0-9]{2}:[0-9]{2})$/;

export function canonicalizeJson(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(canonicalizeJson);
  }
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(value as Record<string, unknown>).sort()) {
      const v = (value as Record<string, unknown>)[k];
      if (v !== undefined) {
        out[k] = canonicalizeJson(v);
      }
    }
    return out;
  }
  return value;
}

/**
 * Python validate_bundles.py 의 payload_hash() 와 바이트 단위로 일치하는 SHA-256 계산기.
 * (json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False))
 */
export function computePayloadSha256(payload: unknown): string {
  const canonical = JSON.stringify(canonicalizeJson(payload));
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

function walkNode(
  node: unknown,
  visitor: (key: string | null, value: unknown, loc: string) => void,
  loc = ''
): void {
  if (Array.isArray(node)) {
    node.forEach((item, idx) => {
      visitor(null, item, `${loc}/${idx}`);
      walkNode(item, visitor, `${loc}/${idx}`);
    });
    return;
  }
  if (node && typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      const childLoc = `${loc}/${k}`;
      visitor(k, v, childLoc);
      walkNode(v, visitor, childLoc);
    }
  }
}

export function assertNoPseudonymOrPii(node: unknown): void {
  walkNode(node, (key, value, loc) => {
    if (key && FORBIDDEN_PII_KEYS.has(key.toLowerCase())) {
      throw new FanPriorFirewallError(
        'FORBIDDEN_PII_OR_IDENTIFIER_KEY',
        `금지된 개인정보/식별자 키("${key}")가 감지되었습니다: ${loc}`
      );
    }
    if (typeof value === 'string' && PSEUDONYM_VALUE_RE.test(value)) {
      throw new FanPriorFirewallError(
        'PSEUDONYM_KEY_REJECTED',
        `가명 키(pk_*) 값이 감지되어 거부되었습니다: ${loc}`
      );
    }
  });
}

export function assertNoForbiddenOutputKeys(node: unknown): void {
  walkNode(node, (key, _value, loc) => {
    if (key && FORBIDDEN_OUTPUT_KEYS.has(key.toLowerCase())) {
      throw new FanPriorFirewallError(
        'FORBIDDEN_OUTPUT_METRIC_OR_RAW_TEXT',
        `순위·점유율·총점·등급·원문 금지 키("${key}")가 감지되었습니다: ${loc}`
      );
    }
  });
}

export function assertNotPublicUnitRef(ref: string | null | undefined): void {
  if (!ref) return;
  if (PUBLIC_UNIT_REF_RE.test(ref.trim())) {
    throw new FanPriorFirewallError(
      'PUBLIC_UNIT_REF_FORBIDDEN',
      `공공기관 단위 참조("${ref}")는 fan-prior 층에 유입될 수 없습니다`
    );
  }
}

export function assertValidBcp47(lang: string): void {
  const trimmed = lang.trim();
  if (!trimmed || trimmed.length > 15 || !BCP47_RE.test(trimmed)) {
    throw new FanPriorValidationError(
      'INVALID_BCP47_LANGUAGE',
      `유효하지 않은 BCP-47 언어 태그입니다: "${lang}" (ADR-0041)`
    );
  }
}

export function assertControlledAttributeKey(key: string): void {
  if (!key || key.length > 64 || !CONTROLLED_ATTR_KEY_RE.test(key)) {
    throw new FanPriorValidationError(
      'INVALID_ATTRIBUTE_KEY',
      `속성 키("${key}")는 통제 어휘 형식(domain.attr, 공백/문장 불가, 64자 이하)이어야 합니다`
    );
  }
}

export function isMinorIndividualBlocked(
  entityType: PerceptionEntityType,
  meta?: StarEntityGovernanceMeta | null
): boolean {
  return entityType === 'solo' && meta?.isMinor === true;
}

export function isFanPriorExportEnabled(override?: boolean): boolean {
  if (typeof override === 'boolean') return override;
  return process.env.FAN_PRIOR_EXPORT_ENABLED === 'true';
}

export function isFanPriorDmomentIngestEnabled(override?: boolean): boolean {
  if (typeof override === 'boolean') return override;
  return process.env.FAN_PRIOR_DMOMENT_INGEST_ENABLED === 'true';
}

export function isFanPriorRankingReuseEnabled(override?: boolean): boolean {
  if (
    typeof override === 'boolean' &&
    process.env.NODE_ENV !== 'production' &&
    process.env.VERCEL_ENV !== 'production'
  ) {
    return override;
  }
  return process.env.FAN_PRIOR_REUSE_RANKING_RUNS === 'true';
}

export function assertNoPersonaStructureKeys(node: unknown): void {
  walkNode(node, (key, _value, loc) => {
    if (key && FORBIDDEN_PERSONA_LAYER_KEYS.has(key.toLowerCase())) {
      throw new FanPriorFirewallError(
        'FORBIDDEN_PERSONA_STRUCTURE_KEY',
        `fan-prior 산출물에 페르소나 구조 키("${key}")를 넣을 수 없습니다 (FR-FP-15): ${loc}`,
        422
      );
    }
  });
}

export function assertNotSimulatedDataOrigin(node: unknown): void {
  walkNode(node, (key, value, loc) => {
    if (!key || typeof value !== 'string') return;
    const lk = key.toLowerCase();
    const lv = value.trim().toLowerCase();
    if (lk === 'data_origin' && lv === 'simulated') {
      throw new FanPriorFirewallError(
        'SIMULATED_ORIGIN_FORBIDDEN',
        `simulated 데이터는 1.1 기록·순위 계산·묶음 프로필에 들어갈 수 없습니다 (FR-FP-14): ${loc}`,
        422
      );
    }
    if (lk === 'origin' && (lv === 'synthetic' || lv === 'elicitation')) {
      throw new FanPriorFirewallError(
        'SIMULATED_ORIGIN_FORBIDDEN',
        `비실측 origin("${value}")은 1.1 기록·순위 계산·묶음 프로필에 들어갈 수 없습니다 (FR-FP-14): ${loc}`,
        422
      );
    }
  });
}
