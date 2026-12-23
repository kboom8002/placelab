import { NextRequest } from 'next/server';
import { handleStudiesGet, handleStudiesPost } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleStudiesGet(req);
}

export async function POST(req: NextRequest) {
  return handleStudiesPost(req);
}
