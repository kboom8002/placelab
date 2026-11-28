// app/(public)/evidence/page.tsx
// FR-43 · FR-118: 증거 대장 (INV-12) — docs/EVIDENCE.md 단일 정본 파서 직접 참조
import React from 'react';
import type { Metadata } from 'next';
import { FileCheck2, ShieldAlert } from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { SourceNote } from '@/components/ui/SourceNote';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';
import {
  loadEvidenceLedger,
  type EvidenceClaimStatus,
} from '@/lib/governance/evidence-ledger';

export const metadata: Metadata = {
  title: '증거 대장 (Claims Registry) — 모두의 정답노트',
  description:
    '모두의 정답노트가 주장하는 모든 사실 명제, 현재 검증 상태, 반증 조건(Falsification) 및 정책 예외 등록부 (INV-12)',
};

export default function EvidencePage() {
  const ledger = loadEvidenceLedger();
  const { claims, policyExceptions, counts } = ledger;

  const getBadgeStyle = (status: EvidenceClaimStatus) => {
    switch (status) {
      case '미검증':
        return 'bg-amber-50 text-amber-800 border-amber-200/80';
      case '파일럿':
        return 'bg-blue-50 text-blue-700 border-blue-200/80';
      case '검증됨':
        return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
      case '반증됨':
        return 'bg-rose-50 text-rose-800 border-rose-200/80';
      case '철회됨':
        return 'bg-slate-100 text-slate-600 border-slate-200/80';
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-14 space-y-12">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Dataset',
          name: '모두의 정답노트 증거 대장 (EVIDENCE.md)',
          url: `${PUBLIC_SITE_URL}/evidence`,
          description:
            '모든 대외 주장과 연구 가설의 검증 상태 및 반증 조건을 공개하는 단일 정본 레지스트리',
        }}
      />

      <div className="space-y-4 border-b border-slate-200/80 pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-navy-900 text-gold-400 text-xs font-semibold">
          <FileCheck2 className="w-3.5 h-3.5 text-gold-400" />
          FALSIFIABLE CLAIMS REGISTRY · INV-12 · SSOT (docs/EVIDENCE.md)
        </div>
        <h1 className="text-3xl sm:text-5xl font-black text-navy-950 tracking-tight leading-tight">
          증거 대장 (Claims Registry)
        </h1>
        <p className="text-base sm:text-lg text-slate-600 leading-relaxed max-w-3xl">
          모든 대외 주장, 연구 가설, 사업 제안의 사실 명제는 정본 <code>docs/EVIDENCE.md</code>에 등록되어 있어야 하며,
          본 페이지는 정본 문서를 직접 파싱하여 현재 상태 그대로 표시합니다.
        </p>

        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-slate-100 text-slate-700">
            총 주장: <strong className="text-navy-950">{claims.length}</strong>건
          </span>
          <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-amber-50 text-amber-800 border border-amber-200/60">
            미검증: <strong>{counts['미검증']}</strong>건
          </span>
          <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-blue-50 text-blue-700 border border-blue-200/60">
            파일럿: <strong>{counts['파일럿']}</strong>건
          </span>
          <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200/60">
            검증됨: <strong>{counts['검증됨']}</strong>건
          </span>
          {counts['반증됨'] > 0 && (
            <span className="text-xs font-semibold px-3 py-1 rounded-lg bg-rose-50 text-rose-800 border border-rose-200/60">
              반증됨: <strong>{counts['반증됨']}</strong>건
            </span>
          )}
        </div>
      </div>

      <section className="space-y-4">
        {claims.map((c) => (
          <article
            key={c.id}
            className="p-6 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-xs font-black px-2.5 py-1 rounded-md bg-navy-950 text-gold-300">
                  {c.id}
                </span>
                <h2 className="text-base sm:text-lg font-bold text-navy-950">
                  {c.title}
                </h2>
              </div>
              <span
                className={`text-xs font-bold px-2.5 py-1 rounded-full border ${getBadgeStyle(
                  c.status
                )}`}
              >
                {c.status}
              </span>
            </div>

            <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs sm:text-sm bg-slate-50/80 p-4 rounded-xl border border-slate-100">
              <div>
                <dt className="font-bold text-slate-700">현재 근거</dt>
                <dd className="text-slate-600 mt-0.5 leading-relaxed">{c.evidence}</dd>
              </div>
              <div>
                <dt className="font-bold text-rose-800">반증 조건 (Falsification)</dt>
                <dd className="text-rose-900 mt-0.5 leading-relaxed">{c.falsification}</dd>
              </div>
              <div className="sm:col-span-2">
                <dt className="font-bold text-slate-700">검증 방법</dt>
                <dd className="text-slate-600 mt-0.5 leading-relaxed">
                  {c.verificationMethod}
                </dd>
              </div>
              {c.limitation && (
                <div className="sm:col-span-2">
                  <dt className="font-bold text-slate-700">한계</dt>
                  <dd className="text-slate-500 mt-0.5 leading-relaxed">{c.limitation}</dd>
                </div>
              )}
              <div className="sm:col-span-2">
                <dt className="font-bold text-navy-900">다음 단계</dt>
                <dd className="text-slate-600 mt-0.5">{c.nextStep}</dd>
              </div>
            </dl>
          </article>
        ))}
      </section>

      {policyExceptions.length > 0 && (
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="text-xl font-black text-navy-950 flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-amber-600" />
            정책 예외 및 거버넌스 등록부
          </h2>
          {policyExceptions.map((p) => (
            <article
              key={p.id}
              className="p-6 rounded-2xl bg-amber-50/50 border border-amber-200 space-y-3 text-xs sm:text-sm"
            >
              <div className="flex items-center gap-2">
                <span className="font-mono font-bold px-2 py-0.5 rounded bg-amber-200 text-amber-950">
                  {p.id}
                </span>
                <h3 className="font-bold text-navy-950">{p.title}</h3>
              </div>
              <p className="text-slate-700">
                <strong>승인:</strong> {p.approvedAtAndBy}
              </p>
              <p className="text-slate-700 leading-relaxed">
                <strong>예외 범위:</strong> {p.approvedScope}
              </p>
              <p className="text-slate-700 leading-relaxed">
                <strong>필수 안전장치:</strong> {p.safeguards}
              </p>
            </article>
          ))}
        </section>
      )}

      <SourceNote
        version="v1.1"
        date="2026-11-28"
        sourceText="정본 파일 docs/EVIDENCE.md 와 실시간 동기화됨 (INV-12)"
      />
    </div>
  );
}
