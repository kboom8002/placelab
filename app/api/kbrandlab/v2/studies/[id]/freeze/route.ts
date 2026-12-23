import { NextRequest } from 'next/server';
import { handleStudyFreezePost } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyFreezePost(req, context.params.id);
}
