// app/api/submit/route.ts
// SDD 3.1: 셀프체크 제출 파이프라인 (Zod 검증, PII 1차 필터, 조건 강제)
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createAdminClient } from '@/lib/supabase/server';
import { CURRENT_METHOD_VERSION } from '@/lib/constants/measurement';
import {
  consumeRateLimit,
  extractTrustedClientIp,
} from '@/lib/security/rate-limit';
import { resolveCanonicalUnitId } from '@/lib/units/resolver';

const submissionSchema = z.object({
  unitId: z.string().min(1, '단위 ID는 필수입니다'),
  aiService: z.string().min(1, 'AI 서비스명을 입력해 주세요 (예: ChatGPT, Claude)'),
  modelVersion: z.string().optional(),
  webSearch: z.boolean({ required_error: '웹검색 여부는 필수 조건입니다 (INV-7)' }),
  language: z.string().default('ko'),
  submitterType: z.enum(['resident', 'official', 'researcher', 'press', 'unknown']).default('unknown'),
  anonymous: z.boolean().default(true),
  submitterEmail: z.string().email().optional().or(z.literal('')),
  namedAccurate: z.number().int().min(0),
  namedPartial: z.number().int().min(0),
  namedInaccurate: z.number().int().min(0),
  namedAbsent: z.number().int().min(0),
  unnamedAppearances: z.number().int().min(0).optional(),
  unnamedSlots: z.number().int().min(0).optional(),
  freeformQuestion: z.string().optional(),
  note: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const clientIp = extractTrustedClientIp(req);
    const rateCheck = await consumeRateLimit({
      scope: 'submit',
      subject: clientIp,
      maxHits: 15,
      windowSec: 3600,
    });
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: '제출 빈도 한도를 초과했습니다. 잠시 후 다시 시도해 주세요.' },
        { status: 429 },
      );
    }

    const body = await req.json();
    const parsed = submissionSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: '입력값 검증 실패', details: parsed.error.format() },
        { status: 400 }
      );
    }

    const data = parsed.data;
    const canonicalUnitId = await resolveCanonicalUnitId(data.unitId);
    if (!canonicalUnitId) {
      return NextResponse.json(
        { error: `유효하지 않은 측정 단위 ID입니다: ${data.unitId}` },
        { status: 400 },
      );
    }

    // 지명 12문항 합계 검증 (INV-7)
    const totalNamed =
      data.namedAccurate + data.namedPartial + data.namedInaccurate + data.namedAbsent;

    if (totalNamed !== 12) {
      return NextResponse.json(
        {
          error: `지명 12문항의 채점 합계는 정확히 12여야 합니다 (현재 합계: ${totalNamed})`,
        },
        { status: 400 }
      );
    }

    // PII 1차 정규식 검사 (전화번호, 주민등록번호, 이메일 등)
    let piiDetected = false;
    let redactedText: string | null = null;

    if (data.freeformQuestion) {
      const piiRegex =
        /(\d{2,3}-\d{3,4}-\d{4})|(\d{6}-[1-4]\d{6})|([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;

      if (piiRegex.test(data.freeformQuestion)) {
        piiDetected = true;
        redactedText = data.freeformQuestion.replace(piiRegex, '[개인정보 마스킹]');
      }
    }

    const today = new Date().toISOString().split('T')[0];

    // Supabase DB에 저장 시도
    try {
      const supabase = createAdminClient();

      // 1. observations 테이블에 삽입 (status = 'pending')
      const { data: obsData, error: obsError } = await supabase
        .from('observations')
        .insert({
          unit_id: canonicalUnitId,
          layer: 2,
          method_version: CURRENT_METHOD_VERSION,
          measured_on: today,
          ai_service: data.aiService,
          model_version: data.modelVersion || null,
          web_search: data.webSearch,
          language: data.language,
          named_accurate: data.namedAccurate,
          named_partial: data.namedPartial,
          named_inaccurate: data.namedInaccurate,
          named_absent: data.namedAbsent,
          unnamed_appearances: data.unnamedAppearances ?? null,
          unnamed_slots: data.unnamedSlots ?? null,
          submitter_type: data.submitterType,
          anonymous: data.anonymous,
          submitter_email: data.submitterEmail || null,
          note: data.note || null,
          status: 'pending',
        })
        .select()
        .single();
        
      if (obsError) {
        throw new Error(obsError.message);
      }

      if (obsData && data.freeformQuestion) {
        // 2. 자유 질문 등록 (questions 테이블, pii_checked = false)
        const { error: qError } = await supabase.from('questions').insert({
          unit_id: canonicalUnitId,
          observation_id: obsData.id,
          body: data.freeformQuestion,
          redacted_body: redactedText,
          pii_checked: false, // 관리자 검수 큐에서 검토
          approved: false,
        });
        
        if (qError) {
          throw new Error(qError.message);
        }
      }
    } catch (dbError) {
      return NextResponse.json(
        { error: '데이터 저장 중 오류가 발생했습니다.' },
        { status: 500 }
      );
    }
    
    let floorRisk = 'low';
    const confabulationKeywords = ['환각', '할루시네이션', '지어낸', '없는', '거짓', 'confabulation'];
    const suggestsConfabulation = confabulationKeywords.some(kw => 
      (data.note && data.note.includes(kw)) || 
      (data.freeformQuestion && data.freeformQuestion.includes(kw))
    );

    if (data.namedAbsent > 0 && suggestsConfabulation) {
      floorRisk = 'critical';
    } else if (data.namedInaccurate > 0) {
      floorRisk = 'high';
    } else if (data.namedAbsent > 0) {
      floorRisk = 'moderate';
    } else if (data.namedPartial > 0) {
      floorRisk = 'low';
    }

    return NextResponse.json({
      success: true,
      message: '셀프체크 결과가 성공적으로 접수되었습니다. 검수 후 집계에 반영됩니다.',
      summary: {
        unitId: canonicalUnitId,
        aiService: data.aiService,
        webSearch: data.webSearch,
        totalNamed,
        accurateRate: Math.round((data.namedAccurate / totalNamed) * 100),
        floorRisk,
      },
    });
  } catch {
    return NextResponse.json(
      { error: '서버 내부 오류가 발생했습니다' },
      { status: 500 }
    );
  }
}
