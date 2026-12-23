// app/(public)/rankings/method/page.tsx
// KR-S02 · K-AI 순위 측정 방법과 기준 공개 페이지 (로그인 없이 열람 가능)

import React from 'react';
import Link from 'next/link';
import { JsonLd } from '@/components/seo/JsonLd';
import { C08MetricMetadataBar } from '@/components/rankings/c08-states';

export default function RankingsMethodPage() {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'TechArticle',
    headline: 'K-AI 순위 측정 방법과 기준',
    description:
      'K-pop, K-화장품, K-POI K-AI 순위 3종의 단일 지표 계산, 5,000회 층내 군집 복원추출 신뢰 구간, 문턱 0 안정성 검사 및 비목표 안내',
    inLanguage: 'ko',
    isAccessibleForFree: true,
  };

  const methodCards = [
    {
      title: '단일 정렬 지표 원칙',
      body: '각 차트는 하나의 지표로만 정렬합니다. 보조 지표는 정렬과 분리된 열에 따로 표시하며 종합 점수나 가중 합산 지수는 만들지 않습니다.',
    },
    {
      title: '신뢰 구간과 동률 처리',
      body: '모든 비율은 층내 군집 복원추출 5,000회 이상으로 95% 신뢰 구간을 계산합니다. 분모가 0이면 빈 값(해당 없음)으로 남기고, 구간이 겹치는 대상은 같은 순위(동률)로 표시합니다.',
    },
    {
      title: '엔진 간 분리 기준',
      body: '엔진별 상위 5개 대상의 겹침이 2 이하이면 합산하지 않고 엔진별 분리 차트로 보여 줍니다. 3 이상일 때만 합산 보기와 엔진 탭을 함께 제공합니다.',
    },
    {
      title: '문턱 0 안정성 검사',
      body: '1위 뒤집힘률이 0.30을 넘으면 차트 발행을 멈추고 운영 사건(stability.breach)으로 차단합니다. 요동 문항은 식별자와 앞 12자만 기록합니다.',
    },
    {
      title: '모델 판본 변경 처리',
      body: '이전 회차와 AI 모델 판본이 달라지면 전월 대비(순위 변화·수치 증감)를 숨기고 변경 표시와 경고 사건(model.changed)을 남깁니다.',
    },
    {
      title: '공공 측정과의 분리',
      body: '이 영역은 공공기관 측정 결과와 코드·표·화면을 모두 분리해 운영합니다. 팬 집계·주문 실험·고객 자료는 공개 차트 계산에 넣지 않습니다.',
    },
  ];

  return (
    <>
      <JsonLd data={jsonLd} />
      <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-8">
        <header className="space-y-3 border-b border-slate-200 pb-6">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
            K-AI 순위 방법론
          </p>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
            측정 방법과 공개 기준
          </h1>
          <p className="text-sm leading-6 text-slate-700">
            K-pop·K-화장품·K-POI 차트를 어떻게 측정하고 계산하는지, 무엇을 공개하지 않는지 로그인 없이
            누구나 확인할 수 있습니다.
          </p>
        </header>

        <C08MetricMetadataBar
          cycleId="methodology-v1"
          versionLabel="정의 판본 1.0 (ADR-0046 제안 상태)"
          dataKind="authored"
          updatedAt="2026-12-22"
          owner="편집위원회 · 측정 책임자"
          nextAction="ADR-0046 채택 및 1월 시험 안정성 점검"
        />

        <section className="grid grid-cols-1 md:grid-cols-2 gap-4" aria-label="방법 카드">
          {methodCards.map((card) => (
            <article
              key={card.title}
              className="rounded-xl border border-slate-200 bg-white p-5 space-y-2"
            >
              <h2 className="text-base font-bold text-slate-900">{card.title}</h2>
              <p className="text-sm leading-6 text-slate-700">{card.body}</p>
            </article>
          ))}
        </section>

        <section className="rounded-xl border border-slate-200 bg-slate-50 p-6 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">만들지 않는 것 (비목표)</h2>
          <ul className="list-disc pl-5 text-sm leading-6 text-slate-800 space-y-1">
            <li>종합 점수, 단일 지수, 인증 마크, 상</li>
            <li>루머 지수 및 사실 진위 판단 판정</li>
            <li>화장품 효능 순위 및 병의원 순위</li>
            <li>미성년 멤버 개인 단위 순위 및 진단 (그룹 단위만 허용)</li>
            <li>공개 K-pop 오류 유형 묶음 외 개별 아티스트별 정확도 점수</li>
          </ul>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-3">
          <h2 className="text-lg font-bold text-slate-900">인용 안내</h2>
          <p className="rounded-lg bg-slate-100 p-3 font-mono text-xs text-slate-900 break-words">
            K-AI 순위 [종류] [회차] — 정렬 지표 [지표명], 분자/분모 [n/N], 95% 신뢰 구간 [하한–상한],
            필지 세트 [세트 ID r판본], 문항 수·엔진·반복·기간 병기. (ADR-0046 채택 후 공개)
          </p>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-2">
          <h2 className="text-lg font-bold text-slate-900">외부 확인 및 재현 자료</h2>
          <p className="text-sm leading-6 text-slate-700">
            공개 차트마다 계산에 들어간 관측·판독 기록 ID 목록(inputs.json) 해시와 동결 필지 세트
            지문을 함께 공개하여 독립 검산을 지원할 예정입니다.
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/rankings/kpop/2027-01-test"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              K-pop 2027-01-test 보류 상태 보기
            </Link>
            <Link
              href="/rankings/kbeauty/2027-01-test"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              K-화장품 2027-01-test 보류 상태 보기
            </Link>
            <Link
              href="/rankings/kpoi/2027-01-test"
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
            >
              K-POI 2027-01-test 보류 상태 보기
            </Link>
          </div>
        </section>
      </main>
    </>
  );
}
