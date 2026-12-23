// app/(admin)/rankings/newcomer/page.tsx
// KR-S08 · 운영 전용 신인 증명 8주 비교 추적 화면 (독립 판독자 제외, OpsSubNav 포함)

import React from 'react';
import { OpsSubNav } from '@/components/ops/OpsSubNav';
import { NewcomerProofClient } from '@/components/rankings/NewcomerProofClient';

export const dynamic = 'force-dynamic';

export default function RankingsNewcomerPage() {
  return (
    <>
      <OpsSubNav />
      <NewcomerProofClient viewState="empty" studies={[]} />
    </>
  );
}
