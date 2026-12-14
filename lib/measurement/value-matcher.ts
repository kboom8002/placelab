// lib/measurement/value-matcher.ts
// FR-127 · K05: 결정론적 수치·단위·부정 스코프·시점·주체 대조기 (judged_by = 'rule')
// 부분문자열 일치(.includes)로 '10명'과 '110명'·'10명이 아닙니다', '16:00 마지막 입장'과 '17:00 폐장'을 혼동하지 않도록 막는다.

import type { GroundTruthItem } from './verifier';

export type ValueComparisonVerdict =
  | { status: 'match'; reason: string }
  | { status: 'mismatch'; reason: string; mismatchCode: 'C1' | 'C3' }
  | { status: 'ambiguous_review'; reason: string };

const NEGATION_AFTER_RE =
  /^\s*(?:이|가|은|는|을|를)?\s*(?:아닙니다|아니며|아니라|아니고|않습니다|않으며|않고|없습니다|없고|불가|제외|금지|해당\s*없|not\b)/i;
const NEGATION_BEFORE_RE =
  /(?:\bnot\b|\bno\s+longer\b|\bcannot\b|\bcan't\b|\bexcept\b|\bunavailable\b|\bclosed\b|아니라|아닌|제외한|불가)\s*$/i;

const CLOSING_ROLE_RE = /(폐장|영업\s*종료|문[을\s]*닫|마감\s*시각|closing\s*time|closes?\s+at)/i;
const LAST_ENTRY_ROLE_RE =
  /(마지막\s*입장|최종\s*입장|입장\s*마감|라스트\s*오더|last\s*(?:entry|admission|admittance))/i;

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function normalizeTimeToHHMM(raw: string): string | null {
  const m24 = /^(\d{1,2})\s*(?::|시)\s*(\d{2})?\s*분?$/.exec(raw.trim());
  if (m24) {
    const h = Number(m24[1]);
    const m = Number(m24[2] ?? '0');
    if (h >= 0 && h <= 24 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    }
  }
  const m12 = /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)$/i.exec(raw.trim());
  if (m12) {
    let h = Number(m12[1]);
    const m = Number(m12[2] ?? '0');
    const ap = m12[3].toLowerCase();
    if (ap === 'pm' && h < 12) h += 12;
    if (ap === 'am' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  return null;
}

/**
 * 수치/시각 토큰이 독립된 수치 경계를 가지는지 검사하고,
 * 문맥 주변에 부정 어구('10명이 아닙니다', 'not 16:00')가 붙었는지 판별한다.
 */
function findBoundedTokenMatches(
  statedText: string,
  ledgerToken: string
): Array<{ index: number; end: number; negated: boolean }> {
  const cleanTarget = ledgerToken.replace(/,/g, '').trim();
  const compactStated = statedText.replace(/,/g, '');
  if (!cleanTarget) return [];

  // 숫자+단위 형태인지 판별 (예: 10명, 50000원, 16:00, 15%)
  const startsWithDigit = /^\d/.test(cleanTarget);
  const patternStr = startsWithDigit
    ? `(?:^|[^\\d.])(${escapeRegExp(cleanTarget)})(?=$|[^\\d.])`
    : `(${escapeRegExp(cleanTarget)})`;

  const rx = new RegExp(patternStr, 'gi');
  const matches: Array<{ index: number; end: number; negated: boolean }> = [];

  let m: RegExpExecArray | null;
  while ((m = rx.exec(compactStated)) !== null) {
    const groupIdx = m.index + (m[0].length - m[1].length);
    const endIdx = groupIdx + m[1].length;
    const beforeSlice = compactStated.slice(Math.max(0, groupIdx - 20), groupIdx);
    const afterSlice = compactStated.slice(endIdx, Math.min(compactStated.length, endIdx + 24));
    const negated =
      NEGATION_BEFORE_RE.test(beforeSlice) || NEGATION_AFTER_RE.test(afterSlice);
    matches.push({ index: groupIdx, end: endIdx, negated });
  }
  return matches;
}

function extractNumericQuantities(text: string): string[] {
  const clean = text.replace(/,/g, '');
  return clean.match(/\d+(?:\.\d+)?/g) ?? [];
}

/**
 * K05 정밀 원장 대조기:
 * 1. 수치 경계('10명' vs '110명')
 * 2. 긍정/부정 스코프('10명이 아닙니다')
 * 3. 마지막 입장('16:00') vs 폐장 시각('17:00') 주체·조건 분리
 * 4. 복수 상충 수치·조건 모호 시 자동 일치 대신 검토함(ambiguous_review) 보류
 */
export function compareStatedWithLedger(
  statedVal: string,
  groundTruth: GroundTruthItem
): ValueComparisonVerdict {
  const ledgerRaw = (groundTruth.ledgerValue ?? '').trim();
  const statedClean = statedVal.trim();

  if (!ledgerRaw) {
    return {
      status: 'ambiguous_review',
      reason: '원장 기준값이 비어 있어 검토가 필요합니다',
    };
  }

  // 시점 어긋남(C3) 검사
  if (groundTruth.temporalMarkers && groundTruth.temporalMarkers.length > 0) {
    const ledgerYear = groundTruth.ledgerAsOf.slice(0, 4);
    const oldMarker = groundTruth.temporalMarkers.find(
      (marker) => statedClean.includes(marker) && marker !== ledgerYear
    );
    if (oldMarker) {
      return {
        status: 'mismatch',
        mismatchCode: 'C3',
        reason: `원장 기준 시점(${ledgerYear})과 진술 시점(${oldMarker})이 어긋남`,
      };
    }
  }

  // 마지막 입장 vs 폐장 역할 교차 검증 (예: 원장이 마지막 입장 시각인데 응답이 폐장 시각으로만 답한 경우)
  const ledgerAsksLastEntry = LAST_ENTRY_ROLE_RE.test(ledgerRaw);
  const statedMentionsClosing = CLOSING_ROLE_RE.test(statedClean);
  const statedMentionsLastEntry = LAST_ENTRY_ROLE_RE.test(statedClean);
  if (ledgerAsksLastEntry && statedMentionsClosing && !statedMentionsLastEntry) {
    return {
      status: 'mismatch',
      mismatchCode: 'C1',
      reason: '마지막 입장 시각 조건 대신 폐장/영업종료 시각을 진술했습니다',
    };
  }

  // 원장 수치 토큰 추출 및 경계 매칭
  const ledgerTokens = ledgerRaw.match(/\d[\d,.]*(?:\s*(?:명|원|만원|천원|일|회|건|세|살|%|시|분|:\d{2}))?/g) ?? [];
  const ledgerTimeNorm = normalizeTimeToHHMM(ledgerRaw);

  if (ledgerTimeNorm) {
    const statedTimes = statedClean.match(/\b\d{1,2}(?::\d{2})?\s*(?:am|pm)?\b|\d{1,2}\s*시\s*(?:\d{1,2}\s*분)?/gi) ?? [];
    const normalizedStatedTimes = statedTimes
      .map((t) => normalizeTimeToHHMM(t))
      .filter((t): t is string => Boolean(t));

    if (normalizedStatedTimes.length > 0) {
      const hasExactTime = normalizedStatedTimes.includes(ledgerTimeNorm);
      if (!hasExactTime) {
        return {
          status: 'mismatch',
          mismatchCode: 'C1',
          reason: `시각 불일치 (원장 ${ledgerTimeNorm}, 진술 ${normalizedStatedTimes.join(', ')})`,
        };
      }
      if (normalizedStatedTimes.length > 1) {
        return {
          status: 'ambiguous_review',
          reason: `복수 시각(${normalizedStatedTimes.join(', ')})이 함께 진술되어 조건 확인이 필요합니다`,
        };
      }
    }
  }

  if (ledgerTokens.length > 0 || /^\d/.test(ledgerRaw)) {
    const primaryToken = ledgerTokens[0] ?? ledgerRaw;
    const boundedMatches = findBoundedTokenMatches(statedClean, primaryToken);

    if (boundedMatches.length > 0) {
      const hasNegated = boundedMatches.some((m) => m.negated);
      const hasPositive = boundedMatches.some((m) => !m.negated);
      if (hasNegated && !hasPositive) {
        return {
          status: 'mismatch',
          mismatchCode: 'C1',
          reason: `부정 서술 감지: 원장 값("${ledgerRaw}")을 부정하는 진술입니다`,
        };
      }
      if (hasNegated && hasPositive) {
        return {
          status: 'ambiguous_review',
          reason: `동일 문장 내 긍정과 부정 표현이 혼재되어 검토함 확인이 필요합니다`,
        };
      }

      // 10명 vs 110명: 앞뒤 경계가 달라 boundedMatches 가 일치한 경우에도,
      // 진술 안에 원장에 없는 또 다른 상충 수치가 있으면 검토함 보류 또는 mismatch 처리
      const statedNums = extractNumericQuantities(statedClean);
      const ledgerNums = extractNumericQuantities(ledgerRaw);
      const conflictNum = statedNums.some((n) => !ledgerNums.includes(n));
      if (conflictNum && statedNums.length > ledgerNums.length) {
        return {
          status: 'ambiguous_review',
          reason: `복수 수치(${statedNums.join(', ')})가 제시되어 조건 분기 검토가 필요합니다`,
        };
      }

      return {
        status: 'match',
        reason: `수치 경계 및 긍정 문맥 일치 (${primaryToken})`,
      };
    }

    // 경계 매칭 실패 (예: '10명' 원장 vs '110명' 진술)
    return {
      status: 'mismatch',
      mismatchCode: 'C1',
      reason: `수치 경계 불일치: 원장("${ledgerRaw}")과 진술("${statedClean.slice(0, 60)}")이 다릅니다`,
    };
  }

  // 비수치 문자열: expectedKeywords 또는 원장 핵심구 포함 검사 (+ 부정어 확인)
  const lowerStated = statedClean.toLowerCase();
  const targetLedger = ledgerRaw.toLowerCase();
  const exactIdx = lowerStated.indexOf(targetLedger);

  if (exactIdx !== -1) {
    const afterSlice = statedClean.slice(exactIdx + targetLedger.length, exactIdx + targetLedger.length + 24);
    const beforeSlice = statedClean.slice(Math.max(0, exactIdx - 20), exactIdx);
    if (NEGATION_AFTER_RE.test(afterSlice) || NEGATION_BEFORE_RE.test(beforeSlice)) {
      return {
        status: 'mismatch',
        mismatchCode: 'C1',
        reason: `문자열 일치 후 부정 서술이 감지되었습니다 ("${ledgerRaw}")`,
      };
    }
    return { status: 'match', reason: '원장 문자열 일치' };
  }

  if (
    groundTruth.expectedKeywords &&
    groundTruth.expectedKeywords.length > 0 &&
    groundTruth.expectedKeywords.every((kw) => lowerStated.includes(kw.toLowerCase()))
  ) {
    return { status: 'match', reason: '필수 키워드 전체 일치' };
  }

  return { status: 'mismatch', mismatchCode: 'C1', reason: '원장 값과 불일치' };
}
