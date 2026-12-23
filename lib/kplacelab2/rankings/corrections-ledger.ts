// lib/kplacelab2/rankings/corrections-ledger.ts
// KRWP03 · FR-KR-11 · K-AI 순위 전용 정정 원장 (옛 URL 정정 안내 · 첫 3회 발표 2건 block 경보)

import crypto from 'node:crypto';
import { buildChartSubjectRef, validateOpsEventV11 } from './stability-gate';
import type { RankingLedgerStore } from './store';
import type { KaiRankingKind, OpsEventV11Record, RankingCorrectionRecord } from './types';

export const EARLY_CYCLES_LIMIT = 3;
export const EARLY_CORRECTIONS_BLOCK_THRESHOLD = 2;

export async function fileRankingCorrection(
  input: {
    correctionId?: string;
    cycleId: string;
    cycleSequence: number;
    rankingKind: KaiRankingKind;
    chartId: string;
    oldUrl: string;
    reason: string;
    createdAt?: string;
  },
  store: RankingLedgerStore
): Promise<RankingCorrectionRecord> {
  const record: RankingCorrectionRecord = {
    correctionId: input.correctionId ?? `kr-corr-${crypto.randomBytes(5).toString('hex')}`,
    cycleId: input.cycleId,
    cycleSequence: Math.max(1, Math.floor(input.cycleSequence)),
    rankingKind: input.rankingKind,
    chartId: input.chartId,
    oldUrl: input.oldUrl,
    status: 'open',
    reason: input.reason,
    updatedSummary: null,
    resolvedAt: null,
    createdAt: input.createdAt ?? new Date().toISOString(),
  };
  await store.saveCorrection(record);
  return record;
}

export async function resolveRankingCorrection(args: {
  correctionId: string;
  updatedSummary: string;
  occurredAt: string;
  correlationId: string;
  scopeId: string;
  store: RankingLedgerStore;
}): Promise<{
  correction: RankingCorrectionRecord;
  resolvedCountTotal: number;
  resolvedCountInEarlyCycles: number;
  blockEvent: OpsEventV11Record | null;
}> {
  const existing = await args.store.getCorrection(args.correctionId);
  if (!existing) {
    throw new Error(`정정 기록(${args.correctionId})을 찾을 수 없습니다`);
  }

  const updated: RankingCorrectionRecord = {
    ...existing,
    status: 'resolved',
    updatedSummary: args.updatedSummary,
    resolvedAt: args.occurredAt,
  };
  await args.store.saveCorrection(updated);

  // 해당 차트가 저장되어 있으면 retracted 상태로 전환해 옛 URL 정정 안내로 표시한다.
  const latestChart = await args.store.getLatestChartCalculation(
    existing.rankingKind,
    existing.cycleId,
    existing.chartId
  );
  if (latestChart) {
    await args.store.saveChartCalculation({
      ...latestChart,
      status: 'retracted',
      holdReasons: [`정정 확정(${updated.correctionId}): ${args.updatedSummary}`],
      metadata: {
        ...latestChart.metadata,
        updatedAt: args.occurredAt,
      },
    });
  }

  const all = await args.store.listCorrections(existing.rankingKind);
  const resolvedAll = all.filter((c) => c.status === 'resolved');
  const resolvedEarly = resolvedAll.filter((c) => c.cycleSequence <= EARLY_CYCLES_LIMIT);

  let blockEvent: OpsEventV11Record | null = null;
  if (resolvedEarly.length >= EARLY_CORRECTIONS_BLOCK_THRESHOLD) {
    blockEvent = validateOpsEventV11({
      record_id: `kpl-ev-${crypto.randomBytes(6).toString('hex')}`,
      contract_version: '1.1',
      producer: 'kplacelab',
      correlation_id: args.correlationId,
      scope_id: args.scopeId,
      effective_at: args.occurredAt,
      recorded_at: args.occurredAt,
      payload: {
        event_type: 'guardrail.violation',
        severity: 'block',
        subject_refs: [
          buildChartSubjectRef(existing.rankingKind, existing.chartId, existing.cycleId),
        ],
        metric: {
          name: 'early_cycle_correction_count',
          value: resolvedEarly.length,
          threshold: EARLY_CORRECTIONS_BLOCK_THRESHOLD,
        },
        message_code: 'early_cycle_corrections_limit',
        occurred_at: args.occurredAt,
        contains_personal_data: false,
      },
    });
    await args.store.saveOpsEvent(blockEvent, 'open');
  }

  return {
    correction: updated,
    resolvedCountTotal: resolvedAll.length,
    resolvedCountInEarlyCycles: resolvedEarly.length,
    blockEvent,
  };
}
