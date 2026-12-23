// lib/kplacelab2/rankings/model-change.ts
// KRWP02 · FR-KR-06 · 모델 판본 변경 감지 · 전월 대비 제거 · model.changed 경고 이벤트

import crypto from 'node:crypto';
import { buildChartSubjectRef, validateOpsEventV11 } from './stability-gate';
import type {
  KaiRankingKind,
  ModelVersionChange,
  OpsEventV11Record,
  RankedChartRow,
} from './types';

export function detectModelVersionChanges(
  previousModels: Record<string, string> | undefined,
  currentModels: Record<string, string>
): ModelVersionChange[] {
  if (!previousModels) return [];
  const changes: ModelVersionChange[] = [];
  const engines = new Set([...Object.keys(previousModels), ...Object.keys(currentModels)]);

  for (const engine of Array.from(engines).sort()) {
    const prev = previousModels[engine];
    const curr = currentModels[engine];
    if (prev !== undefined && curr !== undefined && prev !== curr) {
      changes.push({ engine, previousVersion: prev, currentVersion: curr });
    }
  }
  return changes;
}

/**
 * 모델 판본 변경이 있으면 모든 행에서 전월 대비 필드(previousRank, rankDelta, estimateDelta)를 제거한다.
 */
export function stripMomComparisonOnModelChange(
  rows: readonly RankedChartRow[],
  changes: readonly ModelVersionChange[]
): { rows: RankedChartRow[]; momComparisonOmitted: boolean } {
  if (changes.length === 0) {
    return { rows: rows.map((r) => ({ ...r })), momComparisonOmitted: false };
  }

  const cleaned = rows.map((row) => {
    const next: RankedChartRow = {
      entityId: row.entityId,
      entityName: row.entityName,
      rank: row.rank,
      isTied: row.isTied,
      sortMetric: row.sortMetric,
      sideMetrics: row.sideMetrics,
    };
    return next;
  });

  return { rows: cleaned, momComparisonOmitted: true };
}

export function buildModelChangedOpsEvent(args: {
  recordId?: string;
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  correlationId: string;
  scopeId: string;
  changes: readonly ModelVersionChange[];
  occurredAt: string;
  recordedAt?: string;
}): OpsEventV11Record {
  const event: OpsEventV11Record = {
    record_id: args.recordId ?? `kpl-ev-${crypto.randomBytes(6).toString('hex')}`,
    contract_version: '1.1',
    producer: 'kplacelab',
    correlation_id: args.correlationId,
    scope_id: args.scopeId,
    effective_at: args.occurredAt,
    recorded_at: args.recordedAt ?? args.occurredAt,
    payload: {
      event_type: 'model.changed',
      severity: 'warn',
      subject_refs: [buildChartSubjectRef(args.rankingKind, args.chartId, args.cycleId)],
      metric: {
        name: 'changed_engine_count',
        value: args.changes.length,
        threshold: 0,
      },
      message_code: 'model_version_changed',
      occurred_at: args.occurredAt,
      contains_personal_data: false,
    },
  };
  return validateOpsEventV11(event);
}
