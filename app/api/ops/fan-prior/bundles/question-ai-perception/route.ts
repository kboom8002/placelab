// app/api/ops/fan-prior/bundles/question-ai-perception/route.ts
// FPWP01 · FR-FP-02 · FR-FP-03: question_ai_perception 묶음 조립 API (운영 전용 · 기능 플래그 OFF 기본)
import { NextRequest } from 'next/server';
import { handleFanPriorBundlePost } from '@/lib/fan-prior/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return handleFanPriorBundlePost(req);
}
