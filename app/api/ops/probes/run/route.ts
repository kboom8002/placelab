// app/api/ops/probes/run/route.ts
// FR-121 · INV-6 · INV-7 · INV-9 · INV-10 · INV-13: 운영 전용 정본 프로브 회차 적재 및 무프롬프트 페이로드 생성 API
import { NextRequest, NextResponse } from 'next/server';
import { parseAppRoles, hasAnyRole } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import {
  buildPrecisionResponsesPayload,
  persistProbeTrialResult,
} from '@/lib/jeongdap/probe-repository';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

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
    const body = await req.json();
    if (body?.action === 'build_payload') {
      const payload = buildPrecisionResponsesPayload(
        String(body.questionText ?? ''),
        body.model ? String(body.model) : undefined
      );
      return NextResponse.json({ ok: true, payload });
    }

    const saved = await persistProbeTrialResult({
      roundId: String(body.roundId ?? ''),
      setId: String(body.setId ?? ''),
      instanceId: String(body.instanceId ?? ''),
      rep: Number(body.rep ?? 1),
      aiService: String(body.aiService ?? ''),
      modelVersion: String(body.modelVersion ?? ''),
      webSearch: Boolean(body.webSearch ?? true),
      language: String(body.language ?? 'ko'),
      measuredOn: String(
        body.measuredOn ?? new Date().toISOString().slice(0, 10)
      ),
      rawAnswerText: String(body.rawAnswerText ?? ''),
      minimalQuote: body.minimalQuote ? String(body.minimalQuote) : undefined,
      s1InSearch: Boolean(body.s1InSearch),
      s2Cited: Boolean(body.s2Cited),
      s3FirstOfficial: Boolean(body.s3FirstOfficial),
      s4Verdict: body.s4Verdict ?? 'unverifiable',
      harmRiskFlag: Boolean(body.harmRiskFlag),
    });

    return NextResponse.json({ ok: true, ...saved }, { status: 201 });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Probe execution failed';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
