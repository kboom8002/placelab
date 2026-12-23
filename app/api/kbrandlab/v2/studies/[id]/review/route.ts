import { NextRequest } from 'next/server';
import { handleStudyReviewGet, handleStudyReviewPost } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyReviewGet(req, context.params.id);
}

export async function POST(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyReviewPost(req, context.params.id);
}
