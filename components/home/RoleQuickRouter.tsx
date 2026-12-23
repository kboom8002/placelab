'use client';

// components/home/RoleQuickRouter.tsx
// FR-144: 5대 방문자 역할별 1-Click 진입 런처 (A원칙 방화벽·INV-4 분모 분리 안내 내장)

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Users,
  UserCheck,
  Building2,
  Briefcase,
  Terminal,
  ArrowRight,
  ShieldCheck,
} from 'lucide-react';

type PersonaId = 'citizen' | 'verifier' | 'gov' | 'private' | 'partner';

interface QuickLinkCard {
  href: string;
  label: string;
  desc: string;
  tag: string;
}

interface PersonaConfig {
  id: PersonaId;
  tabLabel: string;
  badgeText: string;
  badgeTone: string;
  cards: readonly QuickLinkCard[];
}

const PERSONAS: readonly PersonaConfig[] = [
  {
    id: 'citizen',
    tabLabel: '주민 · 시민',
    badgeText: '로그인 없이 무료 조회 · 광역 16 · 기초 227 · 특별구역 분리 표기',
    badgeTone: 'text-emerald-300',
    cards: [
      { href: '/regions', label: '내 지역 찾기', desc: '모집단 분리 현황과 2027-03 공표 일정', tag: '공개' },
      { href: '/weekly', label: '주간 질문 & 기상도', desc: '4주 12회 창 상태(안정·신규만 표시)', tag: '공개' },
      { href: '/report', label: 'AI 오답 신고판', desc: '생활행정·복지 오답 제보(범위 제외 3종 차단)', tag: '참여' },
      { href: '/dashboard/reports', label: '시민 제보 클러스터', desc: '참여한 N곳 기준 조기 경보 현황', tag: 'INV-4' },
    ],
  },
  {
    id: 'verifier',
    tabLabel: '확인단 · 제안자',
    badgeText: '자발적 참여 데이터는 공식 지표와 합산하지 않습니다 (INV-4)',
    badgeTone: 'text-gold-300',
    cards: [
      { href: '/crew', label: '시민 확인단 작업대', desc: '2% 표본 · 연습 5문항 · 2인 독립 검수', tag: 'H5' },
      { href: '/join', label: '함께하기 허브', desc: '신고 · 질문 제안 · 확인단 기준 안내', tag: '허브' },
      { href: '/theme-lab', label: '정책테마랩', desc: '질문함 → 지도 → 테마 → 문항 스튜디오', tag: '4단계' },
      { href: '/selfcheck', label: '표준 셀프체크', desc: '지명 12 + 무지명 8 복사·제출', tag: '도구' },
    ],
  },
  {
    id: 'gov',
    tabLabel: '지자체 담당자',
    badgeText: 'A원칙(INV-17): 측정 대상 지자체에 유료 컨설팅·진단 상품을 판매하지 않습니다',
    badgeTone: 'text-sky-300',
    cards: [
      { href: '/portal', label: '지자체 무료 공익 포털', desc: '정비(F~N)·알리기(M~W)·선언표 · +2/+6주 재측정', tag: 'GOV 무료' },
      { href: '/reports', label: '공식 문서 구조화 안내서', desc: '기계 가독성 정비 지침 및 보고서', tag: '무료 지침' },
      { href: '/corrections', label: '판정 정정 · 반론 신청', desc: '설명 게재권 및 공식 근거 기반 정정', tag: 'FR-22·23' },
      { href: '/regions', label: '우리 기관 페이지', desc: '모집단 분리 상태 및 출처 4단 안내', tag: '공개' },
    ],
  },
  {
    id: 'private',
    tabLabel: '민간 · 소상공인',
    badgeText: 'A원칙 상업 방화벽 분리 구역 · 지자체(.go.kr) 접수 원천 차단',
    badgeTone: 'text-indigo-300',
    cards: [
      { href: '/studio', label: 'MAPS 스튜디오', desc: 'AnswerRay 렌즈 1 무료 도메인 신호 점검', tag: '공개 점검' },
      { href: '/workspace', label: '고객사 워크스페이스', desc: '이원 시간 정본 대장 · P2/P4 실행물 · Proof', tag: 'CLIENT' },
      { href: '/local-radar', label: '로컬레이다 공개 체험', desc: '3대 상권 코호트 · 10분 JSON-LD 생성기', tag: '무료 체험' },
      { href: '/kbrandlab/v2', label: 'KPlaceLab 2.0 워크벤치', desc: 'K-STAR · K-BEAUTY · 사계 · 의료 비공개(M01)', tag: '수직 8탭' },
    ],
  },
  {
    id: 'partner',
    tabLabel: '기자 · 학계 · 연동 · 운영',
    badgeText: '사전 등록 원장·증거 대장 전면 공개 및 OPS_ROLES 통합 관제 진입',
    badgeTone: 'text-amber-300',
    cards: [
      { href: '/prereg', label: '사전 등록 & 반증 조건', desc: '가설 · 중단 규칙 · 동결 해시 매니페스트', tag: 'INV-11' },
      { href: '/evidence', label: '증거 대장 (SSOT)', desc: 'docs/EVIDENCE.md 실시간 상태 대조', tag: 'INV-12' },
      { href: '/press', label: '보도 키트 & 인용 가이드', desc: '팩트시트 · CSV/JSON 다운로드', tag: '언론' },
      { href: '/specs/gap-service', label: 'Gap-Service API v1 규격', desc: '/api/v1/* 8종 · DAV-1 · 정동 프로브 Tier', tag: '개발 규격' },
    ],
  },
];

