// app/api/v1/prereg/[id]/resolutions/route.ts
// FR-124 · ADR-0032: 공유 사전 등록 집계 해소(ResolutionRecord · 개인 식별자 0) 등록 API
import { NextRequest, NextResponse } from 'next/server';
import {
  recordServiceResolution,
  ServicePersistenceError,
} from '@/lib/gap-service';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';
import {
  authenticateServiceCaller,
  ServiceAuthError,
} from '@/lib/security/service-caller-auth';

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  const ip = extractTrustedClientIp(req);
  const rl = await consumeRateLimit({
    scope: 'v1_prereg_resolution',
    subject: ip,
    maxHits: 20,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    authenticateServiceCaller(req, ip);
    const body = await req.json();
    const result = await recordServiceResolution(params.id, body);
    return NextResponse.json({ ok: true, ...result }, { status: 201 });
  } catch (err) {
    if (err instanceof ServiceAuthError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof ServicePersistenceError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    const message =
      err instanceof Error ? err.message : 'Invalid ResolutionRecord';
    return NextResponse.json({ ok: false, error: message }, { status: 422 });
  }
}
