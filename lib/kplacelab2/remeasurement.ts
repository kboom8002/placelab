// lib/kplacelab2/remeasurement.ts
// P09 · FR-142 · ADR-0042:
// BSW 후속 과제/대조군 반환, 고객 질문-공개 패널 오염 차단, 전후 공통 조건 비교,
// 교란 사건(광고·모델 변경) 겹침 시 인과 문구 차단(QA-43), 이중차분 + 선행 추세(QA-44), 정정 리다이렉션

import type { SealedSnapshotRecord } from './exports';

export class RemeasurementPolicyError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'RemeasurementPolicyError';
  }
}

export class PublicPanelContaminationError extends RemeasurementPolicyError {
  constructor(questionId: string) {
    super(
      'PUBLIC_PANEL_CONTAMINATION_BLOCKED',
      `고객 개선용 질문(${questionId})으로 공개 패널을 변경하거나 추가할 수 없습니다 (P09)`
    );
    this.name = 'PublicPanelContaminationError';
  }
}

export interface BswFeedbackReturnPackage {
  studyId: string;
  workspaceId: string;
  targetPool: 'client_improvement_only';
  errorCauses: Array<{ slotId: string; causeCode: string; evidenceRef: string }>;
  followupTasks: Array<{ taskId: string; owner: string; action: string; dueAt: string }>;
  controlCohortRefs: string[];
}

/**
 * P09: 고객 개선용 질문이 공개 질문 풀을 오염시키지 못하도록 차단하고 BSW 후속 과제를 반환한다.
 */
export function buildBswReturnPackage(params: {
  studyId: string;
  workspaceId: string;
  targetPool: 'public_panel' | 'client_improvement_only';
  clientQuestionIds: readonly string[];
  errorCauses: Array<{ slotId: string; causeCode: string; evidenceRef: string }>;
  followupTasks: Array<{ taskId: string; owner: string; action: string; dueAt: string }>;
  controlCohortRefs: string[];
}): BswFeedbackReturnPackage {
  if (params.targetPool === 'public_panel' && params.clientQuestionIds.length > 0) {
    throw new PublicPanelContaminationError(params.clientQuestionIds[0]);
  }
  return {
    studyId: params.studyId,
    workspaceId: params.workspaceId,
    targetPool: 'client_improvement_only',
    errorCauses: params.errorCauses,
    followupTasks: params.followupTasks,
    controlCohortRefs: params.controlCohortRefs,
  };
}

export interface ConfounderEvent {
  eventId: string;
  type: 'ad_campaign' | 'model_change' | 'comeback' | 'closure' | 'indexing_delay';
  startIso: string;
  endIso: string;
  description: string;
}

const CAUSAL_CLAIM_PATTERNS = [
  '원인으로 상승',
  '개선 효과로',
  '때문에 증가',
  '인과적',
  'caused the increase',
  'due to our fix',
];

/**
 * P09 · QA-43 · QA-44:
 * - 전후 공통 조건 패널 교집합만 비교하고 탈락률(dropoutRate)을 계산
 * - 광고·모델 변경 등 교란 사건이 수정 기간과 겹치면 인과 문구를 차단 (QA-43)
 * - 개선군(+19%p) vs 대조군(+6%p) -> 차이 13%p 및 선행 추세(parallel trends) 검사 수행 (QA-44)
 */
