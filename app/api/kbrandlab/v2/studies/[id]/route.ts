import { NextRequest } from 'next/server';
import { handleStudyDetailGet } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest, context: { params: { id: string } }) {
  return handleStudyDetailGet(req, context.params.id);
}
