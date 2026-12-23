// app/api/v1/rankings/ingest/route.ts
// KRWP01 · KR-04 · KR-08: 공동 계약 1.1 수신 엔드포인트
import { NextRequest } from 'next/server';
import { handleV1RankingsIngestPost } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return handleV1RankingsIngestPost(req);
}
