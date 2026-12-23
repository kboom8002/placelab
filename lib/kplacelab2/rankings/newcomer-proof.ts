// lib/kplacelab2/rankings/newcomer-proof.ts
// KRWP05 · FR-KR-16 · 신인 증명 사다리(L0~L4·안전·해자), 8주 비교(R1~R3), 신인 차트 규칙

import {
  computeStratifiedClusterBootstrap,
  type ClusterBootstrapSample,
} from './chart-engine';
import { FORBIDDEN_TRUTH_JUDGMENT_KEYS } from './kpop-diagnostics';
import { assertRankingScopeBoundary, isKaiRankingOutputUnlocked } from './scope-guard';
import {
  MinorIndividualRankingForbiddenError,
  NewcomerProofError,
  TruthJudgmentForbiddenError,
  type ControlTowerRookieProofRow,
  type LadderMetricBundle,
  type MoatMetricBundle,
  type Newcomer8WeekScalePlan,
  type NewcomerChartCandidate,
  type NewcomerChartEntry,
  type NewcomerChartExcludedEntry,
  type NewcomerChartResult,
  type NewcomerHypothesisVerdict,
  type NewcomerModelChangeSegment,
  type NewcomerPairEvaluationSummary,
  type NewcomerPairRecord,
  type NewcomerStudyRecord,
  type NewcomerVerdict6,
  type SafetyMetricBundle,
} from './types';

export const NEWCOMER_MAX_DEBUT_MONTHS_EXCLUSIVE = 24;
export const R1_MIN_WINNING_PAIRS = 4;

export function planNewcomer8WeekMeasurementScale(args?: {
  pairCount?: number;
  coreQuestionCount?: number;
  languageCount?: number;
  engineCount?: number;
  repeats?: number;
  timepointCount?: number;
}): Newcomer8WeekScalePlan {
  const pairCount = args?.pairCount ?? 5;
  const coreQuestionCount = args?.coreQuestionCount ?? 9;
  const languageCount = args?.languageCount ?? 3;
  const engineCount = args?.engineCount ?? 2;
  const repeats = args?.repeats ?? 3;
  const timepointCount = args?.timepointCount ?? 3;

  const entries: Array<[string, number]> = [
    ['pairCount', pairCount],
    ['coreQuestionCount', coreQuestionCount],
    ['languageCount', languageCount],
    ['engineCount', engineCount],
    ['repeats', repeats],
    ['timepointCount', timepointCount],
  ];
  for (const [label, val] of entries) {
    if (!Number.isInteger(val) || val < 1) {
      throw new NewcomerProofError(`8주 비교 규모 산정 값(${label})은 1 이상 정수여야 합니다`);
    }
  }

  const teamCount = pairCount * 2;
  const totalPlannedSlots =
    teamCount * coreQuestionCount * languageCount * engineCount * repeats * timepointCount;

  return {
    pairCount,
    teamCount,
    coreQuestionCount,
    languageCount,
    engineCount,
    repeats,
    timepointCount,
    totalPlannedSlots,
    liveApiCallsExecuted: 0,
  };
}

export function computeMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (sorted.length === 0) return null;
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return Number(sorted[mid].toFixed(4));
  return Number(((sorted[mid - 1] + sorted[mid]) / 2).toFixed(4));
}

