// app/api/workspace/signals/route.ts
// 고객사 워크스페이스 페이지 신호 및 진단 근거 조회 API (구성원 검증 필수 — WP00 F-3 해소)
// 출처: ADR-0035, ADR-0036, spec/04_DIAGNOSIS_INTEGRATION.md §5, AWP03

import { NextRequest, NextResponse } from 'next/server';
import {
  listSignalsForTenant,
  SignalForbiddenError,
} from '@/lib/maps/signals/repository';
import { ANSWERRAY_UI_COPY } from '@/lib/maps/signals/copy';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }

  const tenantId = (req.nextUrl.searchParams.get('tenantId') ?? '').trim();
  const entityId =
    (req.nextUrl.searchParams.get('entityId') ?? '').trim() || undefined;

  if (!tenantId) {
    return NextResponse.json(
      { ok: false, error: 'tenantId 파라미터가 필요합니다.' },
      { status: 400 }
    );
  }

  try {
    const signals = await listSignalsForTenant({
      tenantId,
      userId: user.id,
      entityId,
    });

    return NextResponse.json({
      ok: true,
      tenantId,
      signals,
      limits: {
        lens1: ANSWERRAY_UI_COPY['limit.lens1'],
        noPromise: ANSWERRAY_UI_COPY['limit.no_promise'],
      },
    });
  } catch (err) {
    if (err instanceof SignalForbiddenError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: 403 }
      );
    }
    const message = err instanceof Error ? err.message : '신호 조회 실패';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
