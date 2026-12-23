// app/(admin)/rankings/stability/page.tsx
// KR-S04 · 운영 전용 문턱 0 안정성 검사 보드 (OPS_ROLES 보호, OpsSubNav 포함)

import React from 'react';
import { OpsSubNav } from '@/components/ops/OpsSubNav';
import { StabilityBoardClient } from '@/components/rankings/StabilityBoardClient';

export const dynamic = 'force-dynamic';

export default function RankingsStabilityPage() {
  return (
    <>
      <OpsSubNav />
      <StabilityBoardClient viewState="empty" reports={[]} openEvents={[]} />
    </>
  );
}
