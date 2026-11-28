// app/api/studio/free-check/route.ts
// MAPS 스토어프론트 무료 점검 API — 적격성 통과 시 요청자 도메인에 렌즈 1 단건 실행 (FR-112, AWP05)
// 근거: ADR-0026, ADR-0034, ADR-0035, INV-17, ARAY-INV-01 ~ 04, ARAY-INV-07, ARAY-INV-08

import { NextRequest, NextResponse } from 'next/server';
import type { MapsOrgType } from '@/lib/maps/core';
import { executeStudioFreeCheck } from '@/lib/maps/signals/fetcher';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      orgName?: string;
      orgType?: MapsOrgType;
      domain?: string;
      sponsorDisclosure?: string;
    };

    const forwarded = req.headers.get('x-forwarded-for') ?? '';
    const requesterIp =
      forwarded.split(',')[0].trim() ||
      req.headers.get('x-real-ip') ||
      'anonymous';

    const outcome = await executeStudioFreeCheck({
      orgName: body.orgName ?? '',
      orgType: body.orgType ?? 'enterprise',
      domain: body.domain ?? '',
      sponsorDisclosure: body.sponsorDisclosure ?? null,
      requesterIp,
    });

    return NextResponse.json(outcome.body, { status: outcome.httpStatus });
  } catch (err) {
    const message = err instanceof Error ? err.message : '무료 점검 실행 오류';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
