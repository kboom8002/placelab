// app/api/v1/prereg/route.ts
// FR-124 · ADR-0032: 공유 사전 등록 레지스트리 등록 및 열람 API
import { NextRequest, NextResponse } from 'next/server';
import { getCanonicalPreregistrations } from '@/lib/governance/evidence-ledger';
import {
  ServicePersistenceError,
  submitServicePrereg,
} from '@/lib/gap-service';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';
import {
  authenticateServiceCaller,
  ServiceAuthError,
} from '@/lib/security/service-caller-auth';

export async function GET(req: NextRequest) {
  const ownerFilter = req.nextUrl.searchParams.get('owner_system');
  const all = getCanonicalPreregistrations();
  const filtered = ownerFilter
    ? all.filter((item) => item.owner_system === ownerFilter)
    : all;

  return NextResponse.json({
    ok: true,
    count: filtered.length,
    records: filtered,
  });
}

export async function POST(req: NextRequest) {
  const ip = extractTrustedClientIp(req);
  const rl = await consumeRateLimit({
    scope: 'v1_prereg',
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
    const saved = await submitServicePrereg(body, {
      opaqueCallerRef: caller.opaqueCallerRef,
      callerIdentityHash: caller.callerIdentityHash,
    });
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
      err instanceof Error ? err.message : 'Invalid PreregSubmission';
    return NextResponse.json({ ok: false, error: message }, { status: 422 });
  }
}
