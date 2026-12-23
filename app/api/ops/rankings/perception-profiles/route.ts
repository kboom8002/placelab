// app/api/ops/rankings/perception-profiles/route.ts
// KRWP06 · FR-KR-17 · ai_perception_profile 1.1 및 질문 은행 전환일 설정 API (HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import {
  handleOpsRankingsPerceptionProfilesGet,
  handleOpsRankingsPerceptionProfilesPost,
} from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleOpsRankingsPerceptionProfilesGet(req);
}

export async function POST(req: NextRequest) {
  return handleOpsRankingsPerceptionProfilesPost(req);
}
