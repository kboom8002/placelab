// app/(admin)/rankings/cycles/[cycle]/page.tsx
// KR-S03 · 운영 전용 회차 준비와 사전 통지 화면 (독립 판독자 제외, OpsSubNav 포함)

import React from 'react';
import { OpsSubNav } from '@/components/ops/OpsSubNav';
import { CyclePrepClient } from '@/components/rankings/CyclePrepClient';

export const dynamic = 'force-dynamic';

export default function RankingsCyclePrepPage({
  params,
}: {
  params: { cycle: string };
}) {
  return (
    <>
      <OpsSubNav />
      <CyclePrepClient
        cycleId={params.cycle}
        viewState="hold"
        prenotices={[]}
        rankingCorrections={[]}
        openEvents={[]}
      />
    </>
  );
}
