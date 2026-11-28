// app/api/ops-maps/signals/run/route.ts
// MAPS 운영자 전용 페이지 신호 작업 실행기 (maps_jobs 내 page_signal_collect 실행)
// 출처: ADR-0035 §5, spec/03_COLLECTOR_LENS1.md §4, AWP02
// 불변식: INV-5, INV-17, ARAY-INV-03, ARAY-INV-04, ARAY-INV-08 (결제 모듈 참조 없음)

import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, OPS_ROLES, parseAppRoles } from '@/lib/auth/roles';
import { factsAsOf } from '@/lib/maps/core/as-of';
import type {
  MapsConfirmLevel,
  MapsEligibilityStatus,
  MapsFactVersion,
} from '@/lib/maps/core/types';
import {
  collectPageSignalWithLens1,
  Lens1PreCollectError,
} from '@/lib/maps/signals/fetcher';
import type { CanonicalFactCandidate } from '@/lib/maps/signals/fact-match';
import { syncGapTasksWithPageSignal } from '@/lib/maps/signals/pipeline';
import { insertPageSignal } from '@/lib/maps/signals/repository';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

interface SignalJobPayload {
  entityId?: string;
  urls?: string[];
}

function mapDbFactRow(row: Record<string, unknown>): MapsFactVersion {
  return {
    factVersionId: String(row.fact_version_id),
    tenantId: String(row.tenant_id),
    entityId: String(row.entity_id),
    propKey: String(row.prop_key),
    valueNorm: (row.value_norm as MapsFactVersion['valueNorm']) ?? '',
    valueRaw: String(row.value_raw),
    unit: row.unit ? String(row.unit) : undefined,
    qualifiers: (row.qualifiers as Record<string, string>) ?? {},
    validFrom: new Date(String(row.valid_from)).toISOString(),
    validTo: row.valid_to ? new Date(String(row.valid_to)).toISOString() : null,
    recordedAt: new Date(String(row.recorded_at)).toISOString(),
    supersededAt: row.superseded_at
      ? new Date(String(row.superseded_at)).toISOString()
      : null,
    sourceUrl: String(row.source_url),
    sourceQuote: row.source_quote ? String(row.source_quote) : undefined,
    confirmLevel: row.confirm_level as MapsConfirmLevel,
    confirmedBy: row.confirmed_by ? String(row.confirmed_by) : undefined,
    confirmedAt: row.confirmed_at
      ? new Date(String(row.confirmed_at)).toISOString()
      : undefined,
    supersedesFactVersionId: row.supersedes_fact_version_id
      ? String(row.supersedes_fact_version_id)
      : null,
  };
}

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const roles = parseAppRoles(user.app_metadata);
  if (!hasAnyRole(roles, OPS_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  const admin = createAdminClient();
  const nowIso = new Date().toISOString();

  // 선택적 enqueue 요청 지원: { action: 'enqueue', tenantId, entityId, urls }
  if (req) {
    try {
      const body = (await req.json()) as {
        action?: 'enqueue' | 'run_next';
        tenantId?: string;
        entityId?: string;
        urls?: string[];
      };
      if (body?.action === 'enqueue' && body.tenantId) {
        const jobId = `job_sig_${Date.now()}`;
        const { error: enqErr } = await admin.from('maps_jobs').insert({
          job_id: jobId,
          tenant_id: body.tenantId,
          job_type: 'page_signal_collect',
          status: 'queued',
          payload: {
            entityId: body.entityId ?? 'ent_hanbit_main',
            urls: body.urls ?? [],
          },
          next_run_at: nowIso,
        });
        if (enqErr) {
          return NextResponse.json(
            { ok: false, error: enqErr.message },
            { status: 400 }
          );
        }
      }
    } catch {
      // 빈 본문(기존 POST() 호출) 허용
    }
  }

  // 실행 가능한 page_signal_collect 작업 1건 조회 및 상태 선점
  const { data: candidates, error: jobQueryErr } = await admin
    .from('maps_jobs')
    .select('job_id, tenant_id, payload, attempts, max_attempts')
    .eq('job_type', 'page_signal_collect')
    .eq('status', 'queued')
    .lte('next_run_at', nowIso)
    .order('next_run_at', { ascending: true })
    .limit(1);

  if (jobQueryErr) {
    return NextResponse.json(
      { ok: false, error: jobQueryErr.message },
      { status: 500 }
    );
  }

  const job = candidates?.[0];
  if (!job) {
    return NextResponse.json({ ok: true, processed: 0, message: '대기 중인 작업이 없습니다.' });
  }

  const nextAttempt = Number(job.attempts ?? 0) + 1;
  const { data: claimed, error: claimErr } = await admin
    .from('maps_jobs')
    .update({
      status: 'running',
      attempts: nextAttempt,
      locked_by: `ops:${user.id}`,
    })
    .eq('job_id', job.job_id)
    .eq('status', 'queued')
    .select('job_id')
    .maybeSingle();

  if (claimErr || !claimed) {
    return NextResponse.json({
      ok: true,
      processed: 0,
      message: '다른 실행기가 작업을 선점했습니다.',
    });
  }

  const payload = (job.payload ?? {}) as SignalJobPayload;
  const entityId = payload.entityId ?? null;

  try {
    const { data: tenantRow, error: tenantErr } = await admin
      .from('maps_tenants')
      .select('tenant_id, eligibility_status, primary_domain')
      .eq('tenant_id', job.tenant_id)
      .single();

    if (tenantErr || !tenantRow) {
      throw new Error(`테넌트 조회 실패: ${tenantErr?.message ?? job.tenant_id}`);
    }

    let officialDomains: string[] = [String(tenantRow.primary_domain)];
    let allFacts: MapsFactVersion[] = [];

    if (entityId) {
      const { data: entityRow } = await admin
        .from('maps_entities')
        .select('entity_id, official_domains')
        .eq('entity_id', entityId)
        .eq('tenant_id', job.tenant_id)
        .maybeSingle();

      if (entityRow && Array.isArray(entityRow.official_domains)) {
        officialDomains = Array.from(
          new Set([...officialDomains, ...(entityRow.official_domains as string[])])
        );
      }

      const { data: factRows } = await admin
        .from('maps_fact_versions')
        .select('*')
        .eq('tenant_id', job.tenant_id)
        .eq('entity_id', entityId);

      allFacts = (factRows ?? []).map((r) =>
        mapDbFactRow(r as Record<string, unknown>)
      );
    }

    const requestedUrls = Array.isArray(payload.urls) ? payload.urls : [];
    const targetUrls =
      requestedUrls.length > 0
        ? Array.from(new Set(requestedUrls))
        : Array.from(new Set(allFacts.map((f) => f.sourceUrl)));

    const savedSignalIds: string[] = [];

    for (const targetUrl of targetUrls) {
      const propKeysOnUrl = Array.from(
        new Set(
          allFacts
            .filter((f) => f.sourceUrl === targetUrl)
            .map((f) => f.propKey)
        )
      );

      const factCandidates: CanonicalFactCandidate[] = [];
      for (const pk of propKeysOnUrl) {
        if (!entityId) continue;
        const asOf = factsAsOf(allFacts, entityId, pk, nowIso);
        if (asOf.activeFact && asOf.activeFact.sourceUrl === targetUrl) {
          factCandidates.push({
            fact_version_id: asOf.activeFact.factVersionId,
            prop_key: pk,
            value_raw: asOf.activeFact.valueRaw,
            prev_value_raw:
              asOf.expiredFactsBeforeObservedAt[0]?.valueRaw ?? null,
          });
        }
      }

      const collected = await collectPageSignalWithLens1({
        eligibilityStatus: tenantRow.eligibility_status as MapsEligibilityStatus,
        allowedDomains: officialDomains,
        targetUrl,
        facts: factCandidates,
        collectedAt: nowIso,
      });

      const { signalId } = await insertPageSignal({
        tenantId: String(job.tenant_id),
        entityId,
        signal: collected.pageSignal,
        facts: collected.factResults,
      });

      await syncGapTasksWithPageSignal({
        tenantId: String(job.tenant_id),
        entityId,
        signalId,
        signal: collected.pageSignal,
        factResults: collected.factResults,
        officialDomains,
      });

      savedSignalIds.push(signalId);
    }

    await admin
      .from('maps_jobs')
      .update({
        status: 'completed',
        last_error: null,
      })
      .eq('job_id', job.job_id);

    return NextResponse.json({
      ok: true,
      processed: 1,
      jobId: job.job_id,
      signalIds: savedSignalIds,
    });
  } catch (err) {
    if (
      err instanceof Lens1PreCollectError &&
      err.code === 'HOST_DAILY_LIMIT_EXCEEDED'
    ) {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      await admin
        .from('maps_jobs')
        .update({
          status: 'queued',
          next_run_at: tomorrow,
          last_error: err.message,
        })
        .eq('job_id', job.job_id);

      return NextResponse.json({
        ok: true,
        processed: 0,
        deferred: true,
        jobId: job.job_id,
      });
    }

    const msg = err instanceof Error ? err.message : String(err);
    await admin
      .from('maps_jobs')
      .update({
        status: 'failed',
        last_error: msg,
      })
      .eq('job_id', job.job_id);

    return NextResponse.json({ ok: false, error: msg }, { status: 422 });
  }
}
