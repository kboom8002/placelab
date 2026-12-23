'use client';

// components/home/LegacyTechAccessCollapsible.tsx
// FR-144 · INV-1 · ADR-0023: 구 Layer 1 robots.txt 보존 아카이브 경량 요약 & 접이식 상세 대시보드
// 모집단(local_gov vs special_zone)은 절대 합산하지 않고 각각 분리 표기한다.

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { ChevronDown, ChevronUp, Archive, ArrowRight } from 'lucide-react';
import type { UnitWithVerdict } from '@/lib/types/layers';
import { calculateCoverage } from '@/lib/utils/coverage';
import { DashboardClient } from '@/components/dashboard/DashboardClient';

interface LegacyTechAccessCollapsibleProps {
  initialLocalGovUnits: UnitWithVerdict[];
  initialSpecialZoneUnits: UnitWithVerdict[];
}

export function LegacyTechAccessCollapsible({
  initialLocalGovUnits,
  initialSpecialZoneUnits,
}: LegacyTechAccessCollapsibleProps) {
  const [expanded, setExpanded] = useState(false);

  const localStats = useMemo(
    () => calculateCoverage(initialLocalGovUnits, 'local_gov'),
    [initialLocalGovUnits]
  );
  const specialStats = useMemo(
    () => calculateCoverage(initialSpecialZoneUnits, 'special_zone'),
    [initialSpecialZoneUnits]
  );

  return (
    <div className="rounded-2xl bg-white border border-slate-200 p-5 sm:p-6 space-y-5 shadow-sm">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600">
            <Archive className="w-3.5 h-3.5 text-slate-500" />
            보존 아카이브 (구 Layer 1 · 2026-09 기준 동결 · ADR-0023)
          </div>
          <h3 className="text-base sm:text-lg font-black text-navy-950">
            전국 자치단체 및 특별구역 robots.txt 기술 접근성 아카이브
          </h3>
          <p className="text-xs text-slate-500">
            주간 스캔 크론은 동결되었으며 기존 판정 결과만 읽기 전용으로 보존합니다(두 모집단 비합산 · INV-1).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
            aria-expanded={expanded}
          >
            {expanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            {expanded ? '보존 상세 표 접기' : '보존 대시보드 상세 표 펼치기'}
          </button>
          <Link
            href="/labs/tech-access"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-navy-900 text-xs font-bold transition-colors"
          >
            전용 화면
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>

      {/* 모집단 분리 요약 카드 (합산 없음) */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between font-bold text-navy-950">
            <span>지방자치단체 모집단 (광역 16 · 기초 227)</span>
            <span className="font-mono text-slate-600">{localStats.total}건 로드</span>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
              개방 {localStats.open}
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
              전면 차단 {localStats.blockedAll}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
              선별 차단 {localStats.blockedSelective}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
              파일 없음 {localStats.noFile}
            </span>
            <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200">
              판정 불가 {localStats.undetermined}
            </span>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
          <div className="flex items-center justify-between font-bold text-navy-950">
            <span>특별구역 모집단 (독립 도메인 A형)</span>
            <span className="font-mono text-slate-600">{specialStats.total}건 로드</span>
          </div>
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200">
              개방 {specialStats.open}
            </span>
            <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-800 border border-rose-200">
              전면 차단 {specialStats.blockedAll}
            </span>
            <span className="px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
              선별 차단 {specialStats.blockedSelective}
            </span>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
              파일 없음 {specialStats.noFile}
            </span>
            <span className="px-2 py-0.5 rounded bg-purple-50 text-purple-800 border border-purple-200">
              판정 불가 {specialStats.undetermined}
            </span>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="pt-4 border-t border-slate-200">
          <DashboardClient
            initialLocalGovUnits={initialLocalGovUnits}
            initialSpecialZoneUnits={initialSpecialZoneUnits}
          />
        </div>
      )}
    </div>
  );
}
