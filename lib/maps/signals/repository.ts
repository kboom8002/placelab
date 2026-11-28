// lib/maps/signals/repository.ts
// 서버 전용 저장·조회 계층 (createAdminClient 사용 · 클라이언트 번들 진입 금지)
// 출처: docs/answerray/spec/03_COLLECTOR_LENS1.md §3, spec/04 §5, spec/05 §4, AWP01 · AWP04

import { createAdminClient } from '@/lib/supabase/server';
import type { MapsIntervention } from '@/lib/maps/core/types';
import {
  evaluateDeploymentVerification,
  type DeploymentVerificationOutcome,
} from './artifacts';
import {
  FactResult,
  PageSignal,
  type FactResult as FactResultType,
  type PageSignal as PageSignalType,
} from './contract';

export class SignalForbiddenError extends Error {
  readonly status = 403;
  constructor(message = '해당 테넌트의 구성원이 아닙니다 (WP00 F-3)') {
    super(message);
    this.name = 'SignalForbiddenError';
  }
}

export interface StoredPageSignalRow extends PageSignalType {
  signal_id: string;
  tenant_id: string;
  entity_id: string | null;
  fact_results: Array<Omit<FactResultType, 'prop_key'> & { prop_key?: string }>;
}

/**
 * 요청 사용자가 대상 테넌트의 구성원인지 확인한다 (WP00 F-3).
 */
