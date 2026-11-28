import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';
import { resolveCanonicalUnitId } from '@/lib/units/resolver';

const correctionSchema = z.object({
  unit_id: z.string().min(1, 'Unit ID is required'),
  description: z.string().min(10, 'Description must be at least 10 characters').max(4000),
  contact_email: z.string().email('Invalid email address').optional().or(z.literal('')),
  evidence_url: z.string().url('Invalid URL').optional().or(z.literal('')),
});

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const quota = await consumeRateLimit({
      scope: 'public_correction_submit',
      subject: clientIp,
      maxHits: 10,
      windowSec: 600,
    });
    if (!quota.allowed) {
      return NextResponse.json(
        { error: '요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.' },
        { status: 429, headers: { 'Retry-After': String(quota.retryAfterSec) } }
      );
    }

    const body = await req.json();
    const result = correctionSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: result.error.format() },
        { status: 400 }
      );
    }

    const canonicalUnitId =
      (await resolveCanonicalUnitId(result.data.unit_id)) ?? result.data.unit_id;

    const admin = createAdminClient();
    const { error } = await admin.from('corrections').insert({
      unit_id: canonicalUnitId,
      claim:
        result.data.description +
        (result.data.evidence_url ? `\n\nEvidence URL: ${result.data.evidence_url}` : ''),
      contact: result.data.contact_email || null,
      status: 'received',
    });

    if (error) {
      return NextResponse.json(
        { error: 'Failed to submit correction request' },
        { status: 500 }
      );
    }

    return NextResponse.json(
      {
        success: true,
        privacyNote:
          '연락처는 정정 회신 목적으로만 보관되며 6개월 경과 시 자동 파기됩니다 (AGENTS.md §5).',
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}
