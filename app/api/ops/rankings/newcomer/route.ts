// app/api/ops/rankings/newcomer/route.ts
// KRWP05 · FR-KR-16 · 신인 증명 8주 비교·신인 차트 API (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import {
  handleOpsRankingsNewcomerGet,
  handleOpsRankingsNewcomerPost,
} from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleOpsRankingsNewcomerGet(req);
}

export async function POST(req: NextRequest) {
  return handleOpsRankingsNewcomerPost(req);
}
