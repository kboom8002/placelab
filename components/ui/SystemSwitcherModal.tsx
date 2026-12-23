'use client';

// components/ui/SystemSwitcherModal.tsx
// FR-144: 전 플랫폼 5개 레인 · 14개 서브시스템 아키텍처 스위처 모달 (Cmd/Ctrl+K 지원)
// INV-17: 공익 트랙과 민간·상업 트랙 사이 A원칙 방화벽 구분을 시각적으로 강제한다.

import React, { useEffect } from 'react';
import Link from 'next/link';
import {
  X,
  Compass,
  Users,
  Landmark,
  ShieldCheck,
  ShieldAlert,
  Lock,
  ArrowRight,
  Layers,
} from 'lucide-react';

interface SwitcherLink {
  href: string;
  label: string;
  desc: string;
  badge: string;
}

interface SwitcherLane {
  id: string;
  title: string;
  subtitle: string;
  firewall?: boolean;
  tone: 'public' | 'citizen' | 'portal' | 'commercial' | 'ops';
  links: readonly SwitcherLink[];
}

const PLATFORM_LANES: readonly SwitcherLane[] = [
  {
    id: 'lane-public',
    title: '1. 공익 측정 · 공개 표면',
    subtitle: '모두의 정답노트 v2.0 (광역 16 · 기초 227 · 특별구역 A형 6 분리)',
    tone: 'public',
    links: [
      { href: '/', label: '메타 홈', desc: '전 트랙 허브 및 역할 런처', badge: '공개' },
      { href: '/regions', label: '내 지역 찾기', desc: '모집단 분리 지역 현황', badge: '공개' },
      { href: '/maps', label: '공식 근거 구간 지도', desc: '3구간 가나다순 무서열', badge: '공개' },
      { href: '/weekly', label: '주간 질문 & 기상도', desc: '4주 12회 창 상태(안정·신규)', badge: '공개' },
      { href: '/culture', label: '지역 문화 트랙', desc: '180문항 탐색적 측정', badge: '공개' },
      { href: '/reports', label: '공개 보고서 · 안내서', desc: '기계 가독성 지침 아카이브', badge: '공개' },
      { href: '/units', label: '단위 마스터 사전', desc: '행정코드순 단위 목록', badge: '공개' },
    ],
  },
  {
    id: 'lane-citizen',
    title: '2. 시민 참여 · 사람 검증 · 연구',
    subtitle: 'INV-4 참여 분모 격리 · 공식 지표와 비합산',
    tone: 'citizen',
    links: [
      { href: '/join', label: '함께하기 허브', desc: '신고 · 질문 제안 · 확인단 안내', badge: '공개' },
      { href: '/report', label: 'AI 오답 신고판', desc: '범위 제외 3종 자동 차단', badge: '공개' },
      { href: '/dashboard/reports', label: '시민 제보 클러스터', desc: 'Floor Hunter 조기 경보판', badge: '공개' },
      { href: '/crew', label: '시민 확인단 작업대', desc: '2% 표본 2인 독립 검수', badge: '공개' },
      { href: '/theme-lab', label: '정책테마랩', desc: '질문함 · 지도 · 테마 · 스튜디오', badge: '공개' },
      { href: '/selfcheck', label: '표준 셀프체크', desc: '지명 12 + 무지명 8 복사·제출', badge: '공개' },
      { href: '/equity', label: '형평성 측정 (K16)', desc: '대상군 · 다국어 격차 연구', badge: '공개' },
      { href: '/labs/tech-access', label: '기술 접근성 아카이브', desc: '구 L1 robots.txt 보존본', badge: '공개' },
    ],
  },
  {
    id: 'lane-portal',
    title: '3. 지자체 무료 포털 · 투명성 공시',
    subtitle: '사전 등록 · 증거 대장(INV-12) · 설명 게재권',
    tone: 'portal',
    links: [
      { href: '/portal', label: '지자체 무료 공익 포털', desc: '정비(F~N)·알리기(M~W)·선언표', badge: 'GOV 무료' },
      { href: '/corrections', label: '판정 정정 · 반론 신청', desc: '공식 근거 기반 정정 요청', badge: '공개' },
      { href: '/prereg', label: '1차 측정 사전 등록', desc: '가설 · 반증 조건 · 중단 규칙', badge: '공개' },
      { href: '/method', label: '측정 방법론 v1.0', desc: '출처 4단 · 공급 공백 · 안정성', badge: '공개' },
      { href: '/evidence', label: '증거 대장 (SSOT)', desc: 'docs/EVIDENCE.md 실시간 연동', badge: '공개' },
      { href: '/disclosure', label: '이해관계 공시 (A원칙)', desc: '방화벽 & 원본 검증 패킷 신청', badge: '공개' },
      { href: '/press', label: '보도 키트', desc: '언론용 팩트시트 · CSV/JSON', badge: '공개' },
      { href: '/cite', label: '인용 가이드', desc: '올바른 인용 템플릿', badge: '공개' },
      { href: '/bot', label: '수집기 안내', desc: 'JeongdapNoteBot 사양', badge: '공개' },
    ],
  },
  {
    id: 'lane-commercial',
    title: '4. 민간 · 상권 · 업종별 스튜디오 & 연동 API (A원칙 방화벽 분리)',
    subtitle: '공공 측정 DB(units·probe_*)와 완전 분리 · 지자체 유·무상 제공 원천 차단',
    firewall: true,
    tone: 'commercial',
    links: [
      { href: '/studio', label: 'MAPS 스튜디오', desc: 'AnswerRay 렌즈 1 무료 점검', badge: '공개' },
      { href: '/workspace', label: 'MAPS 고객사 워크스페이스', desc: '이원 시간 정본 · 처방 · Proof', badge: 'CLIENT' },
      { href: '/local-radar', label: '로컬레이다 공개 체험', desc: '3대 상권 · 10분 JSON-LD', badge: '공개' },
      { href: '/kbrandlab/local', label: '로컬레이다 대시보드', desc: '4국어 코호트 · 헛걸음 위험', badge: 'CLIENT/LAB' },
      { href: '/kbrandlab', label: 'K-Brand Lab v3.0', desc: '구매 여정 · M-01~16 측정', badge: 'LAB' },
      { href: '/kbrandlab/v2', label: 'KPlaceLab 2.0 워크벤치', desc: '4대 업종 8탭 통합 실측', badge: 'LAB/CLIENT' },
      { href: '/specs/gap-service', label: 'Gap-Service v1 & 정동 Tier', desc: '/api/v1/* 8종 · affect-tier 규격', badge: '공개 규격' },
    ],
  },
  {
    id: 'lane-ops',
    title: '5. 운영 · 판정 · 검수 통합 관제',
    subtitle: 'OPS_ROLES 인증 필수 · 미로그인 시 /login 이동',
    tone: 'ops',
    links: [
      { href: '/ops', label: '정답노트 운영 콘솔', desc: '중단 규칙 · 3대 공표 게이트', badge: 'OPS' },
      { href: '/ops/maps', label: 'MAPS 운영 콘솔', desc: '카나리아 · 블라인드 α · 린트', badge: 'OPS' },
      { href: '/ops/service-probes', label: 'BSW 민간 프로브 관제', desc: '접수 · 미완료 · 주제 탐색', badge: 'OPS' },
      { href: '/measure', label: '통제 측정 실행기', desc: 'Measurement-Spec · SSE 실행', badge: 'OPS' },
      { href: '/reviewer/adjudication', label: '판정 심판소', desc: 'C1~C4 부정합 · 확인단 판정', badge: 'OPS' },
      { href: '/admin/reports', label: '시민 제보 검수 큐', desc: 'PII 마스킹 · 중복 병합', badge: 'OPS' },
      { href: '/admin/promotions', label: '제보 승격 큐', desc: '표준 프로브 승격 심사', badge: 'OPS' },
      { href: '/review', label: '자유질문 검수 큐', desc: '질문 사전 검토 · 반려', badge: 'OPS' },
      { href: '/correction-mgmt', label: '정정 요청 처리', desc: '기관 소명 · 원장 반영', badge: 'OPS' },
      { href: '/scans', label: 'L1 스캔 이력', desc: '보존 robots.txt 모니터링', badge: 'OPS' },
    ],
  },
] as const;

