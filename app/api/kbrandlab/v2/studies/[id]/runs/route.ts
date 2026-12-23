import { NextRequest } from 'next/server';
import { handleStudyRunsPost } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyRunsPost(req, context.params.id);
}
