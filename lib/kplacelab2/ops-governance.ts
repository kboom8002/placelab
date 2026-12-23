// lib/kplacelab2/ops-governance.ts
// P10 · FR-143 · ADR-0042:
// 타 지역 템플릿 복제(관측 0·통계 비움·HOLD 강제, QA-45),
// 중단 플래그(Kill-switch: 신규 청구·배포 즉시 정지, 기존 증거 보존, QA-46), 운영자 경보 집계

import type { StudyRunRecord } from './execution-engine';
import type { TemporalFactRecord } from './facts-and-review';

export interface ClonedRegionStudy {
  workspaceId: string;
  studyId: string;
  sourceStudyId: string;
  region: string;
  state: 'DRAFT';
  decision: 'HOLD';
  holdReason: 'UNMEASURED_CLONED_REGION';
  territoryStructureOnly: {
    strata: string[];
    questionTemplates: string[];
    fieldSchemaKeys: string[];
  };
  observationsCount: 0;
  evidenceCount: 0;
  statistics: null;
  clonedAt: string;
}

/**
 * QA-45 · P10:
 * 제주 사계 등 검증된 지역의 설정·영토 구조만 새 지역으로 복제하고,
 * 과거 관측·증거·통계는 절대 복제하지 않으며 재검증 전 HOLD 로 봉인한다.
 */
export function cloneRegionTemplate(params: {
  sourceStudyId: string;
  newWorkspaceId: string;
  newStudyId: string;
  targetRegion: string;
  strata: readonly string[];
  questionTemplates: readonly string[];
  fieldSchemaKeys: readonly string[];
}): ClonedRegionStudy {
  return {
    workspaceId: params.newWorkspaceId,
    studyId: params.newStudyId,
    sourceStudyId: params.sourceStudyId,
    region: params.targetRegion,
    state: 'DRAFT',
    decision: 'HOLD',
    holdReason: 'UNMEASURED_CLONED_REGION',
    territoryStructureOnly: {
      strata: [...params.strata],
      questionTemplates: [...params.questionTemplates],
      fieldSchemaKeys: [...params.fieldSchemaKeys],
    },
    observationsCount: 0,
    evidenceCount: 0,
    statistics: null,
    clonedAt: new Date().toISOString(),
  };
}

export interface KillSwitchState {
  dispatchEnabled: boolean;
  exportEnabled: boolean;
  updatedBy: string;
  updatedAt: string;
  preservedEvidenceRefs: string[];
}

/**
 * QA-46 · P10:
 * 실행 중 중단 플래그가 OFF 되면 신규 청구·신규 시도·신규 공개 배포를 즉시 중단하되,
 * 이미 수집·저장된 증거와 채택 슬롯은 그대로 보존한다.
 */
export class OpsKillSwitchController {
  private state: KillSwitchState = {
    dispatchEnabled: true,
    exportEnabled: true,
    updatedBy: 'system',
    updatedAt: new Date().toISOString(),
    preservedEvidenceRefs: [],
  };

  setFlags(params: {
    dispatchEnabled?: boolean;
    exportEnabled?: boolean;
    updatedBy: string;
    existingEvidenceRefs?: readonly string[];
  }): KillSwitchState {
    if (params.dispatchEnabled !== undefined) {
      this.state.dispatchEnabled = params.dispatchEnabled;
    }
    if (params.exportEnabled !== undefined) {
      this.state.exportEnabled = params.exportEnabled;
    }
    this.state.updatedBy = params.updatedBy;
    this.state.updatedAt = new Date().toISOString();
    if (params.existingEvidenceRefs) {
      this.state.preservedEvidenceRefs = Array.from(
        new Set([...this.state.preservedEvidenceRefs, ...params.existingEvidenceRefs])
      );
    }
    return { ...this.state };
  }

  isDispatchAllowed(): boolean {
    return this.state.dispatchEnabled;
  }

  isExportAllowed(): boolean {
    return this.state.exportEnabled;
  }

  getState(): KillSwitchState {
    return { ...this.state };
  }
}

export function buildOpsAlertsSummary(params: {
  runs: readonly StudyRunRecord[];
  facts: readonly TemporalFactRecord[];
  nowIso?: string;
}) {
  const nowMs = Date.parse(params.nowIso ?? new Date().toISOString());
  const budgetWarnings = params.runs
    .filter((r) => r.budget.limitUsd > 0 && (r.budget.settledUsd + r.budget.reservedUsd) / r.budget.limitUsd >= 0.85)
    .map((r) => ({
      runId: r.runId,
      studyId: r.studyId,
      utilizationPct: Number(
        (((r.budget.settledUsd + r.budget.reservedUsd) / r.budget.limitUsd) * 100).toFixed(1)
      ),
    }));

  const resumableFailedRuns = params.runs
    .filter((r) => r.slots.some((s) => s.status === 'failed' || s.status === 'unattempted'))
    .map((r) => ({
      runId: r.runId,
      failedCount: r.slots.filter((s) => s.status === 'failed').length,
      unattemptedCount: r.slots.filter((s) => s.status === 'unattempted').length,
    }));

  const expiringOrWithdrawnFacts = params.facts
    .filter(
      (f) =>
        f.withdrawnAt !== null ||
        (f.expiresAt !== null && Date.parse(f.expiresAt) <= nowMs + 7 * 86400_000)
    )
    .map((f) => ({
      factId: f.factId,
      revision: f.revision,
      withdrawnAt: f.withdrawnAt,
      expiresAt: f.expiresAt,
    }));

  return {
    budgetWarnings,
    resumableFailedRuns,
    expiringOrWithdrawnFacts,
  };
}
