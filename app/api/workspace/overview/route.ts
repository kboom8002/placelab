// app/api/workspace/overview/route.ts
// MAPS 고객사 워크스페이스 스냅샷 조회 및 이원 시간 정본 개정 API (SEC-03 테넌트 소속·쓰기 역할 검증 + 실DB 병합)
// 근거: ADR-0026, FR-98 ~ FR-102, FR-114, FR-122, MAPS-INV-03, MAPS-INV-04

import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, OPS_ROLES, parseAppRoles } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import {
  appendFactVersionRevision,
  buildMapsWorkspaceSnapshot,
  MAPS_SEED_FACT_VERSIONS,
} from '@/lib/maps/core';
import {
  assertTenantMember,
  assertTenantWriteMember,
  SignalForbiddenError,
} from '@/lib/maps/signals/repository';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const tenantId = (
    req.nextUrl.searchParams.get('tenantId') ?? 'tn_hanbit_clinic_demo'
  ).trim();
  const roles = parseAppRoles(user.app_metadata);

  try {
    if (!hasAnyRole(roles, OPS_ROLES)) {
      await assertTenantMember(tenantId, user.id);
    }

    const snapshot = buildMapsWorkspaceSnapshot(tenantId);

    // 실DB 정본·간극·최근 페이지 신호가 존재하면 함께 병합 반환
    try {
      const admin = createAdminClient();
      const [{ data: dbFacts }, { data: dbGaps }, { data: dbSignals }] =
        await Promise.all([
          admin
            .from('maps_fact_versions')
            .select('*')
            .eq('tenant_id', tenantId)
            .order('recorded_at', { ascending: false })
            .limit(50),
          admin
            .from('maps_gap_tasks')
            .select('*')
            .eq('tenant_id', tenantId)
            .order('priority', { ascending: false })
            .limit(50),
          admin
            .from('maps_page_signals')
            .select(
              'signal_id, target_url, collected_at, robots_search_index, robots_user_fetch, robots_training, undetermined_reason, readable_char_count, jsonld_blocks_count, has_noindex'
            )
            .eq('tenant_id', tenantId)
            .order('collected_at', { ascending: false })
            .limit(20),
        ]);

      return NextResponse.json({
        ...snapshot,
        dbConnected: true,
        dbFactCount: dbFacts?.length ?? 0,
        dbFacts: dbFacts ?? [],
        dbGapTasks: dbGaps ?? [],
        recentPageSignals: dbSignals ?? [],
      });
    } catch {
      return NextResponse.json({
        ...snapshot,
        dbConnected: false,
        dbFactCount: 0,
        dbFacts: [],
        dbGapTasks: [],
        recentPageSignals: [],
      });
    }
  } catch (err) {
    if (err instanceof SignalForbiddenError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: 403 }
      );
    }
    const message = err instanceof Error ? err.message : 'Internal error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = (await req.json()) as {
      tenantId?: string;
      entityId?: string;
      propKey?: string;
      action?: 'append_fact_revision';
      previousFactVersionId?: string;
      newValueNorm?: string | number | boolean | Record<string, unknown>;
      newValueRaw?: string;
      effectiveFromIso?: string;
      sourceUrl?: string;
      confirmedBy?: string;
    };

    const tenantId = (body.tenantId ?? 'tn_hanbit_clinic_demo').trim();
    const roles = parseAppRoles(user.app_metadata);
    if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
      if (hasAnyRole(roles, OPS_ROLES)) {
        return NextResponse.json(
          { ok: false, error: '읽기 전용 역할은 정본을 개정할 수 없습니다.' },
          { status: 403 }
        );
      }
      await assertTenantWriteMember(tenantId, user.id);
    }

    const prev =
      MAPS_SEED_FACT_VERSIONS.find(
        (f) => f.factVersionId === body.previousFactVersionId
      ) ?? MAPS_SEED_FACT_VERSIONS[1];

    const newFactId = `fv-rev-${Date.now()}`;
    const effectiveFrom = body.effectiveFromIso ?? new Date().toISOString();
    const recordedAt = new Date().toISOString();

    const updatedLedger = appendFactVersionRevision(MAPS_SEED_FACT_VERSIONS, {
      newFactVersionId: newFactId,
      previousFact: prev,
      newValueNorm:
        typeof body.newValueNorm === 'object'
          ? JSON.stringify(body.newValueNorm)
          : (body.newValueNorm ?? prev.valueNorm),
      newValueRaw: body.newValueRaw ?? prev.valueRaw,
      effectiveFromIso: effectiveFrom,
      recordedAtIso: recordedAt,
      sourceUrl: body.sourceUrl ?? prev.sourceUrl,
      confirmLevel: 'owner_signed',
      confirmedBy: body.confirmedBy ?? user.email ?? user.id,
    });

    const latestFact = updatedLedger[updatedLedger.length - 1];

    // 실DB maps_fact_versions 에 추가 전용(Append-only) INSERT 시도
    let persistedToDb = false;
    try {
      const admin = createAdminClient();
      const { error: insErr } = await admin.from('maps_fact_versions').insert({
        fact_version_id: newFactId,
        tenant_id: tenantId,
        entity_id: body.entityId ?? 'ent_hanbit_main',
        prop_key: body.propKey ?? 'saturday_hours',
        value_norm:
          typeof body.newValueNorm === 'object' && body.newValueNorm !== null
            ? body.newValueNorm
            : { value: latestFact.valueNorm },
        value_raw: latestFact.valueRaw,
        valid_from: effectiveFrom,
        recorded_at: recordedAt,
        source_url: latestFact.sourceUrl,
        confirm_level: 'owner_signed',
        confirmed_by: latestFact.confirmedBy,
        confirmed_at: recordedAt,
        supersedes_fact_version_id: body.previousFactVersionId ?? null,
      });
      persistedToDb = !insErr;
    } catch {
      persistedToDb = false;
    }

    return NextResponse.json({
      ok: true,
      persistedToDb,
      appendedCount: updatedLedger.length - MAPS_SEED_FACT_VERSIONS.length,
      latestFact,
    });
  } catch (err) {
    if (err instanceof SignalForbiddenError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: 403 }
      );
    }
    const message = err instanceof Error ? err.message : 'Invalid request';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
