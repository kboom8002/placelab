// app/api/ops/rankings/publish/route.ts
// KRWP03 · FR-KR-07, FR-KR-10, FR-KR-13, FR-KR-14 (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import { handleOpsRankingsPublishPost } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return handleOpsRankingsPublishPost(req);
}
