// app/api/ops/rankings/customers/route.ts
// KRWP03 · FR-KR-09 · C07 측정 역할 고객 조회 차단 경계 (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import { handleOpsRankingsCustomersGet } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleOpsRankingsCustomersGet(req);
}
