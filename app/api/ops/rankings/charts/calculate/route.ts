// app/api/ops/rankings/charts/calculate/route.ts
// KRWP02 · FR-KR-02, FR-KR-03, FR-KR-05, FR-KR-06 (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import { handleOpsRankingsChartCalculatePost } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return handleOpsRankingsChartCalculatePost(req);
}