interface SystemSwitcherModalProps {
  open: boolean;
  onClose: () => void;
}

export function SystemSwitcherModal({ open, onClose }: SystemSwitcherModalProps) {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center bg-slate-950/80 backdrop-blur-sm p-4 sm:p-8 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="전체 시스템 지도 및 트랙 전환"
      onClick={onClose}
    >
      <div
        className="w-full max-w-5xl rounded-2xl bg-slate-900 border border-white/15 text-white shadow-2xl overflow-hidden my-auto"
        onClick={(e) => e.stopPropagation()}
      >
        {/* 헤더 */}
        <div className="px-6 py-4 bg-navy-950 border-b border-white/10 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gold-500/20 text-gold-300 flex items-center justify-center">
              <Layers className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm sm:text-base font-black tracking-tight">
                전체 시스템 지도 & 트랙 전환 (모두의 정답노트 메타 아키텍처)
              </h2>
              <p className="text-[11px] text-slate-400">
                5개 레인 · 38개 주요 진입점 · 단축키 ⌘K / Ctrl+K · Esc로 닫기
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/login"
              onClick={onClose}
              className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 text-xs font-semibold text-white"
            >
              <Lock className="w-3.5 h-3.5 text-gold-300" />
              역할 로그인
            </Link>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-white/10"
              aria-label="시스템 지도 닫기"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 레인 목록 */}
        <div className="p-5 sm:p-6 space-y-5 max-h-[75vh] overflow-y-auto">
          {PLATFORM_LANES.map((lane) => (
            <section
              key={lane.id}
              className={`rounded-xl p-4 space-y-3 border ${
                lane.firewall
                  ? 'bg-indigo-950/50 border-indigo-400/40'
                  : lane.tone === 'ops'
                    ? 'bg-slate-950/70 border-white/10'
                    : 'bg-white/[0.03] border-white/10'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-xs sm:text-sm font-black flex items-center gap-1.5">
                    {lane.tone === 'public' && <Compass className="w-4 h-4 text-gold-400" />}
                    {lane.tone === 'citizen' && <Users className="w-4 h-4 text-emerald-400" />}
                    {lane.tone === 'portal' && <Landmark className="w-4 h-4 text-sky-400" />}
                    {lane.tone === 'commercial' && <ShieldAlert className="w-4 h-4 text-indigo-300" />}
                    {lane.tone === 'ops' && <ShieldCheck className="w-4 h-4 text-amber-400" />}
                    <span>{lane.title}</span>
                  </h3>
                  <p className="text-[11px] text-slate-400 mt-0.5">{lane.subtitle}</p>
                </div>
                {lane.firewall && (
                  <span className="px-2.5 py-0.5 rounded-full bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-bold">
                    A원칙 방화벽 구역 · INV-17
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {lane.links.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={onClose}
                    className="group p-2.5 rounded-lg bg-slate-900/80 border border-white/5 hover:border-gold-400/50 hover:bg-slate-800/80 transition-all flex items-start justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-xs font-bold text-slate-100 group-hover:text-gold-300 truncate">
                          {item.label}
                        </span>
                        <span className="px-1.5 py-0.5 rounded text-[9px] font-mono font-semibold bg-white/10 text-slate-300">
                          {item.badge}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-400 mt-0.5 truncate">{item.desc}</div>
                    </div>
                    <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-gold-300 shrink-0 mt-0.5" />
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
