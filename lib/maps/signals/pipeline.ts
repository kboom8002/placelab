// lib/maps/signals/pipeline.ts
// FR-122 · ADR-0034 ~ ADR-0036:
// 수집된 페이지 신호(PageSignal + FactResult[])를 MAPS 간극 작업(maps_gap_tasks)의 3값 원인 분해 및 Proof 연결과 결합한다.
// 불변식: ARAY-INV-08 / MAPS-INV-05 (결제 테이블·모듈 일체 비참조)

import { MAPS_STAGE_PRESCRIPTION_META } from '@/lib/maps/core/constants';
import type {
  MapsGapTask,
  MapsIntervention,
  MapsJudgment,
  MapsObservation,
} from '@/lib/maps/core/types';
import { createAdminClient } from '@/lib/supabase/server';
import {
  ARAY_LENS1_METHOD_VERSION,
  type FactResult,
  type PageSignal,
} from './contract';
import {
  buildProofLinkFromVerifiedSignals,
  type ProofLinkOutput,
} from './proof-link';
import {
  deriveObservedCapture,
  diagnoseFromCauseSignalTri,
  toCauseSignal,
} from './to-cause-signal';

export interface SyncedGapDiagnosisSummary {
  updatedGapTaskIds: string[];
  diagnosisStage: string;
  diagnosisBasis: string;
}

/**
 * 새로 저장된 페이지 신호 1건을 바탕으로 동일 테넌트·엔티티의 활성 간극 작업(maps_gap_tasks)에
 * 3값 원인 분해 결과(diagnosis_stage, prescription_code, diagnosis_basis, unknown_stages, diagnosis_notes, signal_ids)를 반영한다.
 */
export async function syncGapTasksWithPageSignal(params: {
  tenantId: string;
  entityId: string | null;
  signalId: string;
  signal: PageSignal;
  factResults: readonly FactResult[];
  officialDomains: readonly string[];
  recentObservations?: readonly MapsObservation[];
}): Promise<SyncedGapDiagnosisSummary> {
  const observedCapture = deriveObservedCapture(
    params.recentObservations ?? [],
    params.officialDomains
  );
  const causeTri = toCauseSignal(
    params.signal,
    params.factResults,
    observedCapture
  );
  const { full, summary } = diagnoseFromCauseSignalTri(causeTri);
  const stageMeta = MAPS_STAGE_PRESCRIPTION_META[summary.diagnosisStage];

  const updatedGapTaskIds: string[] = [];
  if (!params.entityId) {
    return {
      updatedGapTaskIds,
      diagnosisStage: summary.diagnosisStage,
      diagnosisBasis: summary.diagnosisBasis,
    };
  }

  const admin = createAdminClient();
  const propKeys = Array.from(
    new Set(params.factResults.map((f) => f.prop_key).filter(Boolean))
  );

  let query = admin
    .from('maps_gap_tasks')
    .select('gap_task_id, prop_key, signal_ids')
    .eq('tenant_id', params.tenantId)
    .eq('entity_id', params.entityId)
    .in('status', ['open', 'in_progress', 'deployed_waiting_remeasure']);

  if (propKeys.length > 0) {
    query = query.in('prop_key', propKeys);
  }

  const { data: tasks } = await query;
  for (const row of (tasks ?? []) as Array<Record<string, unknown>>) {
    const gapTaskId = String(row.gap_task_id);
    const prevIds = Array.isArray(row.signal_ids)
      ? (row.signal_ids as string[])
      : [];
    const mergedSignalIds = Array.from(new Set([...prevIds, params.signalId]));

    const { error } = await admin
      .from('maps_gap_tasks')
      .update({
        diagnosis_stage: summary.diagnosisStage,
        prescription_code:
          full.prescriptionCode ?? stageMeta.prescriptionCode,
        diagnosis_basis: summary.diagnosisBasis,
        unknown_stages: summary.unknownStages,
        diagnosis_notes: summary.notes,
        signal_ids: mergedSignalIds,
      })
      .eq('gap_task_id', gapTaskId);

    if (!error) {
      updatedGapTaskIds.push(gapTaskId);
    }
  }

  return {
    updatedGapTaskIds,
    diagnosisStage: summary.diagnosisStage,
    diagnosisBasis: summary.diagnosisBasis,
  };
}

/**
 * 테넌트·엔티티의 검증된 개입 이력(verified_crawl_at != null)과 판정 이력을 DB에서 읽어
 * 신호 변화 문단과 AI 답변 변화 문단이 분리된 ProofLinkOutput을 조립한다.
 */
export async function assembleTenantProofFromDb(params: {
  tenantId: string;
  entityId: string;
  preJudgments?: readonly MapsJudgment[];
  postJudgments?: readonly MapsJudgment[];
}): Promise<ProofLinkOutput> {
  const admin = createAdminClient();
  const [{ data: gapRows }, { data: invRows }, { data: factRows }] =
    await Promise.all([
      admin
        .from('maps_gap_tasks')
        .select('gap_task_id, prop_key')
        .eq('tenant_id', params.tenantId)
        .eq('entity_id', params.entityId),
      admin
        .from('maps_interventions')
        .select('*')
        .eq('tenant_id', params.tenantId),
      admin
        .from('maps_fact_versions')
        .select('prop_key')
        .eq('tenant_id', params.tenantId)
        .eq('entity_id', params.entityId),
    ]);

  const allPropKeys = Array.from(
    new Set((factRows ?? []).map((r) => String(r.prop_key)))
  );

  const gapTasks: Array<Pick<MapsGapTask, 'gapTaskId' | 'propKey'>> = (
    gapRows ?? []
  ).map((g) => ({
    gapTaskId: String(g.gap_task_id),
    propKey: String(g.prop_key),
  }));

  const interventions: MapsIntervention[] = (invRows ?? []).map(
    (inv: Record<string, unknown>) => ({
      interventionId: String(inv.intervention_id),
      tenantId: String(inv.tenant_id),
      gapTaskId: String(inv.gap_task_id ?? ''),
      actionType: inv.action_type as MapsIntervention['actionType'],
      targetUrl: String(inv.target_url),
      artifactHash: String(inv.artifact_hash),
      deployedAt: String(inv.deployed_at),
      verifiedCrawlAt: inv.verified_crawl_at
        ? String(inv.verified_crawl_at)
        : null,
      elapsedMinutes: Number(inv.elapsed_minutes ?? 30),
      estimatedCostKrw: Number(inv.estimated_cost_krw ?? 0),
      notes: String(inv.notes ?? ''),
      createdBy: String(inv.created_by ?? 'system'),
    })
  );

  return buildProofLinkFromVerifiedSignals({
    entityId: params.entityId,
    allPropKeys,
    gapTasks,
    interventions,
    preJudgments: params.preJudgments ?? [],
    postJudgments: params.postJudgments ?? [],
    methodVersion: ARAY_LENS1_METHOD_VERSION,
  });
}
