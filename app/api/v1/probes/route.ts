// app/api/v1/probes/route.ts
// FR-124 · ADR-0031: 외부 정동·사실 프로브 서비스 엔드포인트 (테넌트 도메인 비저장 방화벽 + 점수/순위 키 거부)
import { NextRequest, NextResponse } from 'next/server';
import { ZodError } from 'zod';
import { executeServiceProbe } from '@/lib/gap-service';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';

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
    const body = await req.json();
    const callerRef = req.headers.get('x-caller-ref')?.trim() || ip;
    const result = await executeServiceProbe(body, callerRef);
    return NextResponse.json(result, { status: 201 });
  } catch (err) {
    const status = err instanceof ZodError ? 422 : 422;
    const message = err instanceof Error ? err.message : 'Invalid ProbeRequest';
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
