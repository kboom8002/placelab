// app/api/ops/rankings/inputs-manifest/route.ts
// KRWP01 · KR-01 · KR-08: 공개 계산 입력 목록(inputs.json) 생성 및 ADR-0046 잠금 확인 API
import { NextRequest } from 'next/server';
import { handleOpsRankingsInputsManifestPost } from '@/lib/kplacelab2/rankings/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  return handleOpsRankingsInputsManifestPost(req);
}
