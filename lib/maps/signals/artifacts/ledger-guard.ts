// lib/maps/signals/artifacts/ledger-guard.ts
// 처방 실행물 숫자 무창작 게이트(ARAY-INV-06) 및 화면-구조화데이터 일치 검사기
// 출처: docs/answerray/spec/05_PRESCRIPTION_ARTIFACTS.md §2~§3, reference_lens1.py

import type { MapsConfirmLevel } from '@/lib/maps/core/types';
import { numberTokens, valueInText } from '../fact-match';
import { extractPage } from '../html-extract';

export interface ArtifactLedgerFact {
  fact_version_id: string;
  prop_key: string;
  label_ko: string;
  value_raw: string;
  valid_from: string;
  confirmed_at?: string | null;
  confirm_level: MapsConfirmLevel;
  source_url?: string;
  risk_weight?: number;
}

/**
 * 확인 수준이 doc_verified 이상인 정본에서만 허용할 문자열(값·효력일·확인일) 목록을 모은다.
 * unreviewed 정본의 값은 실행물에 쓰일 수 없으므로 허용 집합에서 제외한다 (spec/05 §2).
 */
export function collectAllowedLedgerStrings(
  facts: readonly ArtifactLedgerFact[]
): string[] {
  const allowed: string[] = [];
  for (const f of facts) {
    if (
      f.confirm_level === 'doc_verified' ||
      f.confirm_level === 'owner_signed'
    ) {
      allowed.push(f.value_raw);
      allowed.push(f.valid_from);
      if (f.confirmed_at) {
        allowed.push(f.confirmed_at);
      }
    }
  }
  return allowed;
}

/**
 * 실행물 텍스트에 등장한 두 자리 이상 숫자 토큰 중 허용된 정본 대장 값에 없는 숫자를 반환한다.
 * 빈 배열이어야만 통과한다 (ARAY-INV-06).
 */
export function artifactNumbersOutsideLedger(
  artifactText: string,
  allowedLedgerValues: readonly string[]
): string[] {
  const allowedTokens = new Set<string>();
  for (const v of allowedLedgerValues) {
    for (const tok of numberTokens(v)) {
      allowedTokens.add(tok);
    }
  }
  return numberTokens(artifactText).filter((tok) => !allowedTokens.has(tok));
}

/**
 * P4 HTML 실행물의 가시 본문 값과 JSON-LD(FAQPage) 안의 값이 서로 일치하는지 검증한다 (spec/05 §3).
 */
export function verifyP4HtmlAndJsonLdConsistency(
  htmlSnippet: string,
  verifiedFacts: readonly ArtifactLedgerFact[]
): { ok: boolean; reason?: string } {
  const fullHtml = `<!doctype html><html><body>${htmlSnippet}</body></html>`;
  const extracted = extractPage(fullHtml);

  if (verifiedFacts.length > 0 && !extracted.jsonldValid) {
    return {
      ok: false,
      reason: 'P4 실행물의 JSON-LD 파싱이 실패했거나 누락되었습니다',
    };
  }

  for (const f of verifiedFacts) {
    const inBody = valueInText(f.value_raw, extracted.visibleText);
    const inJsonLd = valueInText(f.value_raw, extracted.jsonldText);
    if (!inBody || !inJsonLd) {
      return {
        ok: false,
        reason: `정본(${f.fact_version_id}) 값이 화면 글(${inBody})과 JSON-LD(${inJsonLd}) 양쪽에 동일하게 들어 있지 않습니다`,
      };
    }
  }

  // JSON-LD 에만 있고 가시 본문에 없는 숫자도 허용하지 않는다
  const bodyNums = new Set(numberTokens(extracted.visibleText));
  const extraJsonLdNums = extracted.jsonldNumbers.filter(
    (n) => !bodyNums.has(n)
  );
  if (extraJsonLdNums.length > 0) {
    return {
      ok: false,
      reason: `화면 글에 없는 숫자가 JSON-LD 에 존재합니다: ${extraJsonLdNums.join(', ')}`,
    };
  }

  return { ok: true };
}
