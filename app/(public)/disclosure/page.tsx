// app/(public)/disclosure/page.tsx
// FR-89 · FR-118 · INV-1 · INV-12 · INV-17: 이해관계 공시 및 A원칙(측정·정비 분리) 선언문 (docs/EVIDENCE.md C-5 정본 일치)
import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ShieldCheck, Scale, Lock, FileCheck2, AlertCircle } from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';
import { loadEvidenceLedger } from '@/lib/governance/evidence-ledger';
import { PRINCIPLE_A_DISCLOSURE, SCOPE_EXCLUSION_NOTICE } from '@/lib/jeongdap';

export const metadata: Metadata = {
  title: '이해관계 공시 및 독립성 선언 (A원칙) — 모두의 정답노트',
  description:
    '측정 대상 지자체·공공기관에 정비·컨설팅 상품을 판매하거나 무상 제공하지 않는 A원칙과 데이터 방화벽, 과거 용역 이력 투명 공시 (INV-17)',
};

export default function DisclosurePage() {
  const ledger = loadEvidenceLedger();
  const c5 = ledger.claims.find((c) => c.id === 'C-5');

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-12">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          name: '이해관계 공시 및 측정 독립성 선언 (A원칙) — 모두의 정답노트',
          url: `${PUBLIC_SITE_URL}/disclosure`,
          description: PRINCIPLE_A_DISCLOSURE,
        }}
      />

      <div className="space-y-4 border-b border-slate-200 pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-navy-900 text-gold-400 text-xs font-semibold">
          <Scale className="w-3.5 h-3.5 text-gold-400" />
          CONFLICT OF INTEREST DISCLOSURE · 이해관계 공시 (INV-17 · D76)
        </div>
        <h1 className="text-3xl sm:text-4xl font-black text-navy-950 tracking-tight">
          이해관계 공시 및 측정 독립성 선언 (A원칙)
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
          측정 주체가 측정 대상에게 결과를 이유로 유료 컨설팅이나 정비 상품을 팔면 측정의 공정성은 무너집니다.
          모두의 정답노트(Jeongdap Note)는 <strong>A원칙(측정과 정비의 완전 분리)</strong>을 지킵니다.
        </p>
      </div>

      <div className="p-6 sm:p-8 rounded-2xl bg-navy-950 text-white border border-gold-500/30 space-y-4 shadow-lg">
        <div className="text-xs font-mono text-gold-400 uppercase tracking-wider">
          PRINCIPLE A · OFFICIAL STATEMENT
        </div>
        <p className="text-base sm:text-lg font-bold leading-relaxed text-white">
          &ldquo;{PRINCIPLE_A_DISCLOSURE}&rdquo;
        </p>
      </div>

      <section className="space-y-4">
        <h2 className="text-xl font-black text-navy-950">
          독립성 유지를 위한 4대 운영 규약
        </h2>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <div className="flex items-center gap-2 font-bold text-navy-950 text-sm">
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              1. 정비·컨설팅·유료 진단 판매 및 무상 제공 금지
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              측정 대상인 광역 16곳 · 기초 227곳 지방자치단체 및 특별구역에 정비 대행, 컨설팅, 맞춤형 유료 진단 보고서를 판매하지 않으며 영업 목적의 무상 정비 대행도 제공하지 않습니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <div className="flex items-center gap-2 font-bold text-navy-950 text-sm">
              <Lock className="w-4 h-4 text-blue-600" />
              2. 측정 조직과 상용 서비스 간 데이터 방화벽
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              공익 측정 파이프라인의 비공개 원시 데이터와 판정 대기열은 민간 전용 스튜디오(MAPS · K-Brand Lab · 로컬레이다)와 테이블·권한 수준에서 격리되며 영업 리드로 전용되지 않습니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <div className="flex items-center gap-2 font-bold text-navy-950 text-sm">
              <FileCheck2 className="w-4 h-4 text-purple-600" />
              3. 공개경쟁 입찰·교육 용역 이력 의무 공시
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              운영 주체가 공공기관 공개경쟁 연구·교육 용역을 수행했거나 수행하는 경우, 과업 성격과 기간을 본 페이지 및 증거 대장에 그대로 등록하며 문항·판정 산식에는 일체 반영하지 않습니다.
            </p>
          </div>

          <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2">
            <div className="flex items-center gap-2 font-bold text-navy-950 text-sm">
              <AlertCircle className="w-4 h-4 text-amber-600" />
              4. 측정 제외 영역 (INV-18)
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              {SCOPE_EXCLUSION_NOTICE}
            </p>
          </div>
        </div>
      </section>

      <section className="bg-slate-50 rounded-2xl border border-slate-200 p-6 space-y-3">
        <h2 className="text-base font-black text-navy-950">
          등록된 지자체 관련 용역·이해관계 정본 내역 (EVIDENCE.md C-5 동기화)
        </h2>
        <ul className="list-disc list-inside text-xs sm:text-sm text-slate-700 space-y-1.5 leading-relaxed">
          <li>
            <strong>측정·진단·정비 유상 계약 (Layer 3 · P1 · P2 · P4):</strong>{' '}
            <strong>0건</strong> (현 A원칙에 따라 측정 대상 지자체 판매 영구 중단)
          </li>
          <li>
            <strong>과거 비측정 교육·운영 이력 (C-5):</strong>{' '}
            {c5?.evidence ??
              '증평군 시민AI기자단 확정 1건 — 측정 상품이 아니라 교육·운영 사업'}
          </li>
          <li>
            <strong>1차 정밀 측정 및 주간 상시 관측 재원:</strong> 전액 자체 재원(민간 공익 자체 사업)으로 수행
          </li>
        </ul>
        <div className="pt-2">
          <Link
            href="/evidence"
            className="text-xs font-bold text-navy-900 underline hover:text-gold-600"
          >
            증거 대장(EVIDENCE.md) 전문 보기 →
          </Link>
        </div>
      </section>
    </div>
  );
}
