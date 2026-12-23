// app/(public)/rankings/agency-diagnostics/page.tsx
// KR-S05 (로그인 전 공개) · 사실 유형별 오답 건수만 공개 (응답 원문·내용 없음)

import React from 'react';
import { JsonLd } from '@/components/seo/JsonLd';
import { AgencyDiagnosticsClient } from '@/components/rankings/AgencyDiagnosticsClient';

export default function PublicAgencyDiagnosticsPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    name: 'K-pop 사실 유형별 AI 오답 건수',
    description: '로그인 전에는 회차·언어·사실 유형별 오답 건수만 공개하며 원문은 제공하지 않습니다.',
    inLanguage: 'ko',
    isAccessibleForFree: true,
  };

  return (
    <>
      <JsonLd data={jsonLd} />
      <AgencyDiagnosticsClient mode="pre_login" summary={null} />
    </>
  );
}
