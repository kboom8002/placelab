// app/api/v1/prepost/route.ts
// FR-124 · ADR-0033: 발행 시점 등록 및 주기 전후 측정 시계열 API (인과 단정 금지)
import { NextRequest, NextResponse } from 'next/server';
import {
  BaselineValidationError,
  createPrepostSchedule,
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
    const caller = authenticateServiceCaller(req, ip);
    const body = await req.json();
    const created = await createPrepostSchedule(body, {
      opaqueCallerRef: caller.opaqueCallerRef,
      callerIdentityHash: caller.callerIdentityHash,
    });
    return NextResponse.json({ ok: true, ...created }, { status: 201 });
  } catch (err) {
    if (err instanceof ServiceAuthError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof BaselineValidationError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 422 });
    }
    if (err instanceof ServicePersistenceError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: err.statusCode });
    }
    const message =
      err instanceof Error ? err.message : 'Invalid PrepostSchedule';
    return NextResponse.json({ ok: false, error: message }, { status: 422 });
  }
}
