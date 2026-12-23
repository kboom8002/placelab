import { NextRequest } from 'next/server';
import { handleOpsKpl2Get, handleOpsKpl2Patch } from '@/lib/kplacelab2/route-handlers';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  return handleOpsKpl2Get(req);
}

export async function PATCH(req: NextRequest) {
  return handleOpsKpl2Patch(req);
}
