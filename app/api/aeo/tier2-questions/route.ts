// app/api/aeo/tier2-questions/route.ts
// Tier 2 고유 정보 질문 및 후보 CRUD API (SRV-01: 서버리스 무상태 DB 저장 우선 + 읽기 전용 시드 폴백)

import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { createAdminClient } from '@/lib/supabase/server';
import type { Tier2Question, Tier2Category } from '@/lib/types/source-analysis';

export interface Tier2Candidate {
  id: string;
  category: string;
  body: string;
  ground_truth_candidate: string;
  source_url?: string;
  status?: 'pending' | 'accepted' | 'rejected';
}

interface StoredData {
  unit_id: string;
  questions: Tier2Question[];
  candidates: Tier2Candidate[];
  updated_at?: string;
}

const SAFE_UNIT_ID_RE = /^[a-zA-Z0-9_-]{1,80}$/;
const STORAGE_DIR = path.resolve(process.cwd(), 'docs', 'aeo-questions');

function getInitialSeedData(unitId: string): StoredData {
  const isSuwon = unitId.includes('41110') || unitId.includes('suwon');
  const unitName = isSuwon ? '수원' : '지자체';

  const defaultQuestions: Tier2Question[] = [
    {
      id: `${isSuwon ? 'S' : 'T2'}-01`,
      category: 'specialty_industry',
      body: `${unitName} 대표 첨단 산업단지와 주요 지원 분야 알려줘`,
      ground_truth: `${unitName} 주요 산업단지 및 기업 지원 정책 안내`,
      ground_truth_source: 'https://www.suwon.go.kr',
      difficulty: 'easy',
    },
    {
      id: `${isSuwon ? 'S' : 'T2'}-02`,
      category: 'landmark',
      body: `${unitName} 대표 국가유산 야간 관람 시간과 입장료 알려줘`,
      ground_truth: '공식 문화관광 누리집 관람 시간 및 요금 안내 기준',
      ground_truth_source: 'https://www.swcf.or.kr',
      difficulty: 'medium',
    },
  ];

  return {
    unit_id: unitId,
    questions: defaultQuestions,
    candidates: [],
    updated_at: new Date().toISOString(),
  };
}

async function loadFromDbOrSeed(unitId: string): Promise<StoredData> {
  try {
    const admin = createAdminClient();
    const [{ data: qRows, error: qErr }, { data: cRows, error: cErr }] =
      await Promise.all([
        admin
          .from('tier2_questions')
          .select('id, category, body, ground_truth, ground_truth_source, difficulty, updated_at')
          .eq('unit_id', unitId)
          .eq('is_active', true)
          .order('seq', { ascending: true }),
        admin
          .from('tier2_candidates')
          .select('id, category, body, ground_truth_candidate, source_url, status')
          .eq('unit_id', unitId)
          .eq('status', 'pending')
          .order('created_at', { ascending: false }),
      ]);

    if (!qErr && !cErr && ((qRows && qRows.length > 0) || (cRows && cRows.length > 0))) {
      return {
        unit_id: unitId,
        questions: (qRows ?? []).map((q) => ({
          id: q.id,
          category: q.category as Tier2Category,
          body: q.body,
          ground_truth: q.ground_truth,
          ground_truth_source: q.ground_truth_source ?? '',
          difficulty: (q.difficulty as 'easy' | 'medium' | 'hard') ?? 'medium',
        })),
        candidates: (cRows ?? []).map((c) => ({
          id: String(c.id),
          category: c.category,
          body: c.body,
          ground_truth_candidate: c.ground_truth_candidate ?? '',
          source_url: c.source_url ?? '',
          status: (c.status as 'pending' | 'accepted' | 'rejected') ?? 'pending',
        })),
        updated_at: new Date().toISOString(),
      };
    }
  } catch {
    // DB 미연결 시 읽기 전용 파일 또는 초기 시드로 폴백
  }

  const filePath = path.resolve(STORAGE_DIR, `${unitId}.json`);
  if (filePath.startsWith(STORAGE_DIR + path.sep) && fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
      return {
        unit_id: parsed.unit_id || unitId,
        questions: Array.isArray(parsed.questions) ? parsed.questions : [],
        candidates: Array.isArray(parsed.candidates) ? parsed.candidates : [],
        updated_at: parsed.updated_at,
      };
    } catch {
      // ignore read parse error
    }
  }

  return getInitialSeedData(unitId);
}

