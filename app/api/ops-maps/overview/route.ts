// app/api/ops-maps/overview/route.ts
// MAPS 운영 어드민 콘솔(/ops/maps) 통합 상태 및 리포트 금칙어 발행 게이트 API (SEC-03 역할 검증 + 실DB 현황 병합)
// 근거: ADR-0026, ADR-0027, FR-102 ~ FR-106, FR-114, FR-122

import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, OPS_ROLES, parseAppRoles } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import {
  buildMapsWorkspaceSnapshot,
  lintMapsCopy,
  MAPS_SKU_CATALOG,
} from '@/lib/maps/core';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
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

  const snapshot = buildMapsWorkspaceSnapshot('tn_hanbit_clinic_demo');

  try {
    const admin = createAdminClient();
    const [{ count: jobsQueued }, { count: signalsCount }, { data: tenants }] =
      await Promise.all([
        admin
          .from('maps_jobs')
          .select('*', { count: 'exact', head: true })
          .eq('status', 'queued'),
        admin
          .from('maps_page_signals')
          .select('*', { count: 'exact', head: true }),
        admin
          .from('maps_tenants')
          .select('tenant_id, name, org_type, eligibility_status, primary_domain, active')
          .order('created_at', { ascending: false })
          .limit(20),
      ]);

    return NextResponse.json({
      canaryStatus: snapshot.canaryStatus,
      raterAgreement: snapshot.raterAgreement,
      skuCatalog: MAPS_SKU_CATALOG,
      observationsCount: snapshot.observations.length,
      judgmentsCount: snapshot.judgments.length,
      dbQueueDepth: jobsQueued ?? 0,
      dbSignalsCount: signalsCount ?? 0,
      tenants: tenants ?? [],
    });
  } catch {
    return NextResponse.json({
      canaryStatus: snapshot.canaryStatus,
      raterAgreement: snapshot.raterAgreement,
      skuCatalog: MAPS_SKU_CATALOG,
      observationsCount: snapshot.observations.length,
      judgmentsCount: snapshot.judgments.length,
      dbQueueDepth: 0,
      dbSignalsCount: 0,
      tenants: [],
    });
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

  const roles = parseAppRoles(user.app_metadata);
  if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      reportText?: string;
      isFictionalSample?: boolean;
      isUnconfirmedPricingCopy?: boolean;
      hasValidControlGroup?: boolean;
    };

    const lintResult = lintMapsCopy(body.reportText ?? '', {
      isFictionalSample: body.isFictionalSample,
      isUnconfirmedPricingCopy: body.isUnconfirmedPricingCopy,
      hasValidControlGroup: body.hasValidControlGroup,
    });

    return NextResponse.json({
      publishAllowed: lintResult.passed,
      lintResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Lint error';
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
