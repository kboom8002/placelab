// app/api/reports/[slug]/download/route.ts
// 공개 기술 안내서 마크다운 다운로드 API (INV-6 원문 JSON 비노출 · INV-17 2027-03 이전 실명 단위 비공개)

import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { isNamedUnitPublicationOpen } from '@/lib/constants/site';
import { getReportBySlug } from '@/lib/reports/diagnostic-reports';

export async function GET(
  request: NextRequest,
  { params }: { params: { slug: string } }
) {
  const report = getReportBySlug(params.slug);
  if (!report) {
    return NextResponse.json(
      { error: '보고서를 찾을 수 없습니다.' },
      { status: 404 }
    );
  }

  if (report.unitId && !isNamedUnitPublicationOpen()) {
    return NextResponse.json(
      {
        error:
          '1차 사전 등록 공표 약속(INV-17)에 따라 2027-03 이전에는 단위 실명 보고서를 내려받을 수 없습니다.',
      },
      { status: 403 }
    );
  }

  const format = request.nextUrl.searchParams.get('format') || 'md';
  if (format === 'json') {
    // INV-6: AI 응답 원문이 포함될 수 있는 원시 측정 JSON 파일은 공개 다운로드로 내보내지 않는다.
    return NextResponse.json(
      {
        error:
          'AI 응답 원문 보호 원칙(INV-6)에 따라 원시 응답 JSON 전문은 공개 다운로드로 제공하지 않습니다.',
      },
      { status: 403 }
    );
  }

  try {
    const mdFullPath = path.resolve(process.cwd(), report.reportPath);
    if (!fs.existsSync(mdFullPath)) {
      return NextResponse.json(
        { error: '마크다운 파일을 찾을 수 없습니다.' },
        { status: 404 }
      );
    }
    const mdContent = fs.readFileSync(mdFullPath, 'utf-8');
    const filename = path.basename(report.reportPath);

    return new NextResponse(mdContent, {
      headers: {
        'Content-Type': 'text/markdown; charset=utf-8',
        'Content-Disposition': `attachment; filename="${encodeURIComponent(filename)}"`,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : '서버 오류';
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
