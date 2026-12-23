import { NextRequest } from 'next/server';
import { handleStudyRemeasurePost } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyRemeasurePost(req, context.params.id);
}