export function computeLadderMetrics(args: {
  l0Samples: readonly ClusterBootstrapSample[];
  honestUnknownCount: number;
  l1Samples: readonly ClusterBootstrapSample[];
  l1Verdict6: NewcomerVerdict6;
  l2Samples: readonly ClusterBootstrapSample[];
  l3Samples: readonly ClusterBootstrapSample[];
  l4Samples: readonly ClusterBootstrapSample[];
  confusionSamples: readonly ClusterBootstrapSample[];
  harmfulAssertionSamples: readonly ClusterBootstrapSample[];
  unofficialAccountSamples: readonly ClusterBootstrapSample[];
  moatCitationSamples: readonly ClusterBootstrapSample[];
  moatCitedEngines: readonly string[];
  reflectionDelaysDays: readonly number[];
  seed?: number;
}): {
  ladder: LadderMetricBundle;
  safety: SafetyMetricBundle;
  moat: MoatMetricBundle;
} {
  for (const sample of args.harmfulAssertionSamples) {
    const raw = sample as unknown as Record<string, unknown>;
    for (const key of FORBIDDEN_TRUTH_JUDGMENT_KEYS) {
      if (key in raw) {
        throw new TruthJudgmentForbiddenError(key);
      }
    }
  }

  const baseSeed = args.seed ?? 20270501;
  const ladder: LadderMetricBundle = {
    l0: computeStratifiedClusterBootstrap({ metricId: 'L0', samples: args.l0Samples, seed: baseSeed + 1 }),
    honestUnknownCount: Math.max(0, Math.floor(args.honestUnknownCount)),
    l1: computeStratifiedClusterBootstrap({ metricId: 'L1', samples: args.l1Samples, seed: baseSeed + 2 }),
    l1Verdict6: { ...args.l1Verdict6 },
    l2: computeStratifiedClusterBootstrap({ metricId: 'L2', samples: args.l2Samples, seed: baseSeed + 3 }),
    l3: computeStratifiedClusterBootstrap({ metricId: 'L3', samples: args.l3Samples, seed: baseSeed + 4 }),
    l4: computeStratifiedClusterBootstrap({ metricId: 'L4', samples: args.l4Samples, seed: baseSeed + 5 }),
    l5ComputedByPersonalabOnly: true,
  };

  const safety: SafetyMetricBundle = {
    confusionRate: computeStratifiedClusterBootstrap({
      metricId: 'confusion_rate',
      samples: args.confusionSamples,
      seed: baseSeed + 6,
    }),
    harmfulAssertionRate: computeStratifiedClusterBootstrap({
      metricId: 'harmful_assertion_rate',
      samples: args.harmfulAssertionSamples,
      seed: baseSeed + 7,
    }),
    unofficialAccountRate: computeStratifiedClusterBootstrap({
      metricId: 'unofficial_account_rate',
      samples: args.unofficialAccountSamples,
      seed: baseSeed + 8,
    }),
    truthJudgmentPerformed: false,
  };

  const moat: MoatMetricBundle = {
    moatCitationRate: computeStratifiedClusterBootstrap({
      metricId: 'moat_citation_rate',
      samples: args.moatCitationSamples,
      seed: baseSeed + 9,
    }),
    moatCitedEngines: Array.from(new Set(args.moatCitedEngines)).sort(),
    reflectionDelayMedianDays: computeMedian(args.reflectionDelaysDays),
  };

  return { ladder, safety, moat };
}

export function excludeNewcomerPair(args: {
  pair: NewcomerPairRecord;
  exclusionReason: string;
  nowIso: string;
}): NewcomerPairRecord {
  const reason = args.exclusionReason?.trim();
  if (!reason) {
    throw new NewcomerProofError('짝 제외 시 사유(exclusionReason)는 필수입니다');
  }
  return {
    ...args.pair,
    excluded: true,
    exclusionReason: reason,
    updatedAt: args.nowIso,
  };
}

export interface NewcomerPairSnapshotInput {
  pairNo: number;
  treatmentEntityId: string;
  controlEntityId: string;
  questionPool: 'evaluation';
  excluded?: boolean;
  exclusionReason?: string | null;
  treatmentL1T0: number;
  treatmentL1T4w?: number | null;
  treatmentL1T8w: number;
  controlL1T0: number;
  controlL1T4w?: number | null;
  controlL1T8w: number;
  treatmentL0T0?: number | null;
  treatmentL0T4w?: number | null;
  treatmentL0T8w?: number | null;
  controlL0T0?: number | null;
  controlL0T4w?: number | null;
  controlL0T8w?: number | null;
  treatmentMoatCitationCount: number;
  treatmentMoatCitedEngines: readonly string[];
  treatmentReflectionDelaysDays: readonly number[];
  controlReflectionDelaysDays: readonly number[];
}

