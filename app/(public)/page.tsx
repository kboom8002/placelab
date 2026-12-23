// app/(public)/page.tsx
// 모두의 정답노트 (Jeongdap Note) 방화벽 내장형 홈 메타 화면 (FR-144 · FR-145)
// - Server Component / ISR (3600s)
// - Zone A: 공익 정밀 측정 & 상시 관측 코어 (INV-1 · INV-2 · INV-3 · INV-14 · INV-17)
// - Zone B: 시민 참여 · 정책 테마 발굴 · 사람 검증 이중 루프 (INV-4 참여 분모 격리 · INV-18)
// - Zone C: 지자체 무료 공익 포털 & 오픈 사이언스 검증 원장 (EVIDENCE.md SSOT 실시간 연동 · INV-11 · INV-12)
// - Zone D: 민간 · 상권 · 수직 업종 스튜디오 & 외부 연동 API (A원칙 상업 방화벽 격리 · INV-17)
// - Zone E: 연구 아카이브(K16 · 구 L1 접이식) & 운영·판정 통합 관제 도크 (OPS_ROLES)

import React from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Send,
  Sparkles,
  ArrowRight,
  ShieldCheck,
  FileText,
  FileCheck2,
  MapPin,
  Map,
  Calendar,
  Landmark,
  Users,
  UserCheck,
  Compass,
  AlertTriangle,
  Newspaper,
  Database,
  Wrench,
  Scale,
  CheckSquare,
  ListOrdered,
  Bot,
  FileSpreadsheet,
  Lock,
} from 'lucide-react';
import { getUnitsByPopulation } from '@/lib/db/units';
import { CURRENT_METHOD_VERSION } from '@/lib/constants/measurement';
import { isNamedUnitPublicationOpen, PUBLIC_SITE_URL } from '@/lib/constants/site';
import { loadEvidenceLedger } from '@/lib/governance/evidence-ledger';
import { JsonLd } from '@/components/seo/JsonLd';
import { SourceNote } from '@/components/ui/SourceNote';
import { RoleQuickRouter } from '@/components/home/RoleQuickRouter';
import { CommercialFirewallZone } from '@/components/home/CommercialFirewallZone';
import { LegacyTechAccessCollapsible } from '@/components/home/LegacyTechAccessCollapsible';
import { OpsCommandDock } from '@/components/home/OpsCommandDock';

export const revalidate = 3600;

