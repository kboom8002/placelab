// app/api/v1/corrections/route.ts
// FR-124 · ADR-0033 · ADR-0037: 민간 브랜드 소유자 정정 요청 API (svc_corrections 격리 저장)
import { NextRequest, NextResponse } from 'next/server';
import {
  ServicePersistenceError,
  submitServiceCorrection,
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
    scope: 'v1_corrections',
    subject: ip,
    maxHits: 15,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const caller = authenticateServiceCaller(req, ip);
    const body = await req.json();
    const correlationId =
      req.headers.get('x-correlation-id')?.trim() ||
      `corr_${Date.now()}`;
    const saved = await submitServiceCorrection(
      body,
      {
        opaqueCallerRef: caller.opaqueCallerRef,
        callerIdentityHash: caller.callerIdentityHash,
      },
      correlationId
    );
    return NextResponse.json({ ok: true, ...saved }, { status: 201 });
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
      err instanceof Error ? err.message : 'Invalid CorrectionRequest';
    return NextResponse.json({ ok: false, error: message }, { status: 422 });
  }
}
