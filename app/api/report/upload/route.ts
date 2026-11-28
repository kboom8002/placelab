// app/api/report/upload/route.ts
// 제보 증빙 스크린샷 업로드 API — 매직바이트 서명 검증(SVG XSS 원천 차단) + 원자적 레이트리밋 (SEC-05, FR-115)

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';

type SafeImageFormat = {
  mime: 'image/png' | 'image/jpeg' | 'image/webp';
  ext: 'png' | 'jpg' | 'webp';
};

function detectSafeRasterImage(buf: Buffer): SafeImageFormat | null {
  if (buf.length < 12) return null;

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return { mime: 'image/png', ext: 'png' };
  }

  // JPEG: FF D8 FF
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return { mime: 'image/jpeg', ext: 'jpg' };
  }

  // WEBP: "RIFF" .... "WEBP"
  if (
    buf.slice(0, 4).toString('ascii') === 'RIFF' &&
    buf.slice(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mime: 'image/webp', ext: 'webp' };
  }

  return null;
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const quota = await consumeRateLimit({
      scope: 'citizen_report_upload',
      subject: clientIp,
      maxHits: 10,
      windowSec: 600,
    });

    if (!quota.allowed) {
      return NextResponse.json(
        { error: '업로드 요청 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.' },
        {
          status: 429,
          headers: { 'Retry-After': String(quota.retryAfterSec) },
        }
      );
    }

    const formData = await req.formData();
    const file = formData.get('file') as File | null;

    if (!file) {
      return NextResponse.json(
        { error: '업로드할 파일이 없습니다.' },
        { status: 400 }
      );
    }

    if (file.size > 5 * 1024 * 1024) {
      return NextResponse.json(
        { error: '파일 용량은 5MB 이하여야 합니다.' },
        { status: 400 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const detected = detectSafeRasterImage(buffer);
    if (!detected) {
      return NextResponse.json(
        {
          error:
            'PNG, JPG, WebP 비트맵 이미지만 업로드할 수 있습니다 (SVG 및 비정상 파일 차단).',
        },
        { status: 400 }
      );
    }

    const rand = crypto.randomBytes(6).toString('hex');
    const filename = `report-${Date.now()}-${rand}.${detected.ext}`;

    try {
      const admin = createAdminClient();
      const { data, error } = await admin.storage
        .from('citizen-screenshots')
        .upload(filename, buffer, {
          contentType: detected.mime,
          upsert: false,
        });

      if (!error && data) {
        const { data: publicUrlData } = admin.storage
          .from('citizen-screenshots')
          .getPublicUrl(filename);
        return NextResponse.json({
          success: true,
          url: publicUrlData.publicUrl,
        });
      }
    } catch {
      // Storage 버킷 미구성 시 안전한 식별자만 반환
    }

    return NextResponse.json(
      {
        error: '현재 증빙 스토리지가 준비되지 않았습니다. 텍스트 요약만으로 먼저 제보하실 수 있습니다.',
      },
      { status: 503 }
    );
  } catch (err) {
    const message = err instanceof Error ? err.message : '업로드 처리 중 오류 발생';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
