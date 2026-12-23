// app/(public)/specs/gap-service/page.tsx
// FR-123 ~ FR-129 · FR-144 · FR-145: Gap-Service / BSW Preflight v1 API 및 정동 프로브 Tier 공개 규격 명세
// INV-12: 모든 연구 가설(C-15, C-16, C-17)의 검증 상태는 docs/EVIDENCE.md 정본 파서에서 직접 읽는다.

import React from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import {
  Server,
  ShieldCheck,
  Lock,
  Sparkles,
  FileCheck2,
  ArrowRight,
  Database,
  Code2,
  AlertCircle,
} from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { SourceNote } from '@/components/ui/SourceNote';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';
import { CURRENT_METHOD_VERSION } from '@/lib/constants/measurement';
import {
  loadEvidenceLedger,
  type EvidenceClaimStatus,
} from '@/lib/governance/evidence-ledger';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: '외부 격차·사전등록 서비스 API v1 & 정동 프로브 Tier 규격 — kplacelab',
  description:
    'Gap-Service / BSW Preflight v1 (/api/v1/*) 8종 엔드포인트 계약, DAV-1 호환성, 5묶음 슬롯 판독 증표 및 규칙 기반 정동 프로브 Tier(affect-tier) 공개 명세',
};

const GAP_SERVICE_ENDPOINTS = [
  {
    method: 'POST · GET',
    path: '/api/v1/probes',
    contract: 'ProbeRequest (Zod 100% 동치) · DAV-1',
    desc: '동일 의뢰 지문 기준 단일 probeId 원자적 멱등 접수 및 상태 조회. 호출자 비밀키(Authorization)와 비식별 참조(x-caller-ref) 분리.',
    fr: 'FR-124 · FR-125',
  },
  {
    method: 'GET',
    path: '/api/v1/probes/[id]',
    contract: 'ProbeResult v1',
    desc: '계획 슬롯·완료/미완료 사유·분모 포함 결과 조회. 단일 점수·서열 키는 응답에서 원천 거부.',
    fr: 'FR-124 · FR-126',
  },
  {
    method: 'GET',
    path: '/api/v1/probes/[id]/attestations',
    contract: '5-Bundle Private Slot Attestation',
    desc: '승인된 민간 호출자 전용 슬롯별 5묶음 판독 증표(execution, adoption, search_and_sources, content, source_control).',
    fr: 'FR-126',
  },
  {
    method: 'POST · GET',
    path: '/api/v1/prereg',
    contract: 'PreregSubmission · SHA-256 (64자)',
    desc: '공유 사전 등록 원장 등록 및 동결 해시 정합성 검증. 결과 확인 후 반증 조건 변경 차단.',
    fr: 'FR-124 · FR-128',
  },
  {
    method: 'POST · GET',
    path: '/api/v1/prereg/[id]/resolutions',
    contract: 'ResolutionRecord (집계 전용)',
    desc: '계약별 해소 영속 기록 및 식별자 비저장 검증.',
    fr: 'FR-128',
  },
  {
    method: 'POST · GET',
    path: '/api/v1/prepost',
    contract: 'Pre-Post Baseline Gate',
    desc: '게재 이전 실측 기준선 존재 검증 및 9회 반복·기대불일치 0·처리군 사전 분모 통계 승격 관문.',
    fr: 'FR-124 · FR-128',
  },
  {
    method: 'POST · GET',
    path: '/api/v1/corrections',
    contract: 'CorrectionRequest',
    desc: '민간 브랜드·엔티티 정정 요청 접수 및 이력 보존 (공공 정정 큐 /api/corrections 와 분리).',
    fr: 'FR-124',
  },
  {
    method: 'POST · GET',
    path: '/api/v1/explorations',
    contract: 'topic_exploration (비브랜드 주제 탐색)',
    desc: '공공 단위와 완전 분리된 민간 비브랜드 주제 탐색 계약 및 BCP-47 언어 태그 규격.',
    fr: 'FR-129',
  },
] as const;

function claimBadgeClass(status: EvidenceClaimStatus): string {
  switch (status) {
    case '검증됨':
      return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    case '파일럿':
      return 'bg-blue-50 text-blue-800 border-blue-200';
    case '반증됨':
      return 'bg-rose-50 text-rose-800 border-rose-200';
    case '철회됨':
      return 'bg-slate-100 text-slate-600 border-slate-200';
    default:
      return 'bg-amber-50 text-amber-800 border-amber-200';
  }
}

