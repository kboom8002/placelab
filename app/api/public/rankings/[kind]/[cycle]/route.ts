// app/api/public/rankings/[kind]/[cycle]/route.ts
// KRWP02 · FR-KR-01, FR-KR-02 · ADR-0046 미채택 시 HOLD 반환 (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import { handlePublicRankingChartGet } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  ctx: { params: { kind: string; cycle: string } }
) {
  return handlePublicRankingChartGet(req, ctx.params);
}
