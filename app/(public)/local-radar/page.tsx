// app/(public)/local-radar/page.tsx
// FR-144 · FR-145 · ADR-0025: 로컬레이다 (LocalRadar) 공개 쇼케이스 및 10분 JSON-LD 생성기
import React from 'react';
import type { Metadata } from 'next';
import { JsonLd } from '@/components/seo/JsonLd';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';
import {
  LOCAL_RADAR_BRAND_NAME,
  LOCAL_RADAR_BRAND_NAME_EN,
  LOCAL_RADAR_METHOD_VERSION,
  LOCAL_RADAR_SUBTITLE,
} from '@/lib/kbrandlab/local';
import { LocalRadarPublicClient } from '@/components/local-radar/LocalRadarPublicClient';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: `${LOCAL_RADAR_BRAND_NAME} (${LOCAL_RADAR_BRAND_NAME_EN}) — ${LOCAL_RADAR_SUBTITLE}`,
  description:
    '서귀포·강남·은평구 3대 상권 코호트 구조 체험판과 무료 10분 자가 정본 Schema.org JSON-LD 생성기 (A원칙 상업 방화벽 분리 트랙)',
};

export default function LocalRadarPublicPage() {
  return (
    <>
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'SoftwareApplication',
          name: `${LOCAL_RADAR_BRAND_NAME} (${LOCAL_RADAR_BRAND_NAME_EN})`,
          applicationCategory: 'BusinessApplication',
          operatingSystem: 'Web',
          url: `${PUBLIC_SITE_URL}/local-radar`,
          softwareVersion: LOCAL_RADAR_METHOD_VERSION,
          description:
            '소상공인 5대 고위험 영업 사실(영업시간·가격·예약·주차·동반 규정) 정본 등록 및 Schema.org JSON-LD 생성 공개 도구',
        }}
      />
      <LocalRadarPublicClient />
    </>
  );
}
