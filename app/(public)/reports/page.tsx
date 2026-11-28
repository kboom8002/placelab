// app/(public)/reports/page.tsx
// 공개 기술 지침 및 발행 보고서 아카이브 (INV-3, INV-14, INV-15, INV-17, A원칙 준수)

import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  AlertCircle,
  BookOpen,
  Calendar,
  FileText,
  ShieldCheck,
  ArrowRight,
} from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';
import {
  PRINCIPLE_A_DISCLOSURE,
  UNMEASURED_REGION_NOTICE,
} from '@/lib/jeongdap';
import { getPublicDiagnosticReports } from '@/lib/reports/diagnostic-reports';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: '공개 보고서 및 정비 안내서 — 모두의 정답노트',
  description:
    '공식 문서 기계 가독성 공개 안내서 및 사전 등록된 측정 보고서 아카이브 (2027-03 이전 실명 단위 수치 비공개 · A원칙 준수)',
};

export default function ReportsIndexPage() {
  const publicReports = getPublicDiagnosticReports();

  return (
    <div className="space-y-12 pb-16">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          name: '공개 보고서 및 정비 안내서 — 모두의 정답노트',
          url: `${PUBLIC_SITE_URL}/reports`,
          description:
            '모두의 정답노트 공개 기술 지침 및 사전 등록 기반 발행 보고서 목록',
        }}
      />

      <section className="relative bg-navy-950 text-white overflow-hidden border-b border-white/10 pt-16 pb-20">
        <div className="relative max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-gold-300 text-xs font-semibold">
            <BookOpen className="w-3.5 h-3.5 text-gold-400" />
            <span>PUBLIC REPORTS & TECHNICAL GUIDES · INV-17</span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight text-white">
            공개 보고서 및 공식 문서 안내서
          </h1>

          <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-3xl">
            모두의 정답노트는 광역 16곳 · 기초 227곳 및 특별구역을 대상으로 공식 근거율과 피해 위험 건수를 측정합니다.
            1차 사전 등록 공표 약속에 따라 <strong>2027년 3월 이전에는 이름 붙은 단위의 측정 수치를 공개하지 않으며</strong>,
            누구나 무료로 참고할 수 있는 공식 문서 구조화 지침과 방법 검증 보고서만 게시합니다.
          </p>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex items-start gap-3.5">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1.5">
            <div className="font-bold text-amber-900">
              발행 일정 및 범위 고지 (AGENTS.md INV-14 · INV-16 · INV-17)
            </div>
            <p className="text-amber-800 leading-relaxed">
              {UNMEASURED_REGION_NOTICE} 재난·안전 문항은 공개 지표에서 제외하며, 무엇이 막고 있는지(또는 왜 틀렸는지의 내부 원인)는 이 측정만으로 확정하지 않습니다.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {publicReports.map((report) => (
            <article
              key={report.slug}
              className="p-6 rounded-2xl bg-white border border-slate-200 shadow-sm flex flex-col justify-between space-y-5"
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between text-xs text-slate-500">
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-navy-900 font-bold">
                    {report.unitName}
                  </span>
                  <span className="font-mono inline-flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-slate-400" />
                    {report.date}
                  </span>
                </div>

                <h2 className="text-xl font-black text-navy-950">
                  {report.title}
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                  {report.subtitle}
                </p>
                <p className="text-xs text-slate-500 bg-slate-50 p-3 rounded-xl">
                  <strong>핵심 내용:</strong> {report.keyFocus}
                </p>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
                <span className="text-[11px] text-slate-500">
                  {report.officialCitationSummary} · {report.groundingSummary}
                </span>
                <Link
                  href={`/reports/${report.slug}`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-navy-900 hover:bg-navy-800 text-gold-300 text-xs font-bold transition-colors"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>열람하기</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </article>
          ))}
        </div>

        <div className="p-6 sm:p-8 rounded-2xl bg-slate-900 text-white space-y-3">
          <div className="flex items-center gap-2 text-gold-400 text-xs font-bold">
            <ShieldCheck className="w-4 h-4" />
            <span>A원칙 · 이해충돌 방지 선언 (INV-17)</span>
          </div>
          <p className="text-xs sm:text-sm text-slate-200 leading-relaxed">
            {PRINCIPLE_A_DISCLOSURE}
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/prereg"
              className="px-4 py-2 rounded-xl bg-gold-400 text-navy-950 text-xs font-bold hover:bg-gold-300 transition-colors"
            >
              1차 사전 등록 확인하기
            </Link>
            <Link
              href="/disclosure"
              className="px-4 py-2 rounded-xl bg-white/10 text-white text-xs font-semibold hover:bg-white/15 transition-colors"
            >
              이해관계 공시 전문 보기
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
