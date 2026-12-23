// app/(public)/rankings/[kind]/[cycle]/page.tsx
// KR-S01 · 공개 K-AI 순위 차트 페이지 (ADR-0046 미채택 시 HOLD 화면)

import React from 'react';
import { notFound } from 'next/navigation';
import { JsonLd } from '@/components/seo/JsonLd';
import { PublicRankingChartView } from '@/components/rankings/PublicRankingChartView';
import { isKaiRankingOutputUnlocked } from '@/lib/kplacelab2/rankings/scope-guard';
import { KAI_RANKING_KINDS, type KaiRankingKind } from '@/lib/kplacelab2/rankings/types';

export const dynamic = 'force-dynamic';

export default function PublicRankingCyclePage({
  params,
}: {
  params: { kind: string; cycle: string };
}) {
  const kind = params.kind?.trim();
  const cycle = params.cycle?.trim();

  if (!kind || !(KAI_RANKING_KINDS as readonly string[]).includes(kind) || !cycle) {
    notFound();
  }

  const locked = !isKaiRankingOutputUnlocked();

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: `K-AI 순위 ${kind} (${cycle})`,
    description: '단일 정렬 지표와 신뢰 구간을 동반한 K-AI 순위 공개 차트 페이지',
    isAccessibleForFree: true,
    inLanguage: 'ko',
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <PublicRankingChartView
        rankingKind={kind as KaiRankingKind}
        cycleId={cycle}
        lockedByAdr0046={locked}
        chart={null}
      />
    </>
  );
}
