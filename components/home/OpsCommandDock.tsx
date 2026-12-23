'use client';

// components/home/OpsCommandDock.tsx
// FR-144 · FR-145: 하단 접이식 운영·판정 통합 관제 도크 (OPS_ROLES 10대 콘솔 + 통합 로그인 런처)

import React, { useState } from 'react';
import Link from 'next/link';
import { Lock, ChevronDown, ChevronUp, ArrowRight, ShieldCheck } from 'lucide-react';

interface OpsDockItem {
  href: string;
  label: string;
  desc: string;
  group: string;
}

const OPS_ITEMS: readonly OpsDockItem[] = [
  { href: '/ops', label: '정답노트 운영 콘솔', desc: '중단 규칙 · 관찰 측정 · 3대 공표 승인', group: '코어 관제' },
  { href: '/ops/maps', label: 'MAPS 운영 콘솔', desc: '카나리아 드리프트 · 블라인드 α · 카피 린트', group: '코어 관제' },
  { href: '/ops/service-probes', label: 'BSW 민간 프로브 관제', desc: '접수 · 미완료 · 증표 전달 · 주제 탐색', group: '코어 관제' },
  { href: '/measure', label: '통제 측정 실행기', desc: 'Measurement-Spec 5절 · 다중 모델 SSE', group: '측정·판정' },
  { href: '/reviewer/adjudication', label: '판정 심판소', desc: 'C1~C4 부정합 · 확인단 2인 경합 심판', group: '측정·판정' },
  { href: '/admin/reports', label: '시민 제보 검수 큐', desc: 'PII 마스킹 · 중복 병합 (FR-70)', group: '검수·정정' },
  { href: '/admin/promotions', label: '제보 승격 큐', desc: '표준 검증 프로브 승격 심사 (FR-72)', group: '검수·정정' },
  { href: '/review', label: '자유질문 검수 큐', desc: '사전 검토 · 반려 · 이력 (FR-25)', group: '검수·정정' },
  { href: '/correction-mgmt', label: '정정 요청 처리', desc: '기관 소명 검토 · 원장 반영', group: '검수·정정' },
  { href: '/scans', label: 'L1 스캔 모니터링', desc: '보존 robots.txt 이력 및 승격 확인', group: '검수·정정' },
];

export function OpsCommandDock() {
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-2xl bg-slate-950 text-white border border-white/10 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-4 hover:bg-white/[0.03] transition-colors text-left"
        aria-expanded={open}
      >
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-gold-500/20 text-gold-300 flex items-center justify-center shrink-0">
            <Lock className="w-4 h-4" />
          </div>
          <div>
            <div className="text-xs sm:text-sm font-black flex items-center gap-2 flex-wrap">
              <span>운영 · 판정 통합 관제 도크 (10대 콘솔)</span>
              <span className="px-2 py-0.5 rounded bg-white/10 text-[10px] font-mono text-gold-300">
                OPS_ROLES 전용
              </span>
            </div>
            <p className="text-[11px] text-slate-400">
              미인증 접근 시 통합 로그인(/login)으로 자동 안내됩니다.
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1 text-xs font-bold text-slate-300 shrink-0">
          {open ? '접기' : '콘솔 목록 펼치기'}
          {open ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
        </span>
      </button>

      {open && (
        <div className="px-5 sm:px-6 pb-6 pt-2 border-t border-white/10 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
            {OPS_ITEMS.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="group p-3 rounded-xl bg-slate-900 border border-white/10 hover:border-gold-400/60 transition-all flex flex-col justify-between gap-2"
              >
                <div className="space-y-1">
                  <span className="text-[10px] font-semibold text-slate-400 block">{item.group}</span>
                  <div className="text-xs font-bold text-white group-hover:text-gold-300">
                    {item.label}
                  </div>
                  <p className="text-[11px] text-slate-400 leading-snug">{item.desc}</p>
                </div>
                <span className="inline-flex items-center gap-1 text-[10px] font-mono text-gold-300/90">
                  {item.href}
                  <ArrowRight className="w-3 h-3" />
                </span>
              </Link>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              모든 운영 경로는 <code>route-policy.ts</code> 및 Supabase <code>app_metadata.app_roles</code>로 보호됩니다.
            </span>
            <Link href="/login" className="text-gold-300 font-bold hover:underline">
              역할별 통합 로그인 (/login) →
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