export default function GapServiceSpecPage() {
  let targetClaims: ReturnType<typeof loadEvidenceLedger>['claims'] = [];
  try {
    const ledger = loadEvidenceLedger();
    targetClaims = ledger.claims.filter((c) =>
      ['C-15', 'C-16', 'C-17'].includes(c.id)
    );
  } catch {
    targetClaims = [];
  }

  return (
    <div className="space-y-12 pb-16">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'TechArticle',
          headline: 'Gap-Service / BSW Preflight v1 API 및 정동 프로브 Tier 공개 규격',
          url: `${PUBLIC_SITE_URL}/specs/gap-service`,
          description:
            '외부 연계 시스템용 8종 /api/v1/* 계약 명세, DAV-1 호환성, 5묶음 슬롯 판독 증표, 규칙 기반 정동 프로브 Tier(affect-tier) 구조 문서',
          about: ['API Specification', 'Measurement Protocol', 'Affect Probe Tier'],
        }}
      />

      {/* 상단 히어로 */}
      <section className="bg-slate-950 text-white border-b border-indigo-500/20 pt-16 pb-20">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-indigo-500/20 border border-indigo-400/30 text-indigo-200 text-xs font-bold">
              <Server className="w-3.5 h-3.5" />
              HEADLESS API & DOMAIN SPEC · FR-123 ~ FR-129
            </span>
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-slate-200 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              A원칙 방화벽 분리 · 공공 단위(units) 유입 차단
            </span>
          </div>

          <h1 className="text-3xl sm:text-5xl font-black tracking-tight leading-tight">
            외부 격차·사전등록 서비스 API v1 & 정동 프로브 Tier 규격
          </h1>
          <p className="text-sm sm:text-base text-slate-300 max-w-3xl leading-relaxed">
            외부 연계 시스템(BSW · aem-pdl · DAV-1)이 호출하는 원자적 멱등 프로브 원장(<code>/api/v1/*</code>)과
            K-Brand Lab · 로컬레이다 전용 규칙 기반 정동 프로브 Tier(<code>affect-tier</code>)의 공개 아키텍처 명세입니다.
          </p>

          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/ops/service-probes"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-indigo-500 hover:bg-indigo-400 text-white text-xs sm:text-sm font-bold transition-colors"
            >
              <Lock className="w-4 h-4" />
              비공개 프로브 관제 콘솔 (OPS_ROLES)
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
            <Link
              href="/kbrandlab/v2"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              KPlaceLab 2.0 워크벤치 (/kbrandlab/v2)
            </Link>
            <Link
              href="/evidence"
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-200 text-xs sm:text-sm font-semibold transition-colors"
            >
              증거 대장 정본 보기 (/evidence)
            </Link>
          </div>
        </div>
      </section>

      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-12">
        {/* 방화벽 및 핵심 설계 원칙 */}
        <div className="p-5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-950 text-xs sm:text-sm flex items-start gap-3">
          <AlertCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="space-y-1">
            <div className="font-bold">외부 연동 핵심 보안·무결성 원칙 (ADR-0031~0033 · ADR-0039~0041)</div>
            <p className="text-amber-900 leading-relaxed text-xs">
              운영 환경은 Bearer 토큰 fail-closed 인증을 강제합니다. 요청자 식별자는 30일 만료 요청 로그(<code>svc_requests</code>)에만 기록하고
              도메인 원장에는 저장하지 않습니다. 자연 질문 수집 시 시스템 안내문·목표 URL·루브릭·위치 신호를 제거하며(<code>INV-13</code>),
              단일 합산 점수·서열 키는 계약 계층에서 거부합니다(<code>INV-3</code> · <code>INV-9</code>).
            </p>
          </div>
        </div>

        {/* Section 1: /api/v1/* 8종 엔드포인트 명세 */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <span className="text-xs font-bold text-indigo-700 uppercase tracking-wider">
                Section 1 · Gap-Service & BSW Preflight v1
              </span>
              <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2 mt-1">
                <Code2 className="w-5 h-5 text-indigo-600" />
                외부 연동 엔드포인트 8종 (`/api/v1/*`)
              </h2>
            </div>
            <span className="text-xs font-mono text-slate-500">
              Auth: Authorization Bearer (Fail-Closed)
            </span>
          </div>

          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
            <table className="w-full text-left text-xs border-collapse min-w-[760px]">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-slate-700">
                  <th className="px-4 py-3 font-bold">메서드</th>
                  <th className="px-4 py-3 font-bold">경로</th>
                  <th className="px-4 py-3 font-bold">계약 스키마</th>
                  <th className="px-4 py-3 font-bold">동작 및 불변식</th>
                  <th className="px-4 py-3 font-bold">FR</th>
                </tr>
              </thead>
              <tbody>
                {GAP_SERVICE_ENDPOINTS.map((ep) => (
                  <tr key={ep.path} className="border-b border-slate-100 last:border-b-0 align-top">
                    <td className="px-4 py-3 font-mono font-bold text-indigo-700 whitespace-nowrap">
                      {ep.method}
                    </td>
                    <td className="px-4 py-3 font-mono font-semibold text-slate-900 whitespace-nowrap">
                      {ep.path}
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">{ep.contract}</td>
                    <td className="px-4 py-3 text-slate-600 leading-relaxed">{ep.desc}</td>
                    <td className="px-4 py-3 font-mono text-slate-500 whitespace-nowrap">{ep.fr}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1.5">
              <div className="font-black text-slate-900">5묶음 슬롯 판독 증표</div>
              <p className="text-slate-600 leading-relaxed">
                승인된 민간 호출자에 한해 <code>execution</code> · <code>adoption</code> · <code>search_and_sources</code> ·{' '}
                <code>content</code> · <code>source_control</code> 5묶음 증표를 반환하며 참조 패널(<code>probeSet.ref</code>)을 실행 전 완전 해석합니다.
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1.5">
              <div className="font-black text-slate-900">물리 호출 예산 & 6분류 공급 공백</div>
              <p className="text-slate-600 leading-relaxed">
                전송 시점 물리 호출 예산 예약, 비정상/기권 응답 4분류, 회차별 독립 추출, 수치·단위·부정·시점 경계 대조 및 6분류 공급 공백 판정을 수행합니다.
              </p>
            </div>
            <div className="p-5 rounded-2xl bg-white border border-slate-200 space-y-1.5">
              <div className="font-black text-slate-900">DAV-1 호환 & 통계 승격 관문</div>
              <p className="text-slate-600 leading-relaxed">
                외부 스타 전용 <code>DAV-1</code> 호환을 유지하면서, 내부 <code>KPL2-1</code> 패킷과 9회 반복·기대불일치 0·기준선 시점 검증 관문을 집행합니다.
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: 정동 프로브 Tier (affect-tier) */}
        <section className="space-y-4">
          <div className="border-b border-slate-200 pb-3">
            <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">
              Section 2 · Affect Probe Tier (FR-123 · ADR-0028~0030)
            </span>
            <h2 className="text-2xl font-black text-slate-900 flex items-center gap-2 mt-1">
              <Sparkles className="w-5 h-5 text-emerald-600" />
              정동 프로브 Tier (`affect-tier`) & 공유 사전 등록
            </h2>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
            <div className="p-6 rounded-2xl bg-white border border-slate-200 space-y-3">
              <div className="font-black text-slate-900 text-base flex items-center gap-2">
                <Database className="w-4 h-4 text-emerald-600" />
                규칙 기반 4값 판정 (`judged_by = &apos;rule&apos;`)
              </div>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed">
                K-Brand Lab(<code>kb_*</code>)과 로컬레이다(<code>kbl_local_*</code>) 층에만 적용되며, 공공기관 층(<code>units</code> · <code>probe_*</code>) 유입은
                스키마 수준에서 원천 거부됩니다. 언어 모형은 어구 추출까지만 담당하고, 공개 어휘표(<code>v0.1</code>)와 L2 이상 <code>vibespec</code> 정본 간
                일치 여부를 규칙 판정기로만 분류합니다.
              </p>
              <div className="grid grid-cols-2 gap-2 pt-1 text-xs">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="font-mono font-bold text-emerald-900">match</span>
                  <div className="text-[11px] text-emerald-800 mt-0.5">정본 축·부호 일치</div>
                </div>
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <span className="font-mono font-bold text-rose-900">mismatch</span>
                  <div className="text-[11px] text-rose-800 mt-0.5">반대 정동 방향 서술</div>
                </div>
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="font-mono font-bold text-amber-900">unspecified</span>
                  <div className="text-[11px] text-amber-800 mt-0.5">어휘·정동 축 미언급</div>
                </div>
                <div className="p-3 rounded-xl bg-slate-100 border border-slate-200">
                  <span className="font-mono font-bold text-slate-800">unmeasurable</span>
                  <div className="text-[11px] text-slate-600 mt-0.5">측정 불가·표본 미충족</div>
                </div>
              </div>
            </div>

            <div className="p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div className="font-black text-slate-900 text-base">
                적용 범위 · 금지 키 · `aem-rating-core@0.1`
              </div>
              <ul className="space-y-2 text-xs text-slate-700 leading-relaxed">
                <li>• <strong>허용 대상 타입</strong>: <code>brand</code> · <code>product</code> · <code>poi</code> · <code>alley</code> · <code>content</code> (<code>public_unit</code> 제외)</li>
                <li>• <strong>12개 축 구조</strong>: <code>v1~v3</code> · <code>s1~s3</code> · <code>d1~d3</code> · <code>c1~c3</code> (4개 축군 × 3요소)</li>
                <li>• <strong>10개 지원 언어</strong>: <code>ko</code> · <code>en</code> · <code>ja</code> · <code>zh-TW</code> · <code>zh-CN</code> · <code>es</code> · <code>pt</code> · <code>id</code> · <code>ar</code> · <code>mn</code></li>
                <li>• <strong>금지 메트릭 키</strong>: <code>total_score</code> · <code>score</code> · <code>weights</code> · <code>rank</code> · <code>ranking</code> · <code>composite</code> 자동 거부</li>
                <li>• <strong>응답자 최소 기준</strong>: 묶음당 응답자 20명 미만 비공개 및 타 권역 분모 합산 금지</li>
              </ul>
            </div>
          </div>
        </section>

        {/* Section 3: docs/EVIDENCE.md 정본 연동 가설 상태 (C-15, C-16, C-17) */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-slate-200 pb-3">
            <div>
              <span className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                Section 3 · SSOT Verification Status (docs/EVIDENCE.md · INV-12)
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-slate-900 flex items-center gap-2 mt-1">
                <FileCheck2 className="w-5 h-5 text-navy-900" />
                관련 사전 등록 가설 검증 상태 (`C-15` · `C-16` · `C-17`)
              </h2>
            </div>
            <Link href="/evidence" className="text-xs font-bold text-indigo-700 hover:underline">
              전체 증거 대장 보기 →
            </Link>
          </div>

          {targetClaims.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {targetClaims.map((claim) => (
                <article
                  key={claim.id}
                  className="p-5 rounded-2xl bg-white border border-slate-200 space-y-2.5 shadow-sm"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-black text-slate-900">{claim.id}</span>
                    <span
                      className={`px-2 py-0.5 rounded-full border text-[11px] font-bold ${claimBadgeClass(
                        claim.status
                      )}`}
                    >
                      {claim.status}
                    </span>
                  </div>
                  <h3 className="text-sm font-bold text-slate-900 leading-snug">{claim.title}</h3>
                  <p className="text-[11px] text-slate-600 leading-relaxed">
                    <strong>반증 조건:</strong> {claim.falsification}
                  </p>
                  <p className="text-[11px] text-slate-500 leading-relaxed">
                    <strong>다음 단계:</strong> {claim.nextStep}
                  </p>
                </article>
              ))}
            </div>
          ) : (
            <div className="p-5 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600">
              증거 대장 정본(`/evidence`)에서 최신 가설 상태를 확인하실 수 있습니다.
            </div>
          )}

          <div className="pt-2 flex flex-wrap gap-3 text-xs">
            <Link
              href="/prereg"
              className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800"
            >
              사전 등록 원장 (/prereg)
            </Link>
            <Link
              href="/disclosure"
              className="px-4 py-2 rounded-xl bg-slate-100 text-slate-900 font-bold hover:bg-slate-200"
            >
              이해관계 공시 (/disclosure)
            </Link>
            <Link
              href="/studio"
              className="px-4 py-2 rounded-xl bg-indigo-50 text-indigo-800 font-bold hover:bg-indigo-100"
            >
              MAPS 스튜디오 (/studio)
            </Link>
          </div>
        </section>

        <SourceNote
          date="2026-12-21"
          version={CURRENT_METHOD_VERSION}
          sourceText="Gap-Service / BSW Preflight v1 계약 및 정동 프로브 Tier (docs/EVIDENCE.md 정본 연동)"
        />
      </div>
    </div>
  );
}
