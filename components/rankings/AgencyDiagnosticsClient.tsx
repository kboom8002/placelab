'use client';

// components/rankings/AgencyDiagnosticsClient.tsx
// KR-S05 · 기획사 오답 진단 (로그인 전 건수만, 로그인 후 타 기획사 격리 · 미성년 그룹 단위만)

import React from 'react';
import Link from 'next/link';
import type { PreLoginAgencyErrorSummary } from '@/lib/kplacelab2/rankings/agency-portal';
import { C08MetricMetadataBar, C08StatePanel } from './c08-states';

export interface AgencyDiagnosticsClientProps {
  mode: 'pre_login' | 'authenticated';
  summary?: PreLoginAgencyErrorSummary | null;
  agencyId?: string;
  entityType?: 'group' | 'solo';
  hasMinorMember?: boolean;
}

export function AgencyDiagnosticsClient({
  mode,
  summary = null,
  agencyId,
  entityType = 'group',
  hasMinorMember = false,
}: AgencyDiagnosticsClientProps) {
  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 lg:px-8 space-y-6">
      <header className="space-y-2 border-b border-slate-200 pb-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          K-pop 기획사 오답 진단
        </p>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">
          {mode === 'pre_login' ? '사실 유형별 AI 오답 건수 요약' : '기획사 전용 오답 진단 포털'}
        </h1>
        <p className="text-sm text-slate-700">
          {mode === 'pre_login'
            ? '로그인 전에는 회차·언어·사실 유형별 건수만 공개하며, 응답 원문과 내용은 표시하지 않습니다.'
            : '확인된 기획사 계정만 자기 소속 그룹의 사례와 근거를 확인하고 무료 정정 1건을 신청할 수 있습니다.'}
        </p>
      </header>

      <C08MetricMetadataBar
        cycleId={summary?.cycleId ?? '공개 전'}
        versionLabel={mode === 'pre_login' ? '공개 건수 요약' : `기획사 ${agencyId ?? '확인 대기'}`}
        dataKind={summary ? 'calculated' : 'not_measured'}
        updatedAt="공개 전"
        owner="K-pop 진단 운영팀"
        nextAction={mode === 'pre_login' ? '기획사 계정 확인 요청' : '무료 정정 1건 신청 가능 여부 확인'}
      />

      {hasMinorMember && entityType === 'group' ? (
        <div
          role="note"
          className="rounded-xl border border-slate-300 bg-slate-50 p-4 text-xs text-slate-800"
        >
          미성년 멤버가 포함된 그룹은 그룹 단위로만 진단하며 개인 단위 수치는 만들지 않습니다.
        </div>
      ) : null}

      {!summary || summary.totalErrors === 0 ? (
        <C08StatePanel
          state="empty"
          title="아직 측정하지 않았습니다"
          description="이 회차의 기획사 오답 진단 건수가 아직 집계되지 않았습니다."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">사실 유형</th>
                <th scope="col" className="px-4 py-3">오답 건수</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-900">
              {Object.entries(summary.errorTypeCounts).map(([key, count]) => (
                <tr key={key}>
                  <td className="px-4 py-3 font-mono text-xs">{key}</td>
                  <td className="px-4 py-3 font-mono font-bold">{count}건</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {mode === 'pre_login' ? (
        <div className="flex flex-wrap gap-3">
          <Link
            href="/portal/rankings/agency"
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            확인된 기획사 포털로 이동
          </Link>
          <Link
            href="/rankings/method"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50"
          >
            측정 방법 보기
          </Link>
        </div>
      ) : null}
    </main>
  );
}
