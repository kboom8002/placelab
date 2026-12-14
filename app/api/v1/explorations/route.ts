// app/api/v1/explorations/route.ts
// FR-129 · ADR-0041 · K08:
// 비브랜드 민간 주제 탐색 API (공공기관·목표 URL 주입 차단, 미확인/출처 군집/누락 조건 분리)

import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import {
  ServicePersistenceError,
  submitTopicExploration,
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
    scope: 'v1_explorations',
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
    const result = await submitTopicExploration(body, {
      opaqueCallerRef: caller.opaqueCallerRef,
      callerIdentityHash: caller.callerIdentityHash,
    });
    return NextResponse.json({ ok: true, ...result }, { status: 202 });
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
    const status = err instanceof ZodError ? 422 : 422;
    const message = err instanceof Error ? err.message : 'Invalid TopicExplorationRequest';
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