export async function assertTenantMember(
  tenantId: string,
  userId: string
): Promise<void> {
  if (!tenantId || !userId) {
    throw new SignalForbiddenError();
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('maps_tenant_members')
    .select('tenant_id')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .maybeSingle();

  if (error || !data) {
    throw new SignalForbiddenError();
  }
}

/**
 * 요청 사용자가 대상 테넌트의 쓰기 가능 구성원(client_owner, client_editor)인지 확인한다 (FR-114).
 */
export async function assertTenantWriteMember(
  tenantId: string,
  userId: string
): Promise<void> {
  if (!tenantId || !userId) {
    throw new SignalForbiddenError();
  }
  const admin = createAdminClient();
  const { data, error } = await admin
    .from('maps_tenant_members')
    .select('tenant_id, role')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .in('role', ['client_owner', 'client_editor'])
    .maybeSingle();

  if (error || !data) {
    throw new SignalForbiddenError(
      '해당 테넌트의 편집 권한(client_owner · client_editor)이 없습니다 (FR-114)'
    );
  }
}

/**
 * 신호 1행 + 정본 사실 대조 N행을 단일 트랜잭션 RPC로 추가 전용 저장한다 (ARAY-INV-02, AWP01).
 */
export async function insertPageSignal(params: {
  tenantId: string;
  entityId?: string | null;
  signal: PageSignalType;
  facts: readonly FactResultType[];
}): Promise<{ signalId: string }> {
  const validSignal = PageSignal.parse(params.signal);
  const validFacts = params.facts.map((f) => FactResult.parse(f));

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('insert_maps_page_signal_bundle', {
    p_signal: {
      tenant_id: params.tenantId,
      entity_id: params.entityId ?? null,
      ...validSignal,
    },
    p_facts: validFacts.map((f) => ({
      fact_version_id: f.fact_version_id,
      in_raw_text: f.in_raw_text,
      in_jsonld: f.in_jsonld,
      stale_prev_value_present: f.stale_prev_value_present,
      readable_as_text: f.readable_as_text,
    })),
  });

  if (error || !data) {
    throw new Error(
      `페이지 신호 저장 실패: ${error?.message ?? 'signal_id 미반환'}`
    );
  }

  return { signalId: String(data) };
}

/**
 * 테넌트 구성원임을 확인한 뒤 해당 테넌트의 최근 페이지 신호와 사실 대조 목록을 조회한다 (spec/04 §5).
 */
export async function listSignalsForTenant(params: {
  tenantId: string;
  userId: string;
  entityId?: string;
  limit?: number;
}): Promise<StoredPageSignalRow[]> {
  await assertTenantMember(params.tenantId, params.userId);

  const admin = createAdminClient();
  let query = admin
    .from('maps_page_signals')
    .select(
      `
      signal_id,
      tenant_id,
      entity_id,
      target_url,
      host,
      collected_at,
      method_version,
      collector_ua,
      robots_self_allowed,
      robots_search_index,
      robots_user_fetch,
      robots_training,
      robots_undetermined_reason,
      sitemap_declared,
      http_status,
      fetch_error,
      body_sha256,
      body_bytes,
      metrics,
      noindex,
      jsonld_present,
      jsonld_valid,
      jsonld_types,
      spa_shell_suspected,
      image_dominant_suspected,
      jsonld_only_numbers,
      maps_page_signal_facts (
        fact_version_id,
        in_raw_text,
        in_jsonld,
        stale_prev_value_present,
        readable_as_text
      )
    `
    )
    .eq('tenant_id', params.tenantId)
    .order('collected_at', { ascending: false })
    .limit(Math.min(Math.max(params.limit ?? 50, 1), 200));

  if (params.entityId) {
    query = query.eq('entity_id', params.entityId);
  }

  const { data, error } = await query;
  if (error) {
    throw new Error(`페이지 신호 조회 실패: ${error.message}`);
  }

  return (data ?? []).map((row: Record<string, unknown>) => {
    const rawFacts = Array.isArray(row.maps_page_signal_facts)
      ? (row.maps_page_signal_facts as Array<Record<string, unknown>>)
      : [];
    return {
      signal_id: String(row.signal_id),
      tenant_id: String(row.tenant_id),
      entity_id: row.entity_id ? String(row.entity_id) : null,
      method_version: String(row.method_version),
      collector_ua: row.collector_ua as PageSignalType['collector_ua'],
      target_url: String(row.target_url),
      host: String(row.host),
      collected_at: new Date(String(row.collected_at)).toISOString(),
      robots_self_allowed:
        typeof row.robots_self_allowed === 'boolean'
          ? row.robots_self_allowed
          : null,
      robots_search_index:
        row.robots_search_index as PageSignalType['robots_search_index'],
      robots_user_fetch:
        row.robots_user_fetch as PageSignalType['robots_user_fetch'],
      robots_training: row.robots_training as PageSignalType['robots_training'],
      robots_undetermined_reason:
        (row.robots_undetermined_reason as PageSignalType['robots_undetermined_reason']) ??
        null,
      sitemap_declared: Boolean(row.sitemap_declared),
      http_status:
        typeof row.http_status === 'number' ? row.http_status : null,
      fetch_error:
        (row.fetch_error as PageSignalType['fetch_error']) ?? null,
      body_sha256: row.body_sha256 ? String(row.body_sha256) : null,
      body_bytes: typeof row.body_bytes === 'number' ? row.body_bytes : null,
      metrics: (row.metrics as PageSignalType['metrics']) ?? null,
      noindex: typeof row.noindex === 'boolean' ? row.noindex : null,
      jsonld_present:
        typeof row.jsonld_present === 'boolean' ? row.jsonld_present : null,
      jsonld_valid:
        typeof row.jsonld_valid === 'boolean' ? row.jsonld_valid : null,
      jsonld_types: Array.isArray(row.jsonld_types)
        ? (row.jsonld_types as string[])
        : [],
      spa_shell_suspected:
        row.spa_shell_suspected as PageSignalType['spa_shell_suspected'],
      image_dominant_suspected:
        row.image_dominant_suspected as PageSignalType['image_dominant_suspected'],
      jsonld_only_numbers: Array.isArray(row.jsonld_only_numbers)
        ? (row.jsonld_only_numbers as string[])
        : [],
      fact_results: rawFacts.map((f) => ({
        fact_version_id: String(f.fact_version_id),
        in_raw_text: f.in_raw_text as FactResultType['in_raw_text'],
        in_jsonld: f.in_jsonld as FactResultType['in_jsonld'],
        stale_prev_value_present:
          f.stale_prev_value_present as FactResultType['stale_prev_value_present'],
        readable_as_text:
          f.readable_as_text as FactResultType['readable_as_text'],
      })),
    };
  });
}

/**
 * spec/05 §4.1: 생성된 실행물 해시를 maps_interventions 에 기록한다.
 */
export async function recordIntervention(params: {
  tenantId: string;
  userId: string;
  gapTaskId: string;
  actionType: MapsIntervention['actionType'];
  targetUrl: string;
  artifactHash: string;
  createdBy: string;
  notes?: string;
}): Promise<{ interventionId: string }> {
  await assertTenantMember(params.tenantId, params.userId);
  const admin = createAdminClient();
  const interventionId = `int-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const { error } = await admin.from('maps_interventions').insert({
    intervention_id: interventionId,
    tenant_id: params.tenantId,
    gap_task_id: params.gapTaskId,
    action_type: params.actionType,
    target_url: params.targetUrl,
    artifact_hash: params.artifactHash,
    notes: params.notes ?? null,
    created_by: params.createdBy,
  });

  if (error) {
    throw new Error(`개입 기록 실패: ${error.message}`);
  }
  return { interventionId };
}

/**
 * spec/05 §4.2: 배포 완료 표시 시 간극 작업을 deployed_waiting_remeasure 로 바꾸고 재수집 작업을 큐에 넣는다.
 */
export async function markDeployed(params: {
  tenantId: string;
  userId: string;
  gapTaskId: string;
  entityId: string;
  targetUrl: string;
}): Promise<{ jobId: string }> {
  await assertTenantMember(params.tenantId, params.userId);
  const admin = createAdminClient();

  const { error: taskErr } = await admin
    .from('maps_gap_tasks')
    .update({ status: 'deployed_waiting_remeasure' })
    .eq('tenant_id', params.tenantId)
    .eq('gap_task_id', params.gapTaskId);

  if (taskErr) {
    throw new Error(`간극 작업 상태 갱신 실패: ${taskErr.message}`);
  }

  const { data: jobRow, error: jobErr } = await admin
    .from('maps_jobs')
    .insert({
      tenant_id: params.tenantId,
      job_type: 'page_signal_collect',
      status: 'queued',
      payload: {
        entityId: params.entityId,
        urls: [params.targetUrl],
      },
    })
    .select('job_id')
    .single();

  if (jobErr || !jobRow) {
    throw new Error(`재수집 작업 등록 실패: ${jobErr?.message ?? 'job_id 없음'}`);
  }

  return { jobId: String(jobRow.job_id) };
}

/**
 * spec/05 §4.3~4.5: 재수집 신호로 배포 반영 여부를 검증하고 확인된 경우에만 verified_crawl_at 을 기록한다.
 * 미확인 시 간극 작업을 자동 종료하지 않는다.
 */
export async function verifyDeployment(params: {
  tenantId: string;
  userId: string;
  interventionId: string;
  baselineMethodVersion?: string | null;
  targetFactVersionIds?: readonly string[];
}): Promise<DeploymentVerificationOutcome> {
  await assertTenantMember(params.tenantId, params.userId);
  const admin = createAdminClient();

  const { data: intervention, error: intErr } = await admin
    .from('maps_interventions')
    .select('intervention_id, tenant_id, action_type, target_url')
    .eq('tenant_id', params.tenantId)
    .eq('intervention_id', params.interventionId)
    .single();

  if (intErr || !intervention) {
    throw new Error(`개입 이력 조회 실패: ${intErr?.message ?? params.interventionId}`);
  }

  const signals = await listSignalsForTenant({
    tenantId: params.tenantId,
    userId: params.userId,
    limit: 20,
  });
  const latestForUrl = signals.find(
    (s) => s.target_url === String(intervention.target_url)
  );
  if (!latestForUrl) {
    return { verified: false, verifiedCrawlAt: null };
  }

  const {
    signal_id: _sid,
    tenant_id: _tid,
    entity_id: _eid,
    fact_results: rawFactRows,
    ...pureSignal
  } = latestForUrl;

  const outcome = evaluateDeploymentVerification({
    actionType: intervention.action_type as MapsIntervention['actionType'],
    baselineMethodVersion: params.baselineMethodVersion,
    recollectedSignal: pureSignal,
    recollectedFacts: rawFactRows.map((f) => ({
      fact_version_id: f.fact_version_id,
      prop_key: f.prop_key ?? 'prop',
      in_raw_text: f.in_raw_text,
      in_jsonld: f.in_jsonld,
      stale_prev_value_present: f.stale_prev_value_present,
      readable_as_text: f.readable_as_text,
    })),
    targetFactVersionIds: params.targetFactVersionIds,
  });

  if (outcome.verified && outcome.verifiedCrawlAt) {
    const { error: updErr } = await admin
      .from('maps_interventions')
      .update({ verified_crawl_at: outcome.verifiedCrawlAt })
      .eq('tenant_id', params.tenantId)
      .eq('intervention_id', params.interventionId);

    if (updErr) {
      throw new Error(`verified_crawl_at 갱신 실패: ${updErr.message}`);
    }
  }

  return outcome;
}
