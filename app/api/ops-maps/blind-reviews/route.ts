// app/api/ops-maps/blind-reviews/route.ts
// FR-102 · FR-122 · MAPS-INV-11 · MAPS-INV-13:
// 블라인드 사람 판정 큐 조회(테넌트명·처리군·엔진 실명 가림) 및 Krippendorff α 계산 API

import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, OPS_ROLES, parseAppRoles } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import {
  buildMapsWorkspaceSnapshot,
  computeKrippendorffAlpha,
} from '@/lib/maps/core';
import { createClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const roles = parseAppRoles(user.app_metadata);
  if (!hasAnyRole(roles, OPS_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  const snap = buildMapsWorkspaceSnapshot('ten-seoulmiso');
  const officialDomainSet = new Set(snap.entity.officialDomains);
  // MAPS-INV-11: 판정자에게는 테넌트명·엔진 실명·시점을 가리고 블라인드 코드만 반환한다.
  const blindedItems = snap.observations.map((obs, idx) => ({
    blindItemId: `blind_${idx + 1}`,
    maskedEngineCode: obs.maskedEngineLabel,
    minimalQuote: obs.extractedClaims[0]?.contextSnippet ?? '',
    citationCount: obs.citations.length,
    hasOfficialCitation: obs.citations.some((c) => officialDomainSet.has(c.domain)),
  }));

  return NextResponse.json({
    ok: true,
    blindedItems,
    raterAgreement: snap.raterAgreement,
  });
}

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const roles = parseAppRoles(user.app_metadata);
  if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json()) as {
      ratingsByItem?: string[][];
      units?: Array<Record<string, string>>;
    };
    const matrix: string[][] = Array.isArray(body.ratingsByItem)
      ? body.ratingsByItem
      : Array.isArray(body.units)
        ? body.units.map((u) => Object.values(u).filter(Boolean))
        : [];
    const alphaResult = computeKrippendorffAlpha(matrix);
    return NextResponse.json({
      ok: true,
      alphaResult,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Invalid rating payload';
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}
