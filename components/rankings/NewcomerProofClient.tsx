'use client';

// components/rankings/NewcomerProofClient.tsx
// KR-S08 · 신인 증명 8주 비교 추적 화면 (C08 7상태 · 편집·영업 분리 · R4 관제 전용 안내)

import React from 'react';
import type { NewcomerHypothesisVerdict, NewcomerStudyRecord } from '@/lib/kplacelab2/rankings/types';
import { C08MetricMetadataBar, C08StatePanel, type C08ViewState } from './c08-states';

export interface NewcomerProofClientProps {
  viewState: C08ViewState;
  studies: readonly NewcomerStudyRecord[];
  requestId?: string;
}

const VERDICT_LABEL: Record<NewcomerHypothesisVerdict, string> = {
  pass: '통과',
  fail: '미달',
  pending: '대기',
};

export function NewcomerProofClient({
  viewState,
  studies,
  requestId,
}: NewcomerProofClientProps) {
  const latest = studies[0] ?? null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <header className="space-y-2 border-b border-slate-200 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          운영 관제 · 신인 증명
        </p>
        <h1 className="text-2xl font-bold text-slate-900">
          신인 8주 비교 추적 (R1~R3)
        </h1>
        <p className="text-sm text-slate-700">
          5짝 × 3시점(t0 · 4주 · 8주) 평가 질문 풀 결과와 제외한 짝의 사유, R1~R3 판정을 점검합니다.
        </p>
      </header>

      <C08MetricMetadataBar
        cycleId={latest?.studyId ?? '대기 중'}
        versionLabel={latest?.preregRef ?? '사전 등록 대기'}
        dataKind={latest ? 'calculated' : 'not_measured'}
        updatedAt={latest?.createdAt ?? '측정 전'}
        owner="측정 리드"
        nextAction="평가용 질문 풀 결과 확인 및 제외 짝 사유 기록"
      />

      <div
        role="note"
        className="rounded-xl border border-slate-300 bg-slate-50 p-4 text-xs text-slate-800"
      >
        <strong className="font-bold">R4(AI 유입 증명) 분리 안내:</strong>{' '}
        R4는 D-MOMENT 유입 집계와 결합해 관제 화면에서만 조회합니다. 이 화면과 저장소는 fan_aggregate를 받지 않습니다.
      </div>

      {viewState !== 'empty' && viewState !== 'hold' ? (
        <C08StatePanel state={viewState} requestId={requestId} />
      ) : null}

      {!latest ? (
        <C08StatePanel
          state={viewState === 'hold' ? 'hold' : 'empty'}
          title="진행 중인 신인 증명 연구가 없습니다"
          description="사전 등록 참조와 함께 5짝 × 3시점 평가 결과를 기록하면 R1~R3 판정이 표시됩니다."
          reason="신인 증명 연구 등록 대기 중"
          owner="측정 리드"
          unblockCondition="사전 등록 완료 및 t0/4w/8w 평가 스냅샷 입력"
        />
      ) : (
        <section className="space-y-6">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">R1 (정확 프로필률)</p>
              <p className="mt-1 text-lg font-bold text-slate-900">{VERDICT_LABEL[latest.r1Verdict]}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">R2 (스타 페이지·디스패치 인용)</p>
              <p className="mt-1 text-lg font-bold text-slate-900">{VERDICT_LABEL[latest.r2Verdict]}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">R3 (반영 지연 단축)</p>
              <p className="mt-1 text-lg font-bold text-slate-900">{VERDICT_LABEL[latest.r3Verdict]}</p>
            </div>
            <div className="rounded-xl border border-slate-200 bg-white p-4">
              <p className="text-xs text-slate-500">데뷔 런치패드 판매 조건</p>
              <p className="mt-1 text-lg font-bold text-slate-900">
                {latest.launchpadSellEligible ? '충족 (R1·R2 통과)' : '보류'}
              </p>
            </div>
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-2.5">짝 번호</th>
                  <th scope="col" className="px-4 py-2.5">처치군</th>
                  <th scope="col" className="px-4 py-2.5">비교군</th>
                  <th scope="col" className="px-4 py-2.5">L1 변화 (처치 / 비교 / DiD)</th>
                  <th scope="col" className="px-4 py-2.5">L0 순변화</th>
                  <th scope="col" className="px-4 py-2.5">판정 · 제외 사유</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-900">
                {latest.pairs.map((pair) => {
                  const summary = latest.pairSummaries.find((s) => s.pairNo === pair.pairNo);
                  return (
                    <tr key={pair.pairNo}>
                      <td className="px-4 py-2.5 font-mono">{pair.pairNo}</td>
                      <td className="px-4 py-2.5 font-mono">{pair.treatmentEntityId}</td>
                      <td className="px-4 py-2.5 font-mono">{pair.controlEntityId}</td>
                      <td className="px-4 py-2.5 font-mono">
                        {summary
                          ? `${summary.treatmentL1Delta} / ${summary.controlL1Delta} / ${summary.netL1Did}`
                          : '—'}
                      </td>
                      <td className="px-4 py-2.5 font-mono">
                        {summary && summary.netL0Did != null ? summary.netL0Did : '—'}
                      </td>
                      <td className="px-4 py-2.5">
                        {pair.excluded
                          ? `제외: ${pair.exclusionReason ?? ''}`
                          : summary?.won
                            ? '포함 (우위)'
                            : '포함 (미달)'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {latest.modelChangeSegments && latest.modelChangeSegments.length > 0 ? (
            <section className="space-y-2 rounded-xl border border-amber-200 bg-amber-50 p-4" aria-label="AI 모델 변경 구간">
              <h2 className="text-sm font-bold text-amber-900">AI 모델 변경 구간 (별도 보고)</h2>
              <ul className="space-y-1 text-xs text-amber-900">
                {latest.modelChangeSegments.map((seg, idx) => (
                  <li key={`${seg.engine}-${seg.fromTimepoint}-${seg.toTimepoint}-${idx}`} className="font-mono">
                    {seg.fromTimepoint} → {seg.toTimepoint} · {seg.engine}: {seg.previousModelVersion} → {seg.currentModelVersion}
                    {seg.note ? ` (${seg.note})` : ''}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {latest.postHocNotes.length > 0 ? (
            <section className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4" aria-label="미리 정하지 않은 분석">
              <h2 className="text-sm font-bold text-slate-900">미리 정하지 않은 분석 (사후 메모)</h2>
              <ul className="list-disc space-y-1 pl-5 text-xs text-slate-700">
                {latest.postHocNotes.map((note, idx) => (
                  <li key={`${idx}-${note.slice(0, 12)}`}>{note}</li>
                ))}
              </ul>
            </section>
          ) : null}
        </section>
      )}
    </main>
  );
}
