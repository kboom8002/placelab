// app/api/ops/rankings/prenotice/route.ts
// KRWP03 · FR-KR-10 (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import { handleOpsRankingsPrenoticePost } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return handleOpsRankingsPrenoticePost(req);
}