export function evaluatePrePostRemeasurement(params: {
  prePanelKeys: readonly string[];
  postPanelKeys: readonly string[];
  preTreatedRate: number;
  postTreatedRate: number;
  preControlRate: number;
  postControlRate: number;
  /** 선행 기간(t-2 -> t-1)의 처치군·대조군 변화량 */
  preTrendTreatedDelta?: number;
  preTrendControlDelta?: number;
  preTrendTolerancePp?: number;
  interventionStartIso: string;
  interventionEndIso: string;
  confounders: readonly ConfounderEvent[];
  indexingLagHours: number;
  proposedNarrative?: string;
}): {
  commonPanelKeys: string[];
  dropoutRate: number;
  treatedDeltaPp: number;
  controlDeltaPp: number;
  didPp: number;
  overlappingConfounders: ConfounderEvent[];
  parallelTrendsPassed: boolean;
  preTrendGapPp: number | null;
  causalClaimAllowed: boolean;
  causalBlockReasons: string[];
  indexingLagHours: number;
} {
  const postSet = new Set(params.postPanelKeys);
  const commonPanelKeys = params.prePanelKeys.filter((k) => postSet.has(k));
  const dropoutRate =
    params.prePanelKeys.length > 0
      ? Number(
          ((params.prePanelKeys.length - commonPanelKeys.length) / params.prePanelKeys.length).toFixed(4)
        )
      : 0;

  const treatedDeltaPp = Number(((params.postTreatedRate - params.preTreatedRate) * 100).toFixed(2));
  const controlDeltaPp = Number(((params.postControlRate - params.preControlRate) * 100).toFixed(2));
  const didPp = Number((treatedDeltaPp - controlDeltaPp).toFixed(2));

  const intStart = Date.parse(params.interventionStartIso);
  const intEnd = Date.parse(params.interventionEndIso);
  const overlappingConfounders = params.confounders.filter((c) => {
    const cStart = Date.parse(c.startIso);
    const cEnd = Date.parse(c.endIso);
    return cStart <= intEnd && cEnd >= intStart;
  });

  const tolerance = params.preTrendTolerancePp ?? 3.0;
  let preTrendGapPp: number | null = null;
  let parallelTrendsPassed = true;
  if (
    typeof params.preTrendTreatedDelta === 'number' &&
    typeof params.preTrendControlDelta === 'number'
  ) {
    preTrendGapPp = Number(
      (Math.abs(params.preTrendTreatedDelta - params.preTrendControlDelta) * 100).toFixed(2)
    );
    parallelTrendsPassed = preTrendGapPp <= tolerance;
  }

  const causalBlockReasons: string[] = [];
  if (overlappingConfounders.length > 0) {
    causalBlockReasons.push(
      `CONFOUNDER_OVERLAP:${overlappingConfounders.map((c) => c.type).join(',')}`
    );
  }
  if (!parallelTrendsPassed) {
    causalBlockReasons.push(`PRE_TREND_DIVERGENCE:${preTrendGapPp}pp`);
  }
  if (commonPanelKeys.length === 0) {
    causalBlockReasons.push('NO_COMMON_PANEL');
  }

  const causalClaimAllowed = causalBlockReasons.length === 0;

  if (params.proposedNarrative && !causalClaimAllowed) {
    const lower = params.proposedNarrative.toLowerCase();
    if (CAUSAL_CLAIM_PATTERNS.some((p) => lower.includes(p.toLowerCase()))) {
      throw new RemeasurementPolicyError(
        'CAUSAL_NARRATIVE_BLOCKED',
        `교란 사건 또는 선행 추세 불일치(${causalBlockReasons.join(', ')})로 인과 문구 사용이 차단되었습니다 (QA-43)`
      );
    }
  }

  return {
    commonPanelKeys,
    dropoutRate,
    treatedDeltaPp,
    controlDeltaPp,
    didPp,
    overlappingConfounders,
    parallelTrendsPassed,
    preTrendGapPp,
    causalClaimAllowed,
    causalBlockReasons,
    indexingLagHours: params.indexingLagHours,
  };
}

/**
 * 자료 철회/정정 시 기존 스냅샷을 덮어쓰지 않고 정정 안내본(새 판본)으로 리다이렉션한다.
 */
export function retractAndSupersedeSnapshot(params: {
  oldSnapshot: SealedSnapshotRecord;
  newSnapshotId: string;
  reason: string;
  retractedAtIso?: string;
}): {
  oldSnapshotUpdated: SealedSnapshotRecord;
  redirectTarget: {
    status: 'RETRACTED_REDIRECT';
    fromSnapshotId: string;
    toSnapshotId: string;
    reason: string;
    noticePath: string;
  };
} {
  const retractedAt = params.retractedAtIso ?? new Date().toISOString();
  const oldSnapshotUpdated: SealedSnapshotRecord = {
    ...params.oldSnapshot,
    decision: 'HOLD',
    holdReasons: Array.from(new Set([...params.oldSnapshot.holdReasons, `RETRACTED:${params.reason}`])),
    retractedAt,
    retractionReason: params.reason,
    supersededBySnapshotId: params.newSnapshotId,
  };
  return {
    oldSnapshotUpdated,
    redirectTarget: {
      status: 'RETRACTED_REDIRECT',
      fromSnapshotId: params.oldSnapshot.snapshotId,
      toSnapshotId: params.newSnapshotId,
      reason: params.reason,
      noticePath: `/kbrandlab/v2?study=${params.oldSnapshot.studyId}&correction=${params.newSnapshotId}`,
    },
  };
}
