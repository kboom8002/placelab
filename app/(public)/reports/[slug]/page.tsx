// app/(public)/reports/[slug]/page.tsx
// 공개 기술 지침 및 보고서 상세 뷰어 (2027-03 이전 실명 단위 수치 비공개 게이트 강제 · INV-15 · INV-17)

import React from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import type { Metadata } from 'next';
import fs from 'fs';
import path from 'path';
import { marked } from 'marked';
import {
  ArrowLeft,
  Calendar,
  Clock,
  Download,
  ShieldCheck,
} from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import {
  isNamedUnitPublicationOpen,
  PUBLIC_SITE_URL,
} from '@/lib/constants/site';
import {
  PRINCIPLE_A_DISCLOSURE,
  UNMEASURED_REGION_NOTICE,
} from '@/lib/jeongdap';
import {
  getPublicDiagnosticReports,
  getReportBySlug,
} from '@/lib/reports/diagnostic-reports';

export const revalidate = 3600;

interface ReportDetailPageProps {
  params: {
    slug: string;
  };
}

export async function generateStaticParams() {
  return getPublicDiagnosticReports().map((r) => ({
    slug: r.slug,
  }));
}

export async function generateMetadata({
  params,
}: ReportDetailPageProps): Promise<Metadata> {
  const report = getReportBySlug(params.slug);
  if (!report || (report.unitId && !isNamedUnitPublicationOpen())) {
    return {
      title: '2027-03 공표 예정 안내 — 모두의 정답노트',
      description: UNMEASURED_REGION_NOTICE,
    };
  }
  return {
    title: `${report.title} — 모두의 정답노트`,
    description: report.subtitle,
  };
}

export default async function ReportDetailPage({
  params,
}: ReportDetailPageProps) {
  const report = getReportBySlug(params.slug);

  // INV-17: 2027-03 이전에는 실명 지자체 보고서(목록에 없던 과거 슬러그 포함)의 수치를 공개하지 않는다.
  if (!report || (report.unitId && !isNamedUnitPublicationOpen())) {
    if (!report && !params.slug.includes('2026')) {
      notFound();
    }
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-16 space-y-6">
        <Link
          href="/reports"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-500 hover:text-navy-950"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>공개 보고서 목록으로 돌아가기</span>
        </Link>

        <div className="p-8 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-50 text-blue-800 text-xs font-bold">
            <Clock className="w-3.5 h-3.5" />
            <span>측정 전 · 2027년 3월 공개 예정 (INV-17)</span>
          </div>
          <h1 className="text-2xl font-black text-navy-950">
            이름 붙은 단위의 측정 수치는 2027년 3월 이후 공개됩니다
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {UNMEASURED_REGION_NOTICE}
          </p>
          <p className="text-xs text-slate-500 leading-relaxed bg-slate-50 p-4 rounded-xl">
            {PRINCIPLE_A_DISCLOSURE}
          </p>
          <div className="pt-2 flex flex-wrap gap-3">
            <Link
              href="/prereg"
              className="px-4 py-2 rounded-xl bg-navy-900 text-gold-300 text-xs font-bold"
            >
              사전 등록 원장 보기
            </Link>
            <Link
              href="/method"
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-800 text-xs font-semibold"
            >
              측정 방법론 보기
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const fullPath = path.resolve(process.cwd(), report.reportPath);
  if (!fs.existsSync(fullPath)) {
    notFound();
  }

  const rawMarkdown = fs.readFileSync(fullPath, 'utf-8');
  const htmlContent = marked.parse(rawMarkdown) as string;

  return (
    <div className="min-h-screen bg-[#fbfbfa] text-slate-900 pb-20">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'TechArticle',
          headline: report.title,
          datePublished: report.date,
          url: `${PUBLIC_SITE_URL}/reports/${report.slug}`,
          description: report.subtitle,
        }}
      />

      <div className="bg-white border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between text-xs">
          <Link
            href="/reports"
            className="inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:text-navy-950"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>공개 보고서 목록</span>
          </Link>

          <a
            href={`/api/reports/${report.slug}/download?format=md`}
            download
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold transition-colors"
          >
            <Download className="w-3.5 h-3.5" />
            <span>마크다운 다운로드</span>
          </a>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        <div className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-8 shadow-sm space-y-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span className="font-bold bg-gold-400/20 text-navy-900 px-2.5 py-0.5 rounded-md">
              {report.unitName}
            </span>
            <span className="font-mono inline-flex items-center gap-1">
              <Calendar className="w-3.5 h-3.5 text-slate-400" />
              {report.date} 기준
            </span>
          </div>

          <h1 className="text-2xl sm:text-4xl font-black text-navy-950 tracking-tight">
            {report.title}
          </h1>
          <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
            {report.subtitle}
          </p>
          <div className="p-3.5 rounded-xl bg-slate-50 text-xs text-slate-600 flex items-start gap-2">
            <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
            <span>{report.scopeNote}</span>
          </div>
        </div>

        <article
          className="bg-white rounded-2xl border border-slate-200 p-6 sm:p-10 shadow-sm prose prose-slate max-w-none"
          dangerouslySetInnerHTML={{ __html: htmlContent }}
        />
      </div>
    </div>
  );
}
