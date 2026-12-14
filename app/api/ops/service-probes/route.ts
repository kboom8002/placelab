// app/api/ops/service-probes/route.ts
// FR-129 · K08: 운영자 전용 비공개 민간 프로브 관제 · 미완료 사유 조회 · 편집회의 후속 결정 기록 API
// 보안 경계: OPS_ROLES(조회) · OPS_WRITE_ROLES(결정 변경). 공공 측정 트랙과 완전히 분리된다.

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { hasAnyRole, OPS_ROLES, parseAppRoles } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import { ServicePersistenceError } from '@/lib/gap-service';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

function getOpsAdminClient() {
  try {
    return createAdminClient();
  } catch {
    throw new ServicePersistenceError(
      '운영 관제 영속 원장 연결을 초기화할 수 없습니다 (K08)',
      503
    );
  }
}

const TriageUpdateSchema = z
  .object({
    probeId: z.string().trim().min(1),
    triageAction: z.enum([
      'verify_source',
      'update_existing_answer',
      'reobserve_model',
      'hold',
    ]),
    triageNote: z.string().trim().min(3).max(1000),
    triageOwner: z.string().trim().min(1).max(100),
    nextReviewAt: z.string().datetime({ offset: true }),
  })
  .strict();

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

  try {
    const admin = getOpsAdminClient();
    const [{ data: jobs }, { data: explorations }] = await Promise.all([
      admin
        .from('svc_probe_jobs')
        .select(
          'probe_id, correlation_id, target_type, target_ref, probe_set_kind, probe_set_ref, resolved_queries_count, models, languages, internal_state, public_status, incomplete_reasons, triage_action, triage_note, triage_owner, next_review_at, created_at, completed_at'
        )
        .order('created_at', { ascending: false })
        .limit(50),
      admin
        .from('svc_topic_explorations')
        .select(
          'exploration_id, correlation_id, prereg_id, topic_domain, models, languages, self_citation_applicability, missing_conditions, unverifiable_reasons, status, created_at'
        )
        .order('created_at', { ascending: false })
        .limit(20),
    ]);

    const jobList = jobs ?? [];
    const summaryCounts = {
      queued: jobList.filter((j) => j.internal_state === 'queued').length,
      unattemptedHold: jobList.filter((j) => j.internal_state === 'hold_unresolved_ref').length,
      failed: jobList.filter((j) => j.internal_state === 'failed').length,
      partial: jobList.filter((j) => j.internal_state === 'partial').length,
      running: jobList.filter((j) => j.internal_state === 'running').length,
      completed: jobList.filter((j) => j.internal_state === 'completed').length,
    };

    return NextResponse.json({
      ok: true,
      summaryCounts,
      jobs: jobList,
      explorations: explorations ?? [],
    });
  } catch (err) {
    if (err instanceof ServicePersistenceError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : 'Service probe ops query failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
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
    const parsed = TriageUpdateSchema.parse(await req.json());
    const admin = getOpsAdminClient();
    const { data: updated, error } = await admin
      .from('svc_probe_jobs')
      .update({
        triage_action: parsed.triageAction,
        triage_note: parsed.triageNote,
        triage_owner: parsed.triageOwner,
        next_review_at: parsed.nextReviewAt,
        updated_at: new Date().toISOString(),
      })
      .eq('probe_id', parsed.probeId)
      .select(
        'probe_id, triage_action, triage_note, triage_owner, next_review_at'
      )
      .maybeSingle();

    if (error || !updated) {
      return NextResponse.json(
        { ok: false, error: error?.message ?? '대상 프로브 작업을 찾을 수 없습니다.' },
        { status: error ? 500 : 404 }
      );
    }

    return NextResponse.json({ ok: true, job: updated });
  } catch (err) {
    if (err instanceof ServicePersistenceError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    const message = err instanceof Error ? err.message : 'Invalid triage payload';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
