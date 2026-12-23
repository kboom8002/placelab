import { NextRequest } from 'next/server';
import { handleStudyExportsGet, handleStudyExportsPost } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyExportsGet(req, context.params.id);
}

export async function POST(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyExportsPost(req, context.params.id);
}
