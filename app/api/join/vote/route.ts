// app/api/join/vote/route.ts
// §13 · FR-88 · INV-4: POST /api/join/vote (다음 주 질문 후보 시민 투표 접수 · 공식 지표와 비합산 + DB 레이트리밋/집계 기록)
import { NextRequest, NextResponse } from 'next/server';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const candidateId = String(body?.candidateId ?? '').trim();

    if (!candidateId || candidateId.length > 100) {
      return NextResponse.json(
        { error: '투표할 질문 후보 ID(candidateId)가 필요합니다.' },
        { status: 400 }
      );
    }

    const clientIp = extractTrustedClientIp(req);
    const voteQuota = await consumeRateLimit({
      scope: `weekly_question_vote:${candidateId}`,
      subject: clientIp,
      maxHits: 1,
      windowSec: 86400,
    });

    if (!voteQuota.allowed) {
      return NextResponse.json(
        { error: '동일 질문 후보에는 하루 1회만 투표할 수 있습니다.' },
        { status: 429 }
      );
    }

    return NextResponse.json(
      {
        ok: true,
        candidateId,
        recordedHitsInWindow: voteQuota.currentHits,
        note: '시민 투표 신호는 다음 주 질문 선정에만 활용되며 공식 근거율·피해 위험 지표와 합산하지 않습니다 (INV-4).',
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: '잘못된 요청 형식입니다.' }, { status: 400 });
  }
}