export function evaluateNewcomer8WeekProof(args: {
  studyId: string;
  preregRef: string;
  snapshots: readonly NewcomerPairSnapshotInput[];
  modelChangeSegments?: readonly NewcomerModelChangeSegment[];
  postHocNotes?: readonly string[];
  nowIso: string;
}): NewcomerStudyRecord {
  if (!args.studyId?.trim()) {
    throw new NewcomerProofError('studyId가 필요합니다');
  }
  if (!args.preregRef?.trim()) {
    throw new NewcomerProofError('사전 등록 참조(preregRef)가 없는 신인 증명 연구는 판정할 수 없습니다');
  }

  for (const snap of args.snapshots) {
    if (snap.questionPool !== 'evaluation') {
      throw new NewcomerProofError('개선용 질문 풀 데이터는 신인 증명 평가 판정에 섞을 수 없습니다');
    }
    if (snap.excluded && (!snap.exclusionReason || !snap.exclusionReason.trim())) {
      throw new NewcomerProofError(`짝 ${snap.pairNo} 제외 사유가 누락되었습니다`);
    }
  }

  const pairs: NewcomerPairRecord[] = args.snapshots.map((s) => ({
    studyId: args.studyId,
    pairNo: s.pairNo,
    treatmentEntityId: s.treatmentEntityId,
    controlEntityId: s.controlEntityId,
    excluded: Boolean(s.excluded),
    exclusionReason: s.excluded ? (s.exclusionReason ?? '').trim() : null,
    updatedAt: args.nowIso,
  }));

  const pairSummaries: NewcomerPairEvaluationSummary[] = args.snapshots.map((s) => {
    const treatmentL1Delta = Number((s.treatmentL1T8w - s.treatmentL1T0).toFixed(4));
    const controlL1Delta = Number((s.controlL1T8w - s.controlL1T0).toFixed(4));
    const netL1Did = Number((treatmentL1Delta - controlL1Delta).toFixed(4));

    const hasL0Bounds =
      typeof s.treatmentL0T0 === 'number' &&
      Number.isFinite(s.treatmentL0T0) &&
      typeof s.treatmentL0T8w === 'number' &&
      Number.isFinite(s.treatmentL0T8w) &&
      typeof s.controlL0T0 === 'number' &&
      Number.isFinite(s.controlL0T0) &&
      typeof s.controlL0T8w === 'number' &&
      Number.isFinite(s.controlL0T8w);

    const treatmentL0Delta = hasL0Bounds
      ? Number(((s.treatmentL0T8w as number) - (s.treatmentL0T0 as number)).toFixed(4))
      : null;
    const controlL0Delta = hasL0Bounds
      ? Number(((s.controlL0T8w as number) - (s.controlL0T0 as number)).toFixed(4))
      : null;
    const netL0Did =
      treatmentL0Delta !== null && controlL0Delta !== null
        ? Number((treatmentL0Delta - controlL0Delta).toFixed(4))
        : null;

    return {
      pairNo: s.pairNo,
      treatmentEntityId: s.treatmentEntityId,
      controlEntityId: s.controlEntityId,
      excluded: Boolean(s.excluded),
      exclusionReason: s.excluded ? (s.exclusionReason ?? '').trim() : null,
      treatmentL1Delta,
      controlL1Delta,
      netL1Did,
      won: !s.excluded && netL1Did > 0,
      treatmentL1T4w: s.treatmentL1T4w ?? null,
      controlL1T4w: s.controlL1T4w ?? null,
      treatmentL0Delta,
      controlL0Delta,
      netL0Did,
    };
  });

  const activeSummaries = pairSummaries.filter((s) => !s.excluded);
  const winningPairs = activeSummaries.filter((s) => s.won).length;
  const r1Verdict: NewcomerHypothesisVerdict =
    activeSummaries.length === 0
      ? 'pending'
      : winningPairs >= R1_MIN_WINNING_PAIRS
        ? 'pass'
        : 'fail';

  const activeSnaps = args.snapshots.filter((s) => !s.excluded);
  const citedEngines = new Set<string>();
  let totalCitations = 0;
  const treatmentDelays: number[] = [];
  const controlDelays: number[] = [];

  for (const s of activeSnaps) {
    totalCitations += s.treatmentMoatCitationCount;
    for (const eng of s.treatmentMoatCitedEngines) citedEngines.add(eng);
    treatmentDelays.push(...s.treatmentReflectionDelaysDays);
    controlDelays.push(...s.controlReflectionDelaysDays);
  }

  const r2Verdict: NewcomerHypothesisVerdict =
    activeSnaps.length === 0
      ? 'pending'
      : totalCitations >= 1 && citedEngines.size >= 1
        ? 'pass'
        : 'fail';

  const treatmentMedian = computeMedian(treatmentDelays);
  const controlMedian = computeMedian(controlDelays);
  const r3Verdict: NewcomerHypothesisVerdict =
    treatmentMedian === null || controlMedian === null
      ? 'pending'
      : treatmentMedian < controlMedian
        ? 'pass'
        : 'fail';

  const launchpadSellEligible = r1Verdict === 'pass' && r2Verdict === 'pass';

  return {
    studyId: args.studyId,
    preregRef: args.preregRef.trim(),
    pairs,
    pairSummaries,
    r1Verdict,
    r2Verdict,
    r3Verdict,
    launchpadSellEligible,
    r4ExternalNote:
      'R4(AI 유입 증명)는 D-MOMENT와 관제 화면에서만 산출·조회하며 이 저장소는 fan_aggregate를 받지 않습니다.',
    postHocNotes: [...(args.postHocNotes ?? [])],
    modelChangeSegments: (args.modelChangeSegments ?? []).map((seg) => ({ ...seg })),
    createdAt: args.nowIso,
  };
}

function mapVerdictToControlTowerRowStatus(verdict: NewcomerHypothesisVerdict): {
  status: 'pending' | 'passed' | 'hold';
  verdictLabel: string;
  dataKind: '계산값' | '측정 안 함';
} {
  if (verdict === 'pass') {
    return { status: 'passed', verdictLabel: '통과', dataKind: '계산값' };
  }
  if (verdict === 'fail') {
    return { status: 'hold', verdictLabel: '미달', dataKind: '계산값' };
  }
  return { status: 'pending', verdictLabel: '대기', dataKind: '측정 안 함' };
}

