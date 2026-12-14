// app/api/v1/probes/[id]/attestations/route.ts
// FR-126 · ADR-0040 · K06:
// 승인된 민간 의뢰 전용 비공개 슬롯 판독 증표 조회 API (원문·테넌트·주문·예산·공공기관 단위 0건)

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
  if (process.env.KPL_SLOT_ATTESTATION_ENABLED === 'false') {
    return NextResponse.json(
      { ok: false, error: '슬롯 판독 증표 전달이 운영 제어 플래그로 일시 중지되었습니다.' },
      { status: 503 }
    );
  }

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
        { ok: false, error: '프로브를 찾을 수 없거나 증표 조회 권한이 없습니다.' },
        { status: 404 }
      );
    }

    return NextResponse.json({
      ok: true,
      contractVersion: 'slot-attestation-v1',
      probeId: job.probeId,
      correlationId: job.correlationId,
      targetType: job.targetType,
      targetRef: job.targetRef,
      internalState: job.internalState,
      attestations: job.attestations,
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
    const message = err instanceof Error ? err.message : 'Attestation lookup failed';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
