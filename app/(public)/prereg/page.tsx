// app/(public)/prereg/page.tsx
// FR-42 · FR-86 · FR-118 · ADR-0030: 공유 사전 등록 원장 (docs/EVIDENCE.md 정본 동기화 + DB preregistrations 병합)
import React from 'react';
import { Metadata } from 'next';
import { format } from 'date-fns';
import { ShieldCheck, Layers } from 'lucide-react';
import { JsonLd } from '@/components/seo/JsonLd';
import { PUBLIC_SITE_URL } from '@/lib/constants/site';
import {
  getCanonicalPreregistrations,
  type CanonicalPreregEntry,
} from '@/lib/governance/evidence-ledger';
import { PANEL_5_UNITS, QUESTION_PANEL_COUNTS } from '@/lib/jeongdap';
import { createClient } from '@/lib/supabase/server';

export const revalidate = 3600;

export const metadata: Metadata = {
  title: '사전 등록 원장 (Preregistrations) | 모두의 정답노트',
  description:
    '측정 결과를 공표하기 전 가설(H1~H5, MAPS, AnswerRay, 정동 Tier), 판정 기준, 반증 조건, 중단 규칙을 동결·공개합니다 (INV-11 · ADR-0030).',
};

export default async function PreregistrationsPage() {
  const canonicalEntries = getCanonicalPreregistrations();
  let preregistrations: CanonicalPreregEntry[] = canonicalEntries;

  try {
    const supabase = createClient();
    const { data, error } = await supabase
      .from('preregistrations')
      .select('*')
      .order('published_at', { ascending: false, nullsFirst: false });

    if (!error && data && data.length > 0) {
      const byClaim = new Map<string, CanonicalPreregEntry>();
      for (const c of canonicalEntries) {
        byClaim.set(c.claim_id, c);
      }
      for (const row of data as Array<Record<string, unknown>>) {
        const claimId = String(row.claim_id ?? '');
        const existing = byClaim.get(claimId);
        byClaim.set(claimId || String(row.id), {
          id: String(row.id),
          title: String(row.title),
          claim_id: claimId,
          owner_system: String(row.owner_system ?? existing?.owner_system ?? 'jeongdap'),
          hypothesis: String(row.hypothesis),
          method_version: String(row.method_version ?? existing?.method_version ?? 'v1.0'),
          method_summary: String(row.method_summary),
          criteria: String(row.criteria),
          falsification: String(row.falsification),
          stop_rule: String(row.stop_rule),
          status: (row.status as CanonicalPreregEntry['status']) ?? 'draft',
          published_at: row.published_at ? String(row.published_at) : null,
          started_at: row.started_at ? String(row.started_at) : null,
          completed_at: row.completed_at ? String(row.completed_at) : null,
          outcome: row.outcome ? String(row.outcome) : null,
        });
      }
      preregistrations = Array.from(byClaim.values());
    }
  } catch {
    preregistrations = canonicalEntries;
  }

  const getStatusBadge = (status: CanonicalPreregEntry['status']) => {
    switch (status) {
      case 'draft':
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-slate-100 text-slate-700">
            초안 (수집 개시 전 동결 대기)
          </span>
        );
      case 'published':
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-blue-100 text-blue-800 border border-blue-200">
            공개됨 (사전 등록 확정)
          </span>
        );
      case 'running':
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-amber-100 text-amber-800 border border-amber-200">
            측정 진행 중
          </span>
        );
      case 'completed':
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-emerald-100 text-emerald-800 border border-emerald-200">
            완료
          </span>
        );
      case 'abandoned':
        return (
          <span className="px-2.5 py-1 rounded-full text-xs font-medium bg-rose-100 text-rose-800">
            중단됨
          </span>
        );
    }
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return '-';
    try {
      return format(new Date(dateStr), 'yyyy-MM-dd HH:mm');
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10">
      <JsonLd
        data={{
          '@context': 'https://schema.org',
          '@type': 'Dataset',
          name: '모두의 정답노트 공유 사전 등록 원장 (Preregistrations)',
          url: `${PUBLIC_SITE_URL}/prereg`,
          description:
            '측정 시작 전 가설·판정 기준·반증 조건·중단 규칙을 동결해 공개하는 사전 등록 레지스트리',
        }}
      />

      <div className="space-y-4 border-b border-slate-200 pb-8">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-navy-900 text-gold-400 text-xs font-semibold">
          <ShieldCheck className="w-3.5 h-3.5 text-gold-400" />
          INV-11 · ADR-0030 SHARED PREREGISTRATION REGISTRY
        </div>
        <h1 className="text-3xl sm:text-4xl font-black text-navy-950 tracking-tight">
          사전 등록 원장 (Preregistrations)
        </h1>
        <p className="text-sm sm:text-base text-slate-600 leading-relaxed max-w-3xl">
          모든 측정은 시작 전에 가설, 방법, 판정 기준, 반증 조건, 중단 규칙, 공표 약속을 동결해 공개합니다.
          결과를 본 뒤 반증 조건을 바꾸지 않으며, 반증 조건이 충족되더라도 숨기지 않고 공개합니다.
        </p>
      </div>

      <section className="p-6 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
        <div className="flex items-center gap-2 text-xs font-bold text-navy-950">
          <Layers className="w-4 h-4 text-gold-600" />
          1차 기준 단위 패널 ({PANEL_5_UNITS.length}곳 · 각 {QUESTION_PANEL_COUNTS.total_panel}문항 × 9회)
        </div>
        <div className="flex flex-wrap gap-2 text-xs">
          {PANEL_5_UNITS.map((u) => (
            <span
              key={u.site_id}
              className="px-3 py-1 rounded-lg bg-white border border-slate-200 font-semibold text-navy-900"
            >
              {u.name_ko} ({u.sgg_code})
            </span>
          ))}
        </div>
      </section>

      <section className="space-y-6">
        {preregistrations.map((item) => (
          <article
            key={item.id}
            className="p-6 sm:p-8 rounded-2xl bg-white border border-slate-200 shadow-sm space-y-5"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="font-mono font-bold px-2 py-0.5 rounded bg-navy-950 text-gold-300">
                    {item.claim_id}
                  </span>
                  <span className="font-mono px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                    {item.owner_system}
                  </span>
                  <span className="font-mono text-slate-500">
                    방법론 {item.method_version}
                  </span>
                </div>
                <h2 className="text-lg sm:text-xl font-black text-navy-950">
                  {item.title}
                </h2>
              </div>
              {getStatusBadge(item.status)}
            </div>

            <dl className="grid grid-cols-1 gap-3 text-xs sm:text-sm bg-slate-50 p-4 rounded-xl border border-slate-100">
              <div>
                <dt className="font-bold text-slate-800">가설 및 검증 내용</dt>
                <dd className="text-slate-600 mt-0.5 leading-relaxed">
                  {item.hypothesis}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-800">측정 방법 요약</dt>
                <dd className="text-slate-600 mt-0.5 leading-relaxed">
                  {item.method_summary}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-800">판정 기준</dt>
                <dd className="text-slate-600 mt-0.5 leading-relaxed">
                  {item.criteria}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-rose-800">반증 조건 (Falsification)</dt>
                <dd className="text-rose-900 mt-0.5 leading-relaxed">
                  {item.falsification}
                </dd>
              </div>
              <div>
                <dt className="font-bold text-slate-800">중단 규칙 (Stop Rule)</dt>
                <dd className="text-slate-600 mt-0.5 leading-relaxed">
                  {item.stop_rule}
                </dd>
              </div>
            </dl>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100 font-mono">
              <span>ID: {item.id}</span>
              <span>공개 시각: {formatDate(item.published_at)}</span>
            </div>
          </article>
        ))}
      </section>
    </div>
  );
}
