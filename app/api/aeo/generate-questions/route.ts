// app/api/aeo/generate-questions/route.ts
// Tier 2 질문 후보 자동 생성 API (SRV-01 서버리스 무상태 DB 저장)
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { generateTier2Candidates } from '@/lib/aeo/generate-tier2';
import type { CrawlResult } from '@/lib/aeo/crawl-unit';
import { createAdminClient } from '@/lib/supabase/server';

const GenerateRequestSchema = z.object({
  unit_id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/, '유효하지 않은 단위 식별자입니다.'),
  unit_name: z.string().min(1).max(80),
  target_count: z.number().min(7).max(100).default(30),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = GenerateRequestSchema.parse(body);

    let corpus: CrawlResult[] = [];
    try {
      const admin = createAdminClient();
      const { data: dbCorpus } = await admin
        .from('unit_crawl_corpus')
        .select('url, title, content_summary, content_hash, og_tags, jsonld')
        .eq('unit_id', parsed.unit_id)
        .order('crawled_at', { ascending: false })
        .limit(50);

      if (dbCorpus && dbCorpus.length > 0) {
        corpus = dbCorpus.map((row) => ({
          url: row.url,
          title: row.title ?? '',
          contentSummary: row.content_summary ?? '',
          contentHash: row.content_hash ?? '',
          ogTags: (row.og_tags as Record<string, string>) ?? {},
          jsonLd: (row.jsonld as object | null) ?? null,
        }));
      }
    } catch {
      corpus = [];
    }

    const generated = await generateTier2Candidates(
      parsed.unit_name,
      parsed.unit_id,
      corpus,
      parsed.target_count
    );

    const newCandidates = generated.map((g, idx) => ({
      id: `cand-${Date.now().toString(36)}-${idx + 1}`,
      category: g.category,
      body: g.body,
      ground_truth_candidate: g.groundTruthCandidate,
      source_url: g.sourceUrl,
      status: 'pending' as const,
    }));

    let persistedCount = 0;
    try {
      const admin = createAdminClient();
      if (newCandidates.length > 0) {
        const { error } = await admin.from('tier2_candidates').insert(
          newCandidates.map((c) => ({
            unit_id: parsed.unit_id,
            category: c.category,
            body: c.body,
            ground_truth_candidate: c.ground_truth_candidate,
            source_url: c.source_url ?? null,
            status: 'pending',
          }))
        );
        if (!error) persistedCount = newCandidates.length;
      }
    } catch {
      persistedCount = 0;
    }

    return NextResponse.json({
      success: true,
      unit_id: parsed.unit_id,
      unit_name: parsed.unit_name,
      generated_count: newCandidates.length,
      persisted_count: persistedCount,
      candidates: newCandidates,
      message: `${parsed.unit_name}의 고유 정보 질문 후보 ${newCandidates.length}개가 생성되었습니다.`,
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: '요청 형식이 올바르지 않습니다.', details: error.errors },
        { status: 400 }
      );
    }
    return NextResponse.json(
      {
        error: '질문 생성 중 오류가 발생했습니다.',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