async function persistQuestionsToDb(
  unitId: string,
  questions: Tier2Question[]
): Promise<boolean> {
  try {
    const admin = createAdminClient();
    await admin.from('tier2_questions').delete().eq('unit_id', unitId);
    if (questions.length > 0) {
      const rows = questions.map((q, idx) => ({
        id: q.id || `${unitId}-T2-${idx + 1}`,
        unit_id: unitId,
        category: q.category,
        seq: idx + 1,
        body: q.body,
        ground_truth: q.ground_truth || '',
        ground_truth_source: q.ground_truth_source || null,
        difficulty: q.difficulty || 'medium',
        is_active: true,
        updated_at: new Date().toISOString(),
      }));
      const { error } = await admin.from('tier2_questions').insert(rows);
      return !error;
    }
    return true;
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const unitId = (searchParams.get('unit_id') || 'lg-41110').trim();
  if (!SAFE_UNIT_ID_RE.test(unitId)) {
    return NextResponse.json({ error: '유효하지 않은 unit_id 입니다.' }, { status: 400 });
  }

  const data = await loadFromDbOrSeed(unitId);
  return NextResponse.json(data);
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const unitId = String(body.unit_id || 'lg-41110').trim();
    if (!SAFE_UNIT_ID_RE.test(unitId)) {
      return NextResponse.json({ error: '유효하지 않은 unit_id 입니다.' }, { status: 400 });
    }

    const action = body.action || 'create';
    const stored = await loadFromDbOrSeed(unitId);

    if (action === 'save_all') {
      if (Array.isArray(body.questions)) stored.questions = body.questions;
      if (Array.isArray(body.candidates)) stored.candidates = body.candidates;
      await persistQuestionsToDb(unitId, stored.questions);
      return NextResponse.json({
        success: true,
        message: '변경사항이 저장되었습니다.',
        questions: stored.questions,
        candidates: stored.candidates,
      });
    }

    if (action === 'approve_candidate') {
      const candidateId = body.candidate_id;
      const cand = stored.candidates.find((c) => c.id === candidateId) ?? null;
      const newQuestion: Tier2Question = {
        id: body.id || `T2-${Date.now().toString(36).slice(-4)}`,
        category: (body.category || cand?.category || 'specialty_industry') as Tier2Category,
        body: body.body || cand?.body || '',
        ground_truth: body.ground_truth || cand?.ground_truth_candidate || '',
        ground_truth_source: body.ground_truth_source || cand?.source_url || '',
        difficulty: body.difficulty || 'medium',
      };
      stored.questions.push(newQuestion);
      stored.candidates = stored.candidates.filter((c) => c.id !== candidateId);
      await persistQuestionsToDb(unitId, stored.questions);
      try {
        if (candidateId && /^[0-9a-f-]{36}$/i.test(String(candidateId))) {
          const admin = createAdminClient();
          await admin
            .from('tier2_candidates')
            .update({ status: 'accepted' })
            .eq('id', candidateId);
        }
      } catch {}

      return NextResponse.json({
        success: true,
        question: newQuestion,
        questions: stored.questions,
        candidates: stored.candidates,
      });
    }

    if (action === 'reject_candidate') {
      const candidateId = body.candidate_id;
      stored.candidates = stored.candidates.filter((c) => c.id !== candidateId);
      try {
        if (candidateId && /^[0-9a-f-]{36}$/i.test(String(candidateId))) {
          const admin = createAdminClient();
          await admin
            .from('tier2_candidates')
            .update({ status: 'rejected' })
            .eq('id', candidateId);
        }
      } catch {}
      return NextResponse.json({
        success: true,
        candidates: stored.candidates,
      });
    }

    if (!body.body || !body.category) {
      return NextResponse.json(
        { error: '질문 본문(body)과 카테고리(category)는 필수입니다.' },
        { status: 400 }
      );
    }

    const newQuestion: Tier2Question = {
      id: body.id || `T2-${Date.now().toString(36).slice(-4)}`,
      category: body.category as Tier2Category,
      body: body.body,
      ground_truth: body.ground_truth || '',
      ground_truth_source: body.ground_truth_source || '',
      difficulty: body.difficulty || 'medium',
    };
    stored.questions.push(newQuestion);
    await persistQuestionsToDb(unitId, stored.questions);

    return NextResponse.json(
      {
        success: true,
        question: newQuestion,
        questions: stored.questions,
        candidates: stored.candidates,
      },
      { status: 201 }
    );
  } catch (err) {
    return NextResponse.json(
      {
        error: '요청 처리 실패',
        message: err instanceof Error ? err.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const body = await request.json();
    const unitId = String(body.unit_id || 'lg-41110').trim();
    if (!SAFE_UNIT_ID_RE.test(unitId)) {
      return NextResponse.json({ error: '유효하지 않은 unit_id 입니다.' }, { status: 400 });
    }
    const stored = await loadFromDbOrSeed(unitId);

    if (body.question?.id) {
      const q = body.question;
      const idx = stored.questions.findIndex((item) => item.id === q.id);
      if (idx === -1) {
        return NextResponse.json({ error: '해당 ID의 질문을 찾을 수 없습니다.' }, { status: 404 });
      }
      stored.questions[idx] = {
        ...stored.questions[idx],
        category: q.category || stored.questions[idx].category,
        body: q.body || stored.questions[idx].body,
        ground_truth:
          q.ground_truth !== undefined ? q.ground_truth : stored.questions[idx].ground_truth,
        ground_truth_source:
          q.ground_truth_source !== undefined
            ? q.ground_truth_source
            : stored.questions[idx].ground_truth_source,
        difficulty: q.difficulty || stored.questions[idx].difficulty,
      };
      await persistQuestionsToDb(unitId, stored.questions);
      return NextResponse.json({
        success: true,
        question: stored.questions[idx],
        questions: stored.questions,
      });
    }

    if (Array.isArray(body.questions)) {
      stored.questions = body.questions;
      await persistQuestionsToDb(unitId, stored.questions);
      return NextResponse.json({ success: true, questions: stored.questions });
    }

    return NextResponse.json({ error: '수정할 데이터가 올바르지 않습니다.' }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: '수정 실패', message: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url);
    let unitId = searchParams.get('unit_id');
    let questionId = searchParams.get('question_id');

    if (!unitId || !questionId) {
      try {
        const body = await request.json();
        unitId = unitId || body.unit_id;
        questionId = questionId || body.question_id;
      } catch {}
    }

    if (!unitId || !questionId || !SAFE_UNIT_ID_RE.test(unitId)) {
      return NextResponse.json(
        { error: '유효한 unit_id와 question_id는 필수입니다.' },
        { status: 400 }
      );
    }

    const stored = await loadFromDbOrSeed(unitId);
    const beforeCount = stored.questions.length;
    stored.questions = stored.questions.filter((q) => q.id !== questionId);

    if (stored.questions.length === beforeCount) {
      return NextResponse.json({ error: '삭제할 질문을 찾을 수 없습니다.' }, { status: 404 });
    }

    await persistQuestionsToDb(unitId, stored.questions);
    return NextResponse.json({
      success: true,
      questions: stored.questions,
    });
  } catch (err) {
    return NextResponse.json(
      { error: '삭제 실패', message: err instanceof Error ? err.message : 'Unknown error' },
      { status: 500 }
    );
  }
}
