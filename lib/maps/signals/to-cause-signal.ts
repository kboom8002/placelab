// lib/maps/signals/to-cause-signal.ts
// 수집된 PageSignal + FactResult[] + 관측 인용 도메인 -> 3값 원인 신호 변환기 (순수 모듈)
// 출처: ADR-0036, docs/answerray/spec/04_DIAGNOSIS_INTEGRATION.md §1, reference_lens1.py

import {
  diagnoseCause6Stage,
  type CauseDiagnosisResult,
} from '@/lib/maps/core/cause-diagnosis';
import type { MapsObservation, MapsVerdict6Way } from '@/lib/maps/core/types';
import {
  CauseSignalTri,
  Diagnosis,
  type CrawlBlockReasonCode,
  type Diagnosis as DiagnosisType,
  type FactResult,
  type PageSignal,
  type Tri,
} from './contract';

function cleanHost(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/^\.+|\.+$/g, '');
}

/**
 * spec/04 §1: 측정 관측의 인용 도메인이 엔티티 공식 도메인에 속하는지로 3단계 포착 신호를 산출한다.
 * 관측이 없으면 'unknown' 을 반환한다.
 */
export function deriveObservedCapture(
  observations: readonly MapsObservation[],
  officialDomains: readonly string[]
): Tri {
  if (!observations || observations.length === 0) {
    return 'unknown';
  }
  const normalizedOfficial = officialDomains
    .map(cleanHost)
    .filter((d) => d.length > 0);
  if (normalizedOfficial.length === 0) {
    return 'unknown';
  }

  const captured = observations.some((obs) =>
    obs.citations.some((cit) => {
      const ch = cleanHost(cit.domain || cit.url);
      return normalizedOfficial.some(
        (od) => ch === od || ch.endsWith(`.${od}`)
      );
    })
  );
  return captured ? 'yes' : 'no';
}

export function toCauseSignal(
  signal: PageSignal,
  facts: readonly FactResult[],
  observedCapture: Tri = 'unknown'
): CauseSignalTri {
  const status = signal.http_status;
  const err = signal.fetch_error;

  // 1단계: 정본이 가리키는 공식 페이지가 있는가
  let s1: Tri;
  if (status === 200) {
    s1 = 'yes';
  } else if (status === 404 || status === 410) {
    s1 = 'no';
  } else {
    s1 = 'unknown';
  }

  // 2단계: 수집 접근이 열려 있는가 — 막는 사유를 함께 남긴다
  const s2Reasons: CrawlBlockReasonCode[] = [];
  if (
    signal.robots_search_index === 'blocked_all' ||
    signal.robots_search_index === 'blocked_selective'
  ) {
    s2Reasons.push('robots_search_blocked');
  }
  if (signal.noindex === true) {
    s2Reasons.push('noindex');
  }
  if (status !== null && status !== 200 && status !== 404 && status !== 410) {
    s2Reasons.push('http_error');
  }
  if (signal.spa_shell_suspected === 'yes') {
    s2Reasons.push('js_only_shell');
  }

  let s2: Tri;
  if (s2Reasons.length > 0) {
    s2 = 'no';
  } else if (
    status === 200 &&
    (signal.robots_search_index === 'open' ||
      signal.robots_search_index === 'no_file')
  ) {
    s2 = 'yes';
  } else {
    s2 = 'unknown';
  }

  // 4단계: 값이 처음 응답의 글자로 읽히는가
  let s4: Tri;
  if (
    facts.length === 0 ||
    facts.some((f) => f.readable_as_text === 'unknown')
  ) {
    s4 = 'unknown';
  } else {
    s4 = facts.every((f) => f.readable_as_text === 'yes') ? 'yes' : 'no';
  }

  // 5단계: 이전 정본 값이 공식 페이지에 남아 있지 않은가
  const staleList = facts.map((f) => f.stale_prev_value_present);
  let s5: Tri;
  if (staleList.includes('yes')) {
    s5 = 'no';
  } else if (staleList.length > 0 && staleList.every((x) => x === 'no')) {
    s5 = 'yes';
  } else {
    s5 = 'unknown';
  }

  return CauseSignalTri.parse({
    hasCanonicalWebPage: s1,
    isCrawlAccessible: s2,
    crawlBlockReasons: s2Reasons,
    isCapturedInSearchCandidates: observedCapture,
    isMachineParseableHtmlOrJsonLd: s4,
    isFreeOfOutdatedConflict: s5,
    fetchError: err,
  });
}

export function diagnoseFromCauseSignalTri(
  causeSignal: CauseSignalTri,
  sampleVerdict?: MapsVerdict6Way
): { full: CauseDiagnosisResult; summary: DiagnosisType } {
  const full = diagnoseCause6Stage({
    ...causeSignal,
    sampleVerdict,
  });
  const summary = Diagnosis.parse({
    diagnosisStage: full.diagnosisStage,
    diagnosisBasis: full.diagnosisBasis,
    unknownStages: full.unknownStages,
    notes: full.notes,
  });
  return { full, summary };
}
