// app/api/join/report/route.ts
// §13 · FR-120 · INV-18: POST /api/join/report (범위 제외 차단 + 개인정보 마스킹 + citizen_reports 비공개 검수 대기열 DB 적재)
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { validateCitizenReportScope } from '@/lib/jeongdap';
import { createAdminClient } from '@/lib/supabase/server';
import { resolveCanonicalUnitId } from '@/lib/units/resolver';

const PHONE_RE = /01[016789]-?\d{3,4}-?\d{4}/g;
const RRN_RE = /\d{6}-?[1-4]\d{6}/g;

function maskPii(text: string): string {
  return text
    .replace(RRN_RE, '[주민번호 마스킹]')
    .replace(PHONE_RE, '[연락처 마스킹]');
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const questionText = String(body?.questionText ?? '').trim();
    const scopeCategory = body?.scopeCategory
      ? String(body.scopeCategory)
      : undefined;
    const rawUnitId = body?.unitId ? String(body.unitId) : undefined;
    const aiService = String(body?.aiService ?? 'citizen_web_report').trim();
    const webSearch = body?.webSearch !== undefined ? Boolean(body.webSearch) : true;

    if (!questionText) {
      return NextResponse.json(
        { error: '신고할 질문 또는 오답 내용을 입력해 주세요.' },
        { status: 400 }
      );
    }

    // INV-18: 정부 입장 · 재난·응급 · 개별 영리 업소 신고 접수 단계 차단
    const scopeCheck = validateCitizenReportScope({ scopeCategory, questionText });
    if (!scopeCheck.allowed) {
      return NextResponse.json({ error: scopeCheck.reason }, { status: 422 });
    }

    const sanitizedQuestion = maskPii(questionText).slice(0, 2000);
    const reportId = crypto.randomUUID();

    // 실DB citizen_reports 비공개 검수 대기열 적재 (pii_checked=false 고정 · AGENTS.md §5)
    let persisted = false;
    try {
      const admin = createAdminClient();
      const resolvedUnit =
        (await resolveCanonicalUnitId(rawUnitId)) ?? 'nat-jeongdap-self';
      const { error } = await admin.from('citizen_reports').insert({
        id: reportId,
        unit_id: resolvedUnit,
        prompt_used: sanitizedQuestion,
        ai_response_summary: maskPii(
          String(body?.responseSummary ?? sanitizedQuestion)
        ).slice(0, 2000),
        ai_service: aiService,
        web_search: webSearch,
        language: 'ko',
        measured_on: new Date().toISOString().slice(0, 10),
        verdict_self: 'inaccurate',
        syndrome_self: 'other',
        status: 'pending',
        pii_checked: false,
      });
      persisted = !error;
    } catch {
      persisted = false;
    }

    return NextResponse.json(
      {
        ok: true,
        reportId,
        persisted,
        status: 'pending_review',
        sanitizedQuestion,
        denominatorNotice:
          '시민 신고는 자발적 참여 표본이며 "참여한 N곳 중"으로만 안내됩니다 (INV-4).',
        message:
          '신고가 비공개 검수 대기열에 접수되었습니다. 개인정보 및 정본 대조 검수 후 반영됩니다.',
      },
      { status: 201 }
    );
  } catch {
    return NextResponse.json({ error: '잘못된 요청 형식입니다.' }, { status: 400 });
  }
}
