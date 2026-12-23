// app/(public)/rankings/corrections/page.tsx
// KRWP03 · FR-KR-11 · K-AI 순위 전용 공개 정정 이력 및 건수 페이지 (공공 측정 정정과 분리)

import React from 'react';
import Link from 'next/link';
import { JsonLd } from '@/components/seo/JsonLd';
import { C08MetricMetadataBar, C08StatePanel } from '@/components/rankings/c08-states';

export default function RankingsCorrectionsPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'K-AI 순위 정정 기록',
    description: 'K-pop, K-화장품, K-POI K-AI 순위의 정정 건수와 철회·정정 안내 기록',
    inLanguage: 'ko',
    isAccessibleForFree: true,
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
        <header className="space-y-3 border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            K-AI 순위 정정 기록
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            정정 건수 및 철회 안내
          </h1>
          <p className="text-sm leading-6 text-slate-700">
            K-AI 순위에서 확인된 오류를 고친 기록만 따로 모아 셉니다. 공공기관 측정 정정 기록과는
            완전히 분리하여 관리합니다.
          </p>
        </header>

        <C08MetricMetadataBar
          cycleId="all-cycles"
          versionLabel="정정 원장 v1"
          dataKind="measured"
          updatedAt="공개 전"
          owner="편집위원회 · 측정 책임자"
          nextAction="첫 발표 이후 정정 내역 누적 공개"
        />

        <C08StatePanel
          state="empty"
          title="공개된 정정 내역이 아직 없습니다"
          description="ADR-0046 채택 및 첫 차트 발행 뒤 틀린 값이 확인되면 옛 주소를 정정 안내로 바꾸고 여기에 누적 건수를 공개합니다."
        />

        <div className="pt-2">
          <Link
            href="/rankings/method"
            className="text-xs font-semibold text-slate-900 underline underline-offset-4 hover:text-slate-700"
          >
            측정 방법과 공개 기준 보기
          </Link>
        </div>
      </main>
    </>
  );
}
