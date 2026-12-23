import React, { Suspense } from 'react';
import { KPlaceLab2Workbench } from '@/components/kplacelab2/KPlaceLab2Workbench';

export const metadata = {
  title: 'KPlaceLab 2.0 운영 워크벤치 | kplacelab',
  description: 'K-STAR · K-BEAUTY · 제주 사계 K-PLACE · 의료 비공개 검수 수직 통합 운영 화면',
};

export default function KPlaceLab2WorkbenchPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#f8f7f4] p-8 text-xs text-slate-600">
          KPlaceLab 2.0 워크벤치를 불러오는 중입니다...
        </div>
      }
    >
      <KPlaceLab2Workbench />
    </Suspense>
  );
}
