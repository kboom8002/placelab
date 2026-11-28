// app/api/v1/prepost/route.ts
// FR-124 · ADR-0033: 발행 시점 등록 및 주기 전후 측정 시계열 API (인과 단정 금지)
import { NextRequest, NextResponse } from 'next/server';
import { createPrepostSchedule } from '@/lib/gap-service';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';

export async function POST(req: NextRequest) {
  const ip = extractTrustedClientIp(req);
  const rl = await consumeRateLimit({
    scope: 'v1_prepost',
    subject: ip,
    maxHits: 20,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const body = await req.json();
    const callerRef = req.headers.get('x-caller-ref')?.trim() || ip;
    const created = await createPrepostSchedule(body, callerRef);
    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Invalid PrepostSchedule';
    return NextResponse.json({ ok: false, error: message }, { status: 422 });
  }
}
