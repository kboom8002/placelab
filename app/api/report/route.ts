// app/api/report/route.ts
// 시민 제보(Floor Hunter) 접수 및 공개 목록 API (INV-4, INV-6, INV-7, INV-18, AGENTS.md §5)

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  createCitizenReport,
  getAllCitizenReports,
} from '@/lib/crowdsource/report-aggregator';
import { validateCitizenReportScope } from '@/lib/jeongdap';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';

const reportSchema = z.object({
  unitId: z.string().min(1, '대상 지자체는 필수입니다.'),
  scopeCategory: z.string().optional(),
  promptUsed: z.string().min(3, '프롬프트 내용을 최소 3자 이상 입력해 주세요.'),
  aiResponseSummary: z
    .string()
    .min(5, 'AI 응답 내용을 5자 이상 요약해 주세요.')
    .max(2000, 'AI 응답 요약은 2000자 이하여야 합니다 (INV-6: 원문 전문 게시 금지).'),
  aiService: z.string().min(1, 'AI 서비스명은 필수입니다 (INV-7).'),
  modelVersion: z.string().optional(),
  webSearch: z.boolean({ required_error: '웹 검색 여부는 필수 조건입니다 (INV-7).' }),
  language: z.string().default('ko'),
  measuredOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, '측정 일자는 YYYY-MM-DD 형식이어야 합니다 (INV-7).'),
  verdictSelf: z.enum(['accurate', 'partial', 'inaccurate', 'absent']),
  syndromeSelf: z
    .enum([
      'confabulation',
      'stale_fact',
      'generic_drift',
      'cross_unit',
      'wrong_number',
      'other',
    ])
    .optional(),
  isConfabulation: z.boolean().default(false),
  screenshotUrl: z.string().optional(),
  evidenceNote: z.string().optional(),
  submitterType: z
    .enum(['resident', 'official', 'researcher', 'press', 'unknown'])
    .default('unknown'),
  anonymous: z.boolean().default(true),
  submitterEmail: z.string().email().optional().or(z.literal('')),
});

export async function GET(req: NextRequest) {
  try {
    const { searchParams } = new URL(req.url);
    const unitId = searchParams.get('unitId') || undefined;

    const reports = await getAllCitizenReports({
      unitId,
      onlyPiiChecked: true,
    });

    const publicReports = reports.map((r) => ({
      id: r.id,
      unitId: r.unit_id,
      promptUsed: r.prompt_used,
      aiResponseSummary: r.ai_response_summary,
      aiService: r.ai_service,
      modelVersion: r.model_version,
      webSearch: r.web_search,
      language: r.language,
      measuredOn: r.measured_on,
      verdictSelf: r.verdict_self,
      syndromeSelf: r.syndrome_self,
      isConfabulation: r.is_confabulation,
      screenshotUrl: r.screenshot_url,
      evidenceNote: r.evidence_note,
      status: r.status,
      createdAt: r.created_at,
    }));

    return NextResponse.json({
      success: true,
      count: publicReports.length,
      denominatorNotice:
        '시민 신고 집계는 자발적 참여 데이터이므로 항상 "참여한 N곳 중"으로만 해석합니다 (INV-4).',
      reports: publicReports,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '조회 실패' },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const quota = await consumeRateLimit({
      scope: 'citizen_report_submit',
      subject: clientIp,
      maxHits: 15,
      windowSec: 600,
    });
    if (!quota.allowed) {
      return NextResponse.json(
        { error: '제보 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' },
        {
          status: 429,
          headers: { 'Retry-After': String(quota.retryAfterSec) },
        }
      );
    }

    const body = await req.json();
    const parsed = reportSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: '입력값 유효성 검증 실패', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const data = parsed.data;

    // INV-18: 정부 입장 · 재난/응급 · 개별 영리 업소 신고 접수 단계 차단
    const scopeCheck = validateCitizenReportScope({
      scopeCategory: data.scopeCategory,
      questionText: `${data.promptUsed}\n${data.aiResponseSummary}`,
    });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.reason }, { status: 422 });
    }

    const report = await createCitizenReport({
      unitId: data.unitId,
      promptUsed: data.promptUsed,
      aiResponseSummary: data.aiResponseSummary,
      aiService: data.aiService,
      modelVersion: data.modelVersion,
      webSearch: data.webSearch,
      language: data.language,
      measuredOn: data.measuredOn,
      verdictSelf: data.verdictSelf,
      syndromeSelf: data.syndromeSelf,
      isConfabulation: data.isConfabulation,
      screenshotUrl: data.screenshotUrl,
      evidenceNote: data.evidenceNote,
      submitterType: data.submitterType,
      anonymous: data.anonymous,
      submitterEmail: data.submitterEmail,
    });

    return NextResponse.json(
      {
        success: true,
        status: 'pending_review',
        report: {
          id: report.id,
          unitId: report.unit_id,
          status: report.status,
          piiChecked: report.pii_checked,
          createdAt: report.created_at,
        },
        message:
          '시민 제보가 비공개 검수 대기열에 등록되었습니다. 운영자 개인정보·범위 검수 승인 후 반영됩니다 (AGENTS.md §5).',
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : '접수 처리 실패' },
      { status: 500 }
    );
  }
}
