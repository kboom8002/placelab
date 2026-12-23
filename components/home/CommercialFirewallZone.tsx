// components/home/CommercialFirewallZone.tsx
// FR-144 · INV-17: Zone D — A원칙 상업·민간 방화벽 격리 구역
// 공공 측정(모두의 정답노트 · units · probe_*)과 DB·권한·브랜드를 완전 분리한다.

import React from 'react';
import Link from 'next/link';
import {
  ShieldAlert,
  Sparkles,
  Radar,
  Layers,
  Server,
  ArrowRight,
  Lock,
} from 'lucide-react';

export function CommercialFirewallZone() {
  return (
    <section
      aria-label="민간·상권·수직 업종 스튜디오 및 외부 연동 API (A원칙 방화벽 분리 구역)"
      className="rounded-3xl border-2 border-indigo-200 bg-gradient-to-br from-slate-50 via-indigo-50/40 to-white p-6 sm:p-8 space-y-6 shadow-sm"
    >
      {/* 상업 방화벽 고정 배너 */}
      <div className="p-4 rounded-2xl bg-indigo-950 text-white flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <ShieldAlert className="w-5 h-5 text-indigo-300 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="text-xs sm:text-sm font-black text-indigo-100">
              Zone D · A원칙 상업·민간 방화벽 격리 구역 (INV-17 · ADR-0025 · ADR-0026)
            </div>
            <p className="text-[11px] sm:text-xs text-indigo-200 leading-relaxed">
              아래 4개 시스템은 민간 기업·병의원·소상공인·외부 연동 파트너 전용이며 공공 측정 DB(<code>units</code> · <code>probe_*</code>)와 완전 분리됩니다.
              지방자치단체(<code>.go.kr</code>)에는 유·무상 상품을 제공하지 않습니다.
            </p>
          </div>
        </div>
        <Link
          href="/portal"
          className="px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold whitespace-nowrap shrink-0 transition-colors"
        >
          지자체 무료 포털로 이동 →
        </Link>
      </div>

      {/* 4대 민간·연동 시스템 카드 */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {/* 1. MAPS 스튜디오 & AnswerRay */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-indigo-200/80 hover:border-indigo-400 hover:shadow-md transition-all flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-800 text-xs font-bold">
                <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                MAPS 스튜디오 & AnswerRay
              </span>
              <span className="text-[10px] font-mono text-slate-500">FR-97 ~ FR-112</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900">
              이원 시간(as-of) 6분류 판정 · 렌즈 1 페이지 신호 · 처방 실행물
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              등록 도메인의 <code>robots.txt</code>·본문 지표·JSON-LD를 무료 1회 점검하고, 고객사 워크스페이스에서
              3값 원인 진단·<code>P2/P4</code> 처방 실행물 배포 확인·대조군 이중차분(DiD)을 운영합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/studio"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors"
            >
              무료 점검 (/studio)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/workspace"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
            >
              <Lock className="w-3 h-3 text-slate-500" />
              워크스페이스 (/workspace)
            </Link>
          </div>
        </div>

        {/* 2. 로컬레이다 (LocalRadar) */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-emerald-200/90 hover:border-emerald-400 hover:shadow-md transition-all flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold">
                <Radar className="w-3.5 h-3.5 text-emerald-600" />
                로컬레이다 (LocalRadar)
              </span>
              <span className="text-[10px] font-mono text-slate-500">FR-93 ~ FR-96 · ADR-0025</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900">
              서귀포 · 강남 · 은평구 3대 상권 4국어 스캔 & 10분 JSON-LD
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              코호트 내 가게 실명을 가나다순(무서열)으로 비교하고, 영업시간·가격·예약·주차·동반 규정 5대 헛걸음 위험 항목을
              정본화해 Schema.org JSON-LD로 즉시 생성합니다(의료법 준수 필터 포함).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/local-radar"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold transition-colors"
            >
              공개 체험 & JSON-LD (/local-radar)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/kbrandlab/local"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
            >
              <Lock className="w-3 h-3 text-slate-500" />
              코호트 대시보드
            </Link>
          </div>
        </div>

        {/* 3. K-Brand Lab v3.0 & KPlaceLab 2.0 + 정동 프로브 Tier */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-amber-200/90 hover:border-amber-400 hover:shadow-md transition-all flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-900 text-xs font-bold">
                <Layers className="w-3.5 h-3.5 text-amber-600" />
                K-Brand Lab & KPlaceLab 2.0
              </span>
              <span className="text-[10px] font-mono text-slate-500">ADR-0042 · FR-130~143</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900">
              4대 업종 8탭 수직 실측 워크벤치 & 정동 프로브 Tier
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              <code>K-STAR</code> · <code>K-BEAUTY</code> · <code>제주 사계 K-PLACE</code> · <code>의료 비공개(M01)</code>를
              시연/재현/실측(<code>synthetic/replay/live</code>) 4중 격리로 운영하며, L2 이상 <code>vibespec</code> 기반
              정동 4값 규칙 판정(<code>affect-tier</code>)과 연계합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/kbrandlab/v2"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-amber-300 text-xs font-bold transition-colors"
            >
              <Lock className="w-3 h-3" />
              2.0 워크벤치 (/kbrandlab/v2)
            </Link>
            <Link
              href="/kbrandlab"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
            >
              K-Brand Lab v3.0
            </Link>
          </div>
        </div>

        {/* 4. Gap-Service & BSW Preflight v1 API */}
        <div className="p-5 sm:p-6 rounded-2xl bg-white border border-slate-200 hover:border-slate-400 hover:shadow-md transition-all flex flex-col justify-between space-y-4">
          <div className="space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold">
                <Server className="w-3.5 h-3.5 text-slate-700" />
                Gap-Service v1 & 정동 Tier 규격
              </span>
              <span className="text-[10px] font-mono text-slate-500">FR-123 ~ FR-129</span>
            </div>
            <h3 className="text-base sm:text-lg font-black text-slate-900">
              외부 연계 API (`/api/v1/*` 8종) · BSW Preflight v1
            </h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              원자적 멱등 프로브 원장, <code>DAV-1</code> 호환, 승인 호출자 전용 5묶음 슬롯 판독 증표,
              30일 만료 요청 로그 분리, 공유 사전 등록 해시 검증 및 비브랜드 주제 탐색 계약 규격을 제공합니다.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
            <Link
              href="/specs/gap-service"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold transition-colors"
            >
              공개 규격 보기 (/specs/gap-service)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/ops/service-probes"
              className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition-colors"
            >
              <Lock className="w-3 h-3 text-slate-500" />
              관제 콘솔 (OPS)
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}