export function RoleQuickRouter() {
  const [activeId, setActiveId] = useState<PersonaId>('citizen');
  const active = PERSONAS.find((p) => p.id === activeId) ?? PERSONAS[0];

  const renderIcon = (id: PersonaId) => {
    switch (id) {
      case 'citizen':
        return <Users className="w-3.5 h-3.5" />;
      case 'verifier':
        return <UserCheck className="w-3.5 h-3.5" />;
      case 'gov':
        return <Building2 className="w-3.5 h-3.5" />;
      case 'private':
        return <Briefcase className="w-3.5 h-3.5" />;
      case 'partner':
        return <Terminal className="w-3.5 h-3.5" />;
    }
  };

  return (
    <div className="rounded-2xl bg-white/[0.04] border border-white/10 backdrop-blur-md p-4 sm:p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div
          className="flex flex-wrap gap-1.5"
          role="tablist"
          aria-label="방문자 목적별 빠른 이동"
        >
          {PERSONAS.map((p) => {
            const selected = p.id === activeId;
            return (
              <button
                key={p.id}
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => setActiveId(p.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                  selected
                    ? 'bg-gold-400 text-navy-950 shadow-sm'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                {renderIcon(p.id)}
                {p.tabLabel}
              </button>
            );
          })}
        </div>
        <div className={`inline-flex items-center gap-1.5 text-[11px] font-semibold ${active.badgeTone}`}>
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>{active.badgeText}</span>
        </div>
      </div>

      <div
        role="tabpanel"
        className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3"
      >
        {active.cards.map((card) => (
          <Link
            key={card.href}
            href={card.href}
            className="group p-3.5 rounded-xl bg-navy-900/70 border border-white/10 hover:border-gold-400/60 hover:bg-navy-900 transition-all flex flex-col justify-between gap-2"
          >
            <div className="space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-black text-white group-hover:text-gold-300 transition-colors">
                  {card.label}
                </span>
                <span className="px-1.5 py-0.5 rounded bg-white/10 text-[10px] font-mono text-slate-300 shrink-0">
                  {card.tag}
                </span>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">{card.desc}</p>
            </div>
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-gold-300">
              이동하기
              <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
            </span>
          </Link>
        ))}
      </div>
    </div>
  );
}
