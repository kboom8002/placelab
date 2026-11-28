// app/api/aeo/crawl/route.ts
// 지자체 사이트 크롤링 API (INV-5 준수 · SRV-01 서버리스 무상태 DB 저장)
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { crawlUnit } from '@/lib/aeo/crawl-unit';
import { createAdminClient } from '@/lib/supabase/server';

const CrawlRequestSchema = z.object({
  unit_id: z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/, '유효하지 않은 단위 식별자입니다.'),
  base_url: z.string().url().optional(),
  max_pages: z.number().min(1).max(50).default(30),
});

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const parsed = CrawlRequestSchema.parse(body);

    const targetUrl = parsed.base_url ?? 'https://www.suwon.go.kr';

    const results = await crawlUnit({
      unitId: parsed.unit_id,
      baseUrl: targetUrl,
      maxPages: parsed.max_pages,
    });

    // SRV-01: 읽기 전용 서버리스 디스크(/var/task) 쓰기 대신 unit_crawl_corpus 테이블에 upsert 저장
    let persistedCount = 0;
    try {
      const admin = createAdminClient();
      if (results.length > 0) {
        const rows = results.map((r) => ({
          unit_id: parsed.unit_id,
          url: r.url,
          title: r.title,
          content_summary: r.contentSummary,
          content_hash: r.contentHash,
          og_tags: r.ogTags,
          jsonld: r.jsonLd,
          crawled_at: new Date().toISOString(),
        }));
        const { error } = await admin
          .from('unit_crawl_corpus')
          .upsert(rows, { onConflict: 'unit_id,url' });
        if (!error) {
          persistedCount = rows.length;
        }
      }
    } catch {
      persistedCount = 0;
    }

    return NextResponse.json({
      success: true,
      unit_id: parsed.unit_id,
      base_url: targetUrl,
      crawled_count: results.length,
      persisted_count: persistedCount,
      pages: results,
      message: `성공적으로 ${results.length}개의 페이지를 수집했습니다.`,
      note: 'INV-5: SCANNER_UA 사용, robots.txt 준수 완료',
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: '잘못된 요청 형식입니다.', details: error.errors },
        { status: 400 }
      );
    }
    return NextResponse.json(
      {
        error: '크롤링 처리 중 오류가 발생했습니다.',
        message: error instanceof Error ? error.message : 'Unknown error',
      },
      { status: 500 }
    );
  }
}
