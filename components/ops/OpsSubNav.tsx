'use client';

// components/ops/OpsSubNav.tsx
// FR-145: 10대 운영·판정·검수 콘솔 간 통합 상단 서브 내비게이션 (OPS_ROLES 전용)

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ShieldCheck } from 'lucide-react';

interface OpsLinkItem {
  href: string;
  label: string;
  group: 'core' | 'measure' | 'review';
}

export const OPS_CONSOLE_LINKS: readonly OpsLinkItem[] = [
  { href: '/ops', label: '정답노트 운영', group: 'core' },
  { href: '/ops/maps', label: 'MAPS·AnswerRay', group: 'core' },
  { href: '/ops/service-probes', label: 'BSW 민간 프로브', group: 'core' },
  { href: '/measure', label: '통제 측정 실행', group: 'measure' },
  { href: '/reviewer/adjudication', label: '판정 심판소', group: 'measure' },
  { href: '/admin/reports', label: '시민 제보 검수', group: 'review' },
  { href: '/admin/promotions', label: '제보 승격 큐', group: 'review' },
  { href: '/review', label: '자유질문 검수', group: 'review' },
  { href: '/correction-mgmt', label: '정정 요청 처리', group: 'review' },
  { href: '/scans', label: 'L1 스캔 이력', group: 'review' },
] as const;

export function OpsSubNav() {
  const pathname = usePathname();

  const isExactOrActive = (href: string) => {
    if (href === '/ops') return pathname === '/ops';
    return pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <nav
      aria-label="운영·판정 콘솔 통합 내비게이션"
      className="bg-slate-950 text-slate-300 border-b border-white/10"
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2 flex items-center gap-2 overflow-x-auto">
        <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-gold-400 shrink-0 pr-2 border-r border-white/10">
          <ShieldCheck className="w-3.5 h-3.5" />
          OPS 관제
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {OPS_CONSOLE_LINKS.map((item) => {
            const active = isExactOrActive(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold whitespace-nowrap transition-colors ${
                  active
                    ? 'bg-gold-500 text-navy-950'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
