// app/api/v1/probes/route.ts
// FR-124 · FR-125 · ADR-0031 · ADR-0039:
// 외부 정동·사실 프로브 접수 API (Bearer 신원 분리 · 멱등성 · DB 실패 차단 · Prefer: respond-async 202)

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  createSupabaseServiceProbeStore,
  executeServiceProbe,
  IdempotencyConflictError,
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
    scope: 'v1_probes',
    subject: ip,
    maxHits: 30,
    windowSec: 600,
  });
  if (!rl.allowed) {
    return NextResponse.json({ error: 'Rate limit exceeded' }, { status: 429 });
  }

  try {
    const caller = authenticateServiceCaller(req, ip);
    const body = await req.json();

    const contractHeader = req.headers.get('x-kpl-contract-version');
    const contractVersion = contractHeader === '1.1' ? 'v1.1' : 'v1';
    const preferAsync =
      (req.headers.get('prefer') ?? '').toLowerCase().includes('respond-async') ||
      req.nextUrl.searchParams.get('mode') === 'async';
    const requireRealEvidence = req.headers.get('x-kpl-strict-evidence') === '1';
    const idempotencyKey = req.headers.get('idempotency-key') ?? undefined;

    const result = await executeServiceProbe(
      body,
      {
        opaqueCallerRef: caller.opaqueCallerRef,
        callerIdentityHash: caller.callerIdentityHash,
      },
      {
        contractVersion,
        idempotencyKey,
        asyncMode: preferAsync,
        requireRealEvidence,
        store: createSupabaseServiceProbeStore(),
      }
    );

    const status =
      result.idempotentReplay ? 200 : preferAsync || result.status === 'queued' ? 202 : 201;
    return NextResponse.json(result, { status });
  } catch (err) {
    if (err instanceof ServiceAuthError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof IdempotencyConflictError) {
      return NextResponse.json({ ok: false, error: err.message }, { status: 409 });
    }
    if (err instanceof ServicePersistenceError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    const status = err instanceof ZodError ? 422 : 422;
    const message = err instanceof Error ? err.message : 'Invalid ProbeRequest';
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