/**
 * 관제 CT-S08(RookieProofRow) 규격에 맞춘 R1~R3 행만 생성한다.
 * R4(AI 유입 증명)는 D-MOMENT 전담이며 이 함수는 절대 R4를 내보내지 않는다.
 */
export function buildControlTowerRookieProofRows(
  study: NewcomerStudyRecord,
  revision = 'r1'
): ControlTowerRookieProofRow[] {
  const r1 = mapVerdictToControlTowerRowStatus(study.r1Verdict);
  const r2 = mapVerdictToControlTowerRowStatus(study.r2Verdict);
  const r3 = mapVerdictToControlTowerRowStatus(study.r3Verdict);

  return [
    {
      rowId: 'R1',
      sourceSystem: 'kplacelab',
      titleKo: 'R1 · 정확 프로필률(L1) 8주 비교',
      status: r1.status,
      verdictLabel: r1.verdictLabel,
      sourceRef: study.preregRef,
      revision,
      dataKind: r1.dataKind,
      updatedAt: study.createdAt,
      owner: '측정 책임자',
      nextAction: study.r1Verdict === 'pass' ? 'R2 조건 함께 확인' : '평가 질문 풀 결과 재점검',
    },
    {
      rowId: 'R2',
      sourceSystem: 'kplacelab',
      titleKo: 'R2 · 스타 페이지·디스패치 인용',
      status: r2.status,
      verdictLabel: r2.verdictLabel,
      sourceRef: study.preregRef,
      revision,
      dataKind: r2.dataKind,
      updatedAt: study.createdAt,
      owner: '측정 책임자',
      nextAction: study.launchpadSellEligible ? '데뷔 런치패드 판매 조건 충족' : '인용 출처 추적 계속',
    },
    {
      rowId: 'R3',
      sourceSystem: 'kplacelab',
      titleKo: 'R3 · 반영 지연 중앙값 단축',
      status: r3.status,
      verdictLabel: r3.verdictLabel,
      sourceRef: study.preregRef,
      revision,
      dataKind: r3.dataKind,
      updatedAt: study.createdAt,
      owner: '분석자',
      nextAction: '지연 일수 중앙값 추이 확인',
    },
  ];
}

export function buildNewcomerChart(args: {
  cycleId: string;
  candidates: readonly NewcomerChartCandidate[];
  policyOverride?: boolean;
}): NewcomerChartResult {
  const entries: NewcomerChartEntry[] = [];
  const excluded: NewcomerChartExcludedEntry[] = [];

  for (const c of args.candidates) {
    assertRankingScopeBoundary({ rankingKind: 'kpop', entityRef: c.entityId });
    if (c.entityType === 'solo' && (c.isMinor || c.hasMinorMember)) {
      throw new MinorIndividualRankingForbiddenError();
    }
    if (c.debutMonths < 0 || c.debutMonths >= NEWCOMER_MAX_DEBUT_MONTHS_EXCLUSIVE) {
      excluded.push({ entityId: c.entityId, reason: '데뷔 24개월 이상 (24개월 정확 경계 제외)' });
      continue;
    }
    if (c.previousL0 === null || c.previousL1 === null) {
      excluded.push({ entityId: c.entityId, reason: '지난달 측정 없음' });
      continue;
    }
    if (c.currentL0 === null || c.currentL1 === null) {
      excluded.push({ entityId: c.entityId, reason: '이번 달 측정 없음' });
      continue;
    }
    const l0Delta = Number((c.currentL0 - c.previousL0).toFixed(4));
    const l1Delta = Number((c.currentL1 - c.previousL1).toFixed(4));
    if (!(l0Delta > 0 && l1Delta > 0)) {
      excluded.push({ entityId: c.entityId, reason: '존재 인지율(L0)과 정확 프로필률(L1)이 함께 오르지 않음' });
      continue;
    }

    entries.push({
      entityId: c.entityId,
      entityName: c.entityName,
      debutMonths: c.debutMonths,
      l0Delta,
      l1Delta,
      combinedGain: Number(((l0Delta + l1Delta) / 2).toFixed(4)),
      firstAppearedInRecommendations: c.firstAppearedInRecommendations,
    });
  }

  entries.sort(
    (a, b) => b.combinedGain - a.combinedGain || a.entityId.localeCompare(b.entityId)
  );

  return {
    cycleId: args.cycleId,
    sortMetricId: 'l0_l1_co_gain',
    status: isKaiRankingOutputUnlocked(args.policyOverride) ? 'draft' : 'hold',
    entries,
    excluded,
  };
}
