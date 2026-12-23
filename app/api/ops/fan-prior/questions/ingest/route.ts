// app/api/ops/fan-prior/questions/ingest/route.ts
// FPWP01 · FR-FP-01 · KRWP06 FR-KR-17: 옛 D-MOMENT 팬 질문 경로 (GET 읽기 전용 + 전환일/플래그 기반 POST 차단)
import { NextRequest } from 'next/server';
import {
  handleFanPriorQuestionsIngestGet,
  handleFanPriorQuestionsIngestPost,
} from '@/lib/fan-prior/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleFanPriorQuestionsIngestGet(req);
}

export async function POST(req: NextRequest) {
  return handleFanPriorQuestionsIngestPost(req);
}
