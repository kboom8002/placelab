import { NextRequest } from 'next/server';
import { handleStudyRunStatusGet } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(
  req: NextRequest,
  context: { params: { id: string; runId: string } }
) {
  return handleStudyRunStatusGet(req, context.params.id, context.params.runId);
}
