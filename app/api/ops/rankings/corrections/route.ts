// app/api/ops/rankings/corrections/route.ts
// KRWP03 · FR-KR-11 (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import {
  handleOpsRankingsCorrectionsGet,
  handleOpsRankingsCorrectionsPost,
} from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleOpsRankingsCorrectionsGet(req);
}

export async function POST(req: NextRequest) {
  return handleOpsRankingsCorrectionsPost(req);
}