export default async function HomePage() {
  const [localGovUnits, specialZoneUnits] = await Promise.all([
    getUnitsByPopulation('local_gov'),
    getUnitsByPopulation('special_zone'),
  ]);

  let evidenceSummary = {
    totalClaims: 0,
    verified: 0,
    pilot: 0,
    unverified: 0,
    exceptionCount: 0,
    loaded: false,
  };

  try {
    const ledger = loadEvidenceLedger();
    evidenceSummary = {
      totalClaims: ledger.claims.length,
      verified: ledger.counts['검증됨'],
      pilot: ledger.counts['파일럿'],
      unverified: ledger.counts['미검증'],
      exceptionCount: ledger.policyExceptions.length,
      loaded: true,
    };
  } catch {
    evidenceSummary.loaded = false;
  }

  const namedOpen = isNamedUnitPublicationOpen();

  return (
    <div className="space-y-14 pb-16">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'ItemList',
          name: '모두의 정답노트 메타 화면 — 전 트랙 탐색 지도',
          url: PUBLIC_SITE_URL,
          itemListElement: [
            { '@type': 'ListItem', position: 1, name: '내 지역 찾기', url: `${PUBLIC_SITE_URL}/regions` },
            { '@type': 'ListItem', position: 2, name: '공식 근거 구간 지도', url: `${PUBLIC_SITE_URL}/maps` },
            { '@type': 'ListItem', position: 3, name: '주간 질문 & 기상도', url: `${PUBLIC_SITE_URL}/weekly` },
            { '@type': 'ListItem', position: 4, name: '공개 보고서 및 공식 문서 안내서', url: `${PUBLIC_SITE_URL}/reports` },
            { '@type': 'ListItem', position: 5, name: '시민 확인단 작업대', url: `${PUBLIC_SITE_URL}/crew` },
            { '@type': 'ListItem', position: 6, name: '증거 대장 (SSOT)', url: `${PUBLIC_SITE_URL}/evidence` },
            { '@type': 'ListItem', position: 7, name: 'MAPS 스튜디오 (A원칙 방화벽 분리)', url: `${PUBLIC_SITE_URL}/studio` },
            { '@type': 'ListItem', position: 8, name: '로컬레이다 공개 쇼케이스', url: `${PUBLIC_SITE_URL}/local-radar` },
            { '@type': 'ListItem', position: 9, name: 'Gap-Service API v1 & 정동 프로브 Tier 규격', url: `${PUBLIC_SITE_URL}/specs/gap-service` },
          ],
        }}
      />

      {/* Section 1. 메타 히어로 & 5대 방문자 역할 런처 */}
      <section className="relative bg-navy-950 text-white overflow-hidden border-b border-white/10 pt-14 pb-16 sm:pt-18 sm:pb-20">
        <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[1100px] h-[420px] bg-gradient-to-b from-navy-800/40 via-gold-500/5 to-transparent blur-3xl pointer-events-none" />

        <div className="relative max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/5 border border-white/10 text-gold-300 text-xs font-semibold backdrop-blur-md">
              <Sparkles className="w-3.5 h-3.5 text-gold-400" />
              <span>방법론 {CURRENT_METHOD_VERSION} 사전 등록 공개 · 민간 공익 자체 측정 (D103)</span>
            </div>
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-emerald-500/10 border border-emerald-400/20 text-emerald-300 text-xs font-semibold">
              {namedOpen
                ? '단위 실명 수치 공표 게이트 열림 (2027-03+)'
                : '2027-03 이전 단위 실명 수치 비공개 게이트 가동 중 (INV-17)'}
            </span>
          </div>

          <div className="max-w-3xl space-y-4">
            <h1 className="text-3xl sm:text-5xl lg:text-6xl font-black tracking-tight leading-[1.15] text-white">
              모두의 정답노트
              <span className="block mt-1 text-transparent bg-clip-text bg-gradient-to-r from-gold-300 via-gold-400 to-amber-200">
                AI가 우리 동네를 제대로 답하는가
              </span>
            </h1>

            <p className="text-base sm:text-lg text-slate-300 leading-relaxed max-w-2xl font-normal">
              광역 16곳 · 기초 227곳과 특별구역(독립 도메인 A형 6곳)을 모집단별로 분리해 생성형 AI의 공식 근거율과 피해 위험을 독립 측정합니다.
              단일 합산 점수나 서열표를 만들지 않으며, 공익 트랙과 민간 스튜디오·연동 API는 A원칙 방화벽으로 완전 분리해 운영합니다.
            </p>
          </div>

          {/* 주요 직행 액션 */}
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/regions"
              className="inline-flex items-center gap-2 px-5 py-3 bg-gradient-to-r from-gold-400 to-gold-500 hover:from-gold-300 hover:to-gold-400 text-navy-950 text-sm font-bold rounded-xl shadow-lg transition-all"
            >
              <MapPin className="w-4 h-4" />
              내 지역 찾기 (광역 16 · 기초 227)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/portal"
              className="inline-flex items-center gap-2 px-5 py-3 bg-white/10 hover:bg-white/15 text-sky-200 text-sm font-semibold rounded-xl border border-sky-400/30 transition-all"
            >
              <Wrench className="w-4 h-4 text-sky-300" />
              지자체 무료 공익 포털
            </Link>
            <Link
              href="/prereg"
              className="inline-flex items-center gap-2 px-5 py-3 bg-white/5 hover:bg-white/10 text-gold-300 text-sm font-semibold rounded-xl border border-white/10 transition-all"
            >
              <FileText className="w-4 h-4 text-gold-400" />
              1차 사전 등록서
            </Link>
            <Link
              href="/report"
              className="inline-flex items-center gap-2 px-5 py-3 bg-white/5 hover:bg-white/10 text-slate-200 text-sm font-semibold rounded-xl border border-white/10 transition-all"
            >
              <Send className="w-4 h-4 text-gold-400" />
              AI 오답 신고판
            </Link>
          </div>

          {/* 4대 핵심 신뢰 원칙 요약 */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-4 border-t border-white/10">
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span><strong>2대 공표 지표</strong> · 공식 근거율(S3) & 피해 위험 건수</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span><strong>서열·합산 점수 배제</strong> · 3구간 가나다순 표기 (INV-3)</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span><strong>사전 등록 공표</strong> · 가설·반증 조건 선행 고정 (INV-11)</span>
            </div>
            <div className="flex items-center gap-2.5 text-xs text-slate-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
              <span><strong>A원칙 독립성</strong> · 측정 대상 유료 상품 판매 금지 (INV-17)</span>
            </div>
          </div>

          {/* 5대 방문자 역할별 1-Click 런처 */}
          <RoleQuickRouter />
        </div>
      </section>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-14">
        {/* Section 2. Zone A — 공익 정밀 측정 & 상시 관측 코어 */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-navy-100 text-navy-900 text-xs font-bold mb-1">
                <FileCheck2 className="w-3.5 h-3.5 text-navy-700" />
                <span>Zone A · 공익 정밀 측정 & 상시 관측 코어</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-navy-950 tracking-tight">
                방어(정답 대조)와 능동(등장·정체성 관측)의 결합
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                5곳 기준 패널 550문항×9회 정밀 측정과 주간 상시 관측을 분리 운영하며, 재난·안전 문항은 공개 지표에서 제외합니다(INV-16).
              </p>
            </div>
            <Link
              href="/method"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-950 hover:text-gold-600 transition-colors shrink-0 bg-slate-100 hover:bg-slate-200 px-3 py-1.5 rounded-lg"
            >
              <BookOpen className="w-3.5 h-3.5" />
              측정 방법론 v1.0 전문
            </Link>
          </div>

          {/* 출처 4단 & 공개 머리 지표 2종 스트립 */}
          <div className="p-4 sm:p-5 rounded-2xl bg-slate-900 text-white grid grid-cols-1 lg:grid-cols-12 gap-4 items-center">
            <div className="lg:col-span-8 flex flex-wrap items-center gap-2 text-xs">
              <span className="font-bold text-gold-300 pr-1">출처 4단 판정:</span>
              <span className="px-2.5 py-1 rounded-lg bg-white/10">1단 검색에 뜸</span>
              <span className="text-slate-500">→</span>
              <span className="px-2.5 py-1 rounded-lg bg-white/10">2단 AI가 읽음</span>
              <span className="text-slate-500">→</span>
              <span className="px-2.5 py-1 rounded-lg bg-gold-500/20 text-gold-200 font-semibold">3단 첫 근거가 됨</span>
              <span className="text-slate-500">→</span>
              <span className="px-2.5 py-1 rounded-lg bg-emerald-500/20 text-emerald-200 font-semibold">4단 내용이 맞음</span>
              <span className="px-2.5 py-1 rounded-lg bg-slate-800 text-slate-300 border border-white/10">
                + 공급 공백 분리
              </span>
            </div>
            <div className="lg:col-span-4 lg:border-l lg:border-white/10 lg:pl-4 text-xs text-slate-300">
              <span className="font-bold text-white block">공개 머리 지표 2종 (INV-14)</span>
              <span>공식 근거율(95% 신뢰 구간 병기) · 피해 위험 건수</span>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Link
              href="/regions"
              className="group p-5 rounded-2xl bg-white border border-slate-200 hover:border-gold-400 hover:shadow-md transition-all space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <MapPin className="w-3.5 h-3.5 text-gold-600" />
                  내 지역 찾기
                </span>
                <span className="text-[11px] font-mono text-slate-400">광역 16 · 기초 227</span>
              </div>
              <h3 className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                지역별 공식 근거율 · 피해 위험 · 주간 상태
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                2027-03 이전 단위 실명 수치는 「측정 전」으로 투명하게 표기합니다(INV-17).
              </p>
            </Link>

            <Link
              href="/maps"
              className="group p-5 rounded-2xl bg-white border border-slate-200 hover:border-gold-400 hover:shadow-md transition-all space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <Map className="w-3.5 h-3.5 text-gold-600" />
                  공식 근거 구간 지도
                </span>
                <span className="text-[11px] font-mono text-slate-400">3구간 · 가나다순</span>
              </div>
              <h3 className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                많음 · 보통 · 적음 (고정 경계 3구간)
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                서열표 없이 구간 내 가나다순 표기와 도형(●·▲·◆)을 함께 제공합니다.
              </p>
            </Link>

            <Link
              href="/weekly"
              className="group p-5 rounded-2xl bg-white border border-slate-200 hover:border-gold-400 hover:shadow-md transition-all space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <Calendar className="w-3.5 h-3.5 text-gold-600" />
                  주간 질문 & 기상도
                </span>
                <span className="text-[11px] font-mono text-slate-400">격주 · 4주 창</span>
              </div>
              <h3 className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                방어판·능동판 격주 발행과 등장 기상도
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                「안정·신규」 등장 지역만 공개하며 미등장 지역 명단은 산출하지 않습니다(INV-15).
              </p>
            </Link>

            <Link
              href="/culture"
              className="group p-5 rounded-2xl bg-white border border-slate-200 hover:border-gold-400 hover:shadow-md transition-all space-y-2.5"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <Landmark className="w-3.5 h-3.5 text-gold-600" />
                  지역 문화 트랙
                </span>
                <span className="text-[11px] font-mono text-slate-400">180문항 · 탐색</span>
              </div>
              <h3 className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                유산 · 음식 · 축제 · 자연 · 인물·이야기
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                문화 정본 인용 여부와 온라인 공식 문서 부재(공급 공백)를 분리합니다.
              </p>
            </Link>

            <Link
              href="/reports"
              className="group p-5 rounded-2xl bg-white border border-gold-300/80 hover:border-gold-500 hover:shadow-md transition-all space-y-2.5 lg:col-span-2"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-900 bg-gold-50 px-2.5 py-1 rounded-lg">
                  <Newspaper className="w-3.5 h-3.5 text-gold-600" />
                  공개 보고서 & 공식 문서 안내서
                </span>
                <span className="text-[11px] font-mono text-gold-700 font-semibold">/reports</span>
              </div>
              <h3 className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                기계 가독성 정비 지침 및 방법 검증 보고서 아카이브
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                2027-03 이전 실명 단위 수치를 제외하고, 누구나 무료로 참고할 수 있는 구조화 가이드와 공개 보고서를 제공합니다.
              </p>
            </Link>

            <Link
              href="/units"
              className="group p-5 rounded-2xl bg-white border border-slate-200 hover:border-gold-400 hover:shadow-md transition-all space-y-2.5 lg:col-span-2"
            >
              <div className="flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <ListOrdered className="w-3.5 h-3.5 text-gold-600" />
                  단위 마스터 사전 (행정코드순)
                </span>
                <span className="text-[11px] font-mono text-slate-400">FR-117 · /units</span>
              </div>
              <h3 className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                4종 식별자 교차 매핑 (광역 16 · 기초 227 · 특별구역 A형 6)
              </h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                <code>lg-*</code>, <code>AG-*</code>, 5자리 행정코드, 영문 슬러그를 연결하고 공유 카드(OG)까지 제공합니다.
              </p>
            </Link>
          </div>
        </section>

        {/* Section 3. Zone B — 시민 참여 · 정책 테마 발굴 · 사람 검증 이중 루프 */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold mb-1">
                <Users className="w-3.5 h-3.5 text-emerald-600" />
                <span>Zone B · 시민 참여 · 정책 테마 발굴 · 사람 검증 (INV-4 참여 분모 격리)</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-navy-950 tracking-tight">
                시민과 함께 찾고 검증하는 이중 루프
              </h2>
              <p className="text-xs sm:text-sm text-slate-500 mt-0.5">
                자발적 참여·제보 결과는 항상 <strong>&ldquo;참여한 N곳 중 …&rdquo;</strong>으로만 표기하며 공익 정밀 측정 지표와 합산하지 않습니다.
              </p>
            </div>
            <Link
              href="/join"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg transition-colors shrink-0"
            >
              함께하기 허브 (/join)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* 오답 신고 & 클러스터 */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-lg">
                  <AlertTriangle className="w-3.5 h-3.5" />
                  Floor Hunter · 신고판
                </span>
                <h3 className="text-sm font-black text-navy-950">AI 오답 제보 & 클러스터 현황판</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  정부 입장·재난·개별 영리 업소 신고는 접수 단계에서 차단됩니다(INV-18).
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 text-xs font-bold">
                <Link href="/report" className="text-rose-700 hover:underline">신고하기 (/report)</Link>
                <span className="text-slate-300">·</span>
                <Link href="/dashboard/reports" className="text-navy-900 hover:underline">클러스터 (/dashboard/reports)</Link>
              </div>
            </div>

            {/* 정책테마랩 4단계 */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-800 bg-blue-50 px-2.5 py-1 rounded-lg">
                  <Compass className="w-3.5 h-3.5" />
                  정책테마랩 (FR-60~68)
                </span>
                <h3 className="text-sm font-black text-navy-950">생활 질문 수집 · 지도 · 문항 스튜디오</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  7대 생활주제 × 6대 과업단계 매트릭스로 질문 빈칸을 찾고 표준 문항으로 정제합니다.
                </p>
              </div>
              <div className="flex flex-wrap gap-x-2 gap-y-1 pt-2 border-t border-slate-100 text-[11px] font-semibold text-blue-800">
                <Link href="/theme-lab" className="hover:underline">허브</Link>
                <Link href="/theme-lab/submit" className="hover:underline">질문함</Link>
                <Link href="/theme-lab/map" className="hover:underline">질문지도</Link>
                <Link href="/theme-lab/themes" className="hover:underline">테마</Link>
                <Link href="/theme-lab/studio" className="hover:underline">스튜디오</Link>
              </div>
            </div>

            {/* 시민 확인단 작업대 */}
            <div className="p-5 rounded-2xl bg-white border border-emerald-200 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg">
                  <UserCheck className="w-3.5 h-3.5" />
                  시민 확인단 (H5)
                </span>
                <h3 className="text-sm font-black text-navy-950">2% 표본 사람 검수 작업대</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  만 19세 이상 · 연습 5문항 통과 · 2인 독립 배정 · 위약 10% 혼합 · 거주지 배제(COI).
                </p>
              </div>
              <div className="pt-2 border-t border-slate-100">
                <Link href="/crew" className="inline-flex items-center gap-1 text-xs font-bold text-emerald-800 hover:underline">
                  작업대 열기 (/crew)
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>

            {/* 표준 셀프체크 */}
            <div className="p-5 rounded-2xl bg-white border border-slate-200 flex flex-col justify-between space-y-4">
              <div className="space-y-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 bg-slate-100 px-2.5 py-1 rounded-lg">
                  <CheckSquare className="w-3.5 h-3.5" />
                  표준 셀프체크 (FR-4~7)
                </span>
                <h3 className="text-sm font-black text-navy-950">프롬프트 복사 & 조건 기록 제출</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  지명 12 + 무지명 8 표준 문항을 지역명에 맞춰 복사해 직접 확인하고 결과를 제출합니다.
                </p>
              </div>
              <div className="flex flex-wrap gap-2 pt-2 border-t border-slate-100 text-xs font-bold">
                <Link href="/selfcheck" className="text-navy-900 hover:underline">셀프체크 (/selfcheck)</Link>
                <span className="text-slate-300">·</span>
                <Link href="/submit" className="text-slate-600 hover:underline">결과 제출 (/submit)</Link>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4. Zone C — 지자체 무료 공익 포털 & 오픈 사이언스 검증 원장 */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-sky-50 text-sky-800 border border-sky-200 text-xs font-bold mb-1">
                <Wrench className="w-3.5 h-3.5 text-sky-600" />
                <span>Zone C · 지자체 무료 공익 포털 & 오픈 사이언스 검증 원장</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-navy-950 tracking-tight">
                투명한 증거 대장과 기관 자발 등록 체계
              </h2>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 지자체 무료 공익 포털 대표 카드 */}
            <div className="lg:col-span-5 p-6 rounded-2xl bg-navy-950 text-white border border-sky-500/30 flex flex-col justify-between space-y-5">
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-sky-500/20 text-sky-200 text-xs font-bold">
                    <Wrench className="w-3.5 h-3.5" />
                    지자체 무료 공익 포털
                  </span>
                  <span className="inline-flex items-center gap-1 text-[10px] font-mono text-slate-300">
                    <Lock className="w-3 h-3" /> GOV_ROLES · 전액 무료
                  </span>
                </div>
                <h3 className="text-lg sm:text-xl font-black leading-snug">
                  정비 사건(F~N) · 알리기 사건(M~W) · 정체성 선언표 등록부
                </h3>
                <p className="text-xs text-slate-300 leading-relaxed">
                  지자체 담당자는 비용 없이 공식 문서 정비와 지역 정체성 선언표를 직접 등록하고,
                  <strong> +2주 · +6주 자동 재측정</strong>으로 변화를 확인합니다. 자발적 등록 통계는
                  &ldquo;등록한 N곳 중 …&rdquo;으로만 분리 표기합니다(INV-4 · INV-17).
                </p>
              </div>
              <div className="flex flex-wrap gap-2.5">
                <Link
                  href="/portal"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-navy-950 text-xs font-black transition-colors"
                >
                  포털 열기 (/portal)
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
                <Link
                  href="/corrections"
                  className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 text-white text-xs font-semibold transition-colors"
                >
                  판정 정정 · 반론 신청
                </Link>
              </div>
            </div>

            {/* 실시간 EVIDENCE.md 정본 대장 & 투명성 링크 */}
            <div className="lg:col-span-7 p-6 rounded-2xl bg-white border border-slate-200 space-y-5 flex flex-col justify-between">
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-navy-900">
                    <Database className="w-4 h-4 text-gold-600" />
                    증거 대장 단일 정본 상태 (`docs/EVIDENCE.md` 실시간 파싱 · INV-12)
                  </div>
                  <Link href="/evidence" className="text-xs font-bold text-navy-900 hover:text-gold-600 underline">
                    전체 대장 열람 →
                  </Link>
                </div>

                {evidenceSummary.loaded ? (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center">
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="text-xl font-black text-navy-950">{evidenceSummary.totalClaims}</div>
                      <div className="text-[11px] text-slate-500 font-semibold">등록 주장 총계</div>
                    </div>
                    <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                      <div className="text-xl font-black text-emerald-800">{evidenceSummary.verified}</div>
                      <div className="text-[11px] text-emerald-700 font-semibold">검증됨</div>
                    </div>
                    <div className="p-3 rounded-xl bg-blue-50 border border-blue-200">
                      <div className="text-xl font-black text-blue-800">{evidenceSummary.pilot}</div>
                      <div className="text-[11px] text-blue-700 font-semibold">파일럿</div>
                    </div>
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                      <div className="text-xl font-black text-amber-800">{evidenceSummary.unverified}</div>
                      <div className="text-[11px] text-amber-700 font-semibold">미검증 (검증 예정)</div>
                    </div>
                  </div>
                ) : (
                  <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
                    상세 주장 상태는 증거 대장(`/evidence`)에서 확인하실 수 있습니다.
                  </div>
                )}

                <p className="text-[11px] text-slate-500">
                  검증되지 않은 가설을 확정처럼 말하지 않습니다. 정책 예외 등록부(`P-{evidenceSummary.exceptionCount || 1}`)와 반증 조건을 모두 공개합니다.
                </p>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-3 border-t border-slate-100 text-xs">
                <Link href="/prereg" className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 font-bold text-navy-900 flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-gold-600 shrink-0" />
                  사전 등록
                </Link>
                <Link href="/disclosure" className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 font-bold text-navy-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                  이해관계 공시
                </Link>
                <Link href="/press" className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 font-bold text-navy-900 flex items-center gap-1.5">
                  <FileSpreadsheet className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                  보도 키트
                </Link>
                <Link href="/bot" className="p-2.5 rounded-xl bg-slate-50 hover:bg-slate-100 font-bold text-navy-900 flex items-center gap-1.5">
                  <Bot className="w-3.5 h-3.5 text-slate-600 shrink-0" />
                  수집기 안내
                </Link>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                <span>학술·언론 원본 기록 검증 패킷 요청은 이해관계 공시(/disclosure)에서 접수합니다.</span>
                <Link href="/cite" className="font-bold text-navy-900 hover:underline">인용 가이드 (/cite) →</Link>
              </div>
            </div>
          </div>
        </section>

        {/* Section 5. Zone D — 민간·상권·업종별 스튜디오 & 외부 연동 API (A원칙 상업 방화벽 격리) */}
        <CommercialFirewallZone />

        {/* Section 6. Zone E — 연구·보존 아카이브 & 통합 운영 관제 도크 */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-700 text-xs font-bold mb-1">
                <span>Zone E · 연구 아카이브 & 통합 운영 관제</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-navy-950 tracking-tight">
                형평성 연구 · 보존 아카이브 · 운영자 관제 도크
              </h2>
            </div>
          </div>

          {/* 대상군 형평성 측정 K16 카드 */}
          <Link
            href="/equity"
            className="group p-5 rounded-2xl bg-white border border-slate-200 hover:border-gold-400 hover:shadow-md transition-all flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="flex items-start gap-3">
              <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                <Scale className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <div className="text-sm font-black text-navy-950 group-hover:text-gold-600 transition-colors">
                  대상군 · 다국어 형평성 측정 연구 (K16 · FR-60~62)
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  취약계층·고령층·외국인 등 수혜 대상군별 정보 격차 가설(`C-10`)과 사전 등록 기반 비교 프레임워크를 열람합니다.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-bold text-navy-900 shrink-0">
              열람하기 (/equity)
              <ArrowRight className="w-4 h-4" />
            </span>
          </Link>

          {/* 구 Layer 1 robots.txt 보존 대시보드 (접이식) */}
          <LegacyTechAccessCollapsible
            initialLocalGovUnits={localGovUnits}
            initialSpecialZoneUnits={specialZoneUnits}
          />

          {/* 운영·판정 10대 콘솔 통합 관제 도크 */}
          <OpsCommandDock />
        </section>

        <SourceNote
          date="2026-12-21"
          version={CURRENT_METHOD_VERSION}
          sourceText="모두의 정답노트(Jeongdap Note) 방화벽 내장형 메타 화면 · 방법론 v1.0 사전 등록 및 증거 대장(docs/EVIDENCE.md) 정본 연동"
        />
      </div>
    </div>
  );
}
