// app/api/v1/probes/[id]/route.ts
// FR-125 · ADR-0039 · K02:
// 비동기 접수 프로브 상태 조회 API (원 의뢰 callerIdentityHash 소유권 검증 필수)

import { NextRequest, NextResponse } from 'next/server';
import {
  getServiceProbeStatusForCaller,
  ServicePersistenceError,
} from '@/lib/gap-service';
import { extractTrustedClientIp } from '@/lib/security/rate-limit';
import {
  authenticateServiceCaller,
  ServiceAuthError,
} from '@/lib/security/service-caller-auth';

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } }
) {
  try {
    const ip = extractTrustedClientIp(req);
    const caller = authenticateServiceCaller(req, ip);
    const job = await getServiceProbeStatusForCaller({
      probeId: params.id,
      caller: {
        opaqueCallerRef: caller.opaqueCallerRef,
        callerIdentityHash: caller.callerIdentityHash,
      },
    });

    if (!job) {
      return NextResponse.json(
        { ok: false, error: '프로브를 찾을 수 없거나 조회 권한이 없습니다.' },
        { status: 404 }
      );
    }

    if (job.resultSnapshot) {
      return NextResponse.json({
        ...job.resultSnapshot,
        internalState: job.internalState,
      });
    }

    return NextResponse.json({
      probeId: job.probeId,
      correlationId: job.correlationId,
      status: job.publicStatus,
      internalState: job.internalState,
      incompleteReasons: job.incompleteReasons,
      ...(job.resolvedQueriesCount > 0
        ? {
            denominators: {
              queries: job.resolvedQueriesCount,
              models: job.models.length,
              languages: job.languages.length,
              method_version: 'affect-v0.1',
              axisSchemaVersion: '5.0-candidate-1',
            },
          }
        : {}),
      completedAt: job.completedAt,
    });
  } catch (err) {
    if (err instanceof ServiceAuthError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: err.statusCode }
      );
    }
    if (err instanceof ServicePersistenceError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.statusCode }
      );
    }
    const message = err instanceof Error ? err.message : 'Lookup failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
