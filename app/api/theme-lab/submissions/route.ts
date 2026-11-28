// app/api/theme-lab/submissions/route.ts
// Policy Theme Lab 주민 질문/불편 접수 및 2단계 맥락 보완 API (FR-61, FR-62, ADR-0037, SRV-02)

import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';
import { generateNeutralFollowupQuestions } from '@/lib/theme-lab/context-enricher';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';
import { resolveCanonicalUnitId } from '@/lib/units/resolver';

export async function POST(request: NextRequest) {
  try {
    const clientIp = extractTrustedClientIp(request);
    const quota = await consumeRateLimit({
      scope: 'theme_lab_submit',
      subject: clientIp,
      maxHits: 15,
      windowSec: 600,
    });
    if (!quota.allowed) {
      return NextResponse.json(
        { error: '접수 요청이 너무 많습니다. 잠시 후 다시 시도해 주세요.' },
        { status: 429, headers: { 'Retry-After': String(quota.retryAfterSec) } }
      );
    }

    const body = await request.json();
    const {
      rawText,
      unitId,
      inputType = 'question',
      isRealExperience = true,
      contactEmail,
      intendedTask,
      blockedAt,
      alreadyChecked,
      resolutionStatus = 'unresolved',
    } = body;

    if (!rawText || typeof rawText !== 'string' || rawText.trim().length < 5) {
      return NextResponse.json(
        { error: '질문 또는 불편 내용을 최소 5자 이상 입력해주세요.' },
        { status: 400 }
      );
    }

    const followupPrompts = generateNeutralFollowupQuestions(rawText, inputType);
    const submissionId = crypto.randomUUID();
    let persisted = false;

    try {
      const admin = createAdminClient();
      const canonicalUnitId =
        unitId && unitId !== 'other'
          ? await resolveCanonicalUnitId(String(unitId))
          : null;

      const { error: subError } = await admin.from('submissions').insert({
        id: submissionId,
        raw_text: rawText.trim().slice(0, 4000),
        unit_id: canonicalUnitId,
        input_type: inputType,
        source_type: 'citizen',
        is_real_experience: Boolean(isRealExperience),
        consent_scope: 'internal',
        contact_email: contactEmail ? String(contactEmail).trim() : null,
      });

      if (!subError) {
        persisted = true;
        await admin.from('submission_contexts').insert({
          submission_id: submissionId,
          intended_task: intendedTask || null,
          blocked_at: blockedAt || null,
          already_checked: alreadyChecked || null,
          resolution_status: resolutionStatus,
          followup_questions: followupPrompts,
          confirmed_by_participant: false,
        });
      }
    } catch {
      persisted = false;
    }

    return NextResponse.json({
      success: true,
      persisted,
      submissionId,
      message:
        '주민님의 소중한 질문/의견이 접수되었습니다. (공식 민원 처리가 아닌 정책 연구 및 AI 진단 문항 발굴 목적으로 활용됩니다.)',
      followupPrompts,
    });
  } catch {
    return NextResponse.json(
      { error: '요청 처리 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await request.json();
    const submissionId = String(body?.submissionId ?? '').trim();
    if (!/^[0-9a-f-]{36}$/i.test(submissionId)) {
      return NextResponse.json(
        { error: '유효한 submissionId(UUID)가 필요합니다.' },
        { status: 400 }
      );
    }

    let updated = false;
    try {
      const admin = createAdminClient();
      const { error } = await admin
        .from('submission_contexts')
        .update({
          intended_task: body?.intendedTask ? String(body.intendedTask) : null,
          blocked_at: body?.blockedAt ? String(body.blockedAt) : null,
          already_checked: body?.alreadyChecked ? String(body.alreadyChecked) : null,
          resolution_status: body?.resolutionStatus
            ? String(body.resolutionStatus)
            : 'unresolved',
          confirmed_by_participant: true,
        })
        .eq('submission_id', submissionId);
      updated = !error;
    } catch {
      updated = false;
    }

    return NextResponse.json({
      success: true,
      updated,
      submissionId,
    });
  } catch {
    return NextResponse.json(
      { error: '맥락 보완 저장 중 오류가 발생했습니다.' },
      { status: 500 }
    );
  }
}
