// lib/maps/signals/fact-match.ts
// 정본 버전(factsAsOf) 숫자·문자열 토큰 대조기 (순수 모듈)
// 출처: docs/answerray/spec/02_PAGE_SIGNAL_CONTRACT.md §2, reference_lens1.py
// 불변식: ARAY-INV-02 (정본 값 자체를 복사하지 않고 fact_version_id 로만 참조)

import type { FactResult, Tri } from './contract';
import type { ExtractedPageSummary } from './html-extract';

export interface CanonicalFactCandidate {
  fact_version_id: string;
  prop_key: string;
  value_raw: string;
  prev_value_raw?: string | null;
}

function compactText(text: string | null | undefined): string {
  return (text ?? '').replace(/[\s,]/g, '');
}

function toTri(flag: boolean): Tri {
  return flag ? 'yes' : 'no';
}

/**
 * 두 자리 이상 숫자 토큰(자릿수 쉼표 제거)을 오름차순으로 반환한다.
 * 한 자리 숫자는 우연 일치가 많아 대조 토큰에서 제외한다 (spec/02 §2).
 */
export function numberTokens(text: string | null | undefined): string[] {
  const matches = (text ?? '').match(/\d[\d,]*\d|\d/g) ?? [];
  const set = new Set<string>();
  for (const m of matches) {
    const clean = m.replace(/,/g, '');
    if (clean.length >= 2) {
      set.add(clean);
    }
  }
  return Array.from(set).sort();
}

/**
 * 정본 값이 대상 텍스트 안에 존재하는지 검사한다.
 * - 두 자리 이상 숫자 토큰이 있으면 모든 숫자 토큰이 동일 토큰으로 존재해야 한다 (18000 !== 118000).
 * - 숫자가 없으면 공백·쉼표를 제거한 부분 문자열 포함 여부로 판정한다.
 */
export function valueInText(
  valueRaw: string | null | undefined,
  text: string | null | undefined
): boolean {
  const nums = numberTokens(valueRaw);
  if (nums.length > 0) {
    const hay = new Set(numberTokens(text));
    return nums.every((n) => hay.has(n));
  }
  const trimmed = (valueRaw ?? '').trim();
  if (!trimmed) return false;
  return compactText(text).includes(compactText(valueRaw));
}

export function evaluateFactOnPage(
  fact: CanonicalFactCandidate,
  page: ExtractedPageSummary | null
): FactResult {
  if (!page) {
    return {
      fact_version_id: fact.fact_version_id,
      prop_key: fact.prop_key,
      in_raw_text: 'unknown',
      in_jsonld: 'unknown',
      stale_prev_value_present: 'unknown',
      readable_as_text: 'unknown',
    };
  }

  const cur = fact.value_raw;
  const prev = fact.prev_value_raw ?? null;

  const inText = valueInText(cur, page.visibleText);
  const inLd = valueInText(cur, page.jsonldText);

  let staleBody = false;
  let stale: Tri;
  if (prev) {
    // 이전 값만 남아 있고 현재 값은 없는 경우만 구버전 잔류로 본다 (contrast_statement 예외 준수)
    staleBody = valueInText(prev, page.visibleText) && !inText;
    const staleLd = valueInText(prev, page.jsonldText) && !inLd;
    stale = toTri(staleBody || staleLd);
  } else {
    staleBody = false;
    stale = 'unknown';
  }

  return {
    fact_version_id: fact.fact_version_id,
    prop_key: fact.prop_key,
    in_raw_text: toTri(inText),
    in_jsonld: toTri(inLd),
    stale_prev_value_present: stale,
    readable_as_text: toTri(inText || staleBody),
  };
}
