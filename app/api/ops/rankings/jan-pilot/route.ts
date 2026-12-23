// app/api/ops/rankings/jan-pilot/route.ts
// KRWP04 · FR-KR-15 · 1월 시험 계획·관문 0 판정표 API (실제 유료 AI 호출 0건, HTTP 메서드만 export)

import { NextRequest } from 'next/server';
import {
  handleOpsRankingsJanPilotGet,
  handleOpsRankingsJanPilotPost,
} from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleOpsRankingsJanPilotGet(req);
}

export async function POST(req: NextRequest) {
  return handleOpsRankingsJanPilotPost(req);
}
