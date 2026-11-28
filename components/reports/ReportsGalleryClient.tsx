'use client';

import React, { useState, useMemo } from 'react';
import Link from 'next/link';
import {
  Search,
  ArrowRight,
  FileCheck2,
  ShieldCheck,
} from 'lucide-react';
import type { DiagnosticReportMeta } from '@/lib/reports/diagnostic-reports';

interface ReportsGalleryClientProps {
  reports: DiagnosticReportMeta[];
}

export const ReportsGalleryClient: React.FC<ReportsGalleryClientProps> = ({
  reports,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');

  const categories = [
    { id: 'all', label: '전체 보기', count: reports.length },
    {
      id: 'strategy_playbook',
      label: '공개 기술 지침',
      count: reports.filter((r) => r.category === 'strategy_playbook').length,
    },
    {
      id: 'spec_output',
      label: '규격 검증 기록',
      count: reports.filter((r) => r.category === 'spec_output').length,
    },
  ];

  const filteredReports = useMemo(() => {
    return reports.filter((r) => {
      const matchCat =
        selectedCategory === 'all' || r.category === selectedCategory;
      const q = searchQuery.trim().toLowerCase();
      const matchSearch =
        !q ||
        r.title.toLowerCase().includes(q) ||
        r.unitName.toLowerCase().includes(q) ||
        r.region.toLowerCase().includes(q) ||
        r.tags.some((t) => t.toLowerCase().includes(q)) ||
        r.keyFocus.toLowerCase().includes(q);
      return matchCat && matchSearch;
    });
  }, [reports, selectedCategory, searchQuery]);

  return (
    <div className="space-y-8">
      <div className="flex flex-col md:flex-row gap-4 items-stretch md:items-center justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0">
          {categories.map((c) => {
            const active = selectedCategory === c.id;
            return (
              <button
                key={c.id}
                onClick={() => setSelectedCategory(c.id)}
                className={`px-3.5 py-2 rounded-xl text-xs sm:text-sm font-semibold whitespace-nowrap transition-all flex items-center gap-1.5 ${
                  active
                    ? 'bg-navy-950 text-white shadow-sm'
                    : 'bg-white hover:bg-slate-100 text-slate-600 border border-slate-200/80'
                }`}
              >
                <span>{c.label}</span>
                <span
                  className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                    active
                      ? 'bg-gold-500 text-navy-950 font-bold'
                      : 'bg-slate-100 text-slate-500'
                  }`}
                >
                  {c.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="지침명, 키워드 검색 (예: Schema.org, robots.txt)"
            className="w-full pl-9 pr-4 py-2 bg-white border border-slate-200 rounded-xl text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-gold-400"
          />
        </div>
      </div>

      {filteredReports.length === 0 ? (
        <div className="p-12 text-center bg-white rounded-2xl border border-slate-200 text-slate-500 space-y-2">
          <p className="font-semibold text-base">공개된 문서가 없습니다.</p>
          <p className="text-xs text-slate-400">
            이름 붙은 단위 보고서는 2027년 3월 공표 이후 게시됩니다 (INV-17).
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {filteredReports.map((r) => (
            <div
              key={r.slug}
              className="bg-white rounded-2xl border border-slate-200/90 shadow-sm hover:shadow-md transition-all flex flex-col justify-between overflow-hidden"
            >
              <div className="p-6 space-y-4">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-navy-900 px-2.5 py-0.5 rounded-md bg-slate-100">
                      {r.region}
                    </span>
                    {r.category === 'spec_output' && (
                      <span className="font-bold text-navy-950 bg-gold-400/20 text-[10px] px-2 py-0.5 rounded-md flex items-center gap-1">
                        <FileCheck2 className="w-3 h-3 text-gold-600" /> 규격 기록
                      </span>
                    )}
                    <span className="text-slate-400 font-mono text-[11px]">
                      {r.date}
                    </span>
                  </div>
                  <span className="text-slate-500 text-[11px] font-medium bg-slate-50 border border-slate-100 px-2 py-0.5 rounded">
                    {r.officialCitationSummary}
                  </span>
                </div>

                <div>
                  <h3 className="text-xl font-bold text-navy-950 leading-snug">
                    <Link href={`/reports/${r.slug}`}>{r.title}</Link>
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1.5 leading-relaxed">
                    {r.subtitle}
                  </p>
                </div>

                <div className="space-y-2 pt-1 text-xs">
                  <div className="text-slate-700">
                    <span className="font-bold text-emerald-700">중점 사항: </span>
                    <span>{r.keyFocus}</span>
                  </div>
                  <div className="flex items-start gap-2 text-slate-600 bg-slate-50 p-2.5 rounded-lg">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    <span>{r.scopeNote}</span>
                  </div>
                </div>

                <div className="flex flex-wrap gap-1.5 pt-1">
                  {r.tags.map((tag) => (
                    <span
                      key={tag}
                      className="text-[11px] px-2 py-0.5 rounded-md bg-slate-100 text-slate-600"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              </div>

              <div className="px-6 py-3.5 bg-slate-50/80 border-t border-slate-100 flex items-center justify-between">
                <Link
                  href={`/reports/${r.slug}`}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-950 hover:text-gold-600"
                >
                  <span>문서 열람</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <span className="text-[11px] text-slate-400">
                  {r.groundingSummary}
                </span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
