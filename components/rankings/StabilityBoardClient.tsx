'use client';

// components/rankings/StabilityBoardClient.tsx
// KR-S04 · 문턱 0 안정성 검사 운영 보드 (편집·영업 분리)

import React from 'react';
import type {
  Gate0DecisionTableRecord,
  StabilityReportRecord,
  StoredOpsEventRecord,
} from '@/lib/kplacelab2/rankings/types';
import { C08MetricMetadataBar, C08StatePanel, type C08ViewState } from './c08-states';

export interface StabilityBoardClientProps {
  viewState: C08ViewState;
  reports: readonly StabilityReportRecord[];
  openEvents: readonly StoredOpsEventRecord[];
  gate0Table?: Gate0DecisionTableRecord | null;
  requestId?: string;
}

const RECOMMENDATION_LABEL: Record<StabilityReportRecord['formatRecommendation'], string> = {
  ranking_eligible: '순위 가능',
  bucket_and_5_repeats: '구간 + 5회 반복 권고',
  split_by_engine: '엔진별 분리 권고',
};

export function StabilityBoardClient({
  viewState,
  reports,
  openEvents,
  gate0Table = null,
  requestId,
}: StabilityBoardClientProps) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <header className="space-y-2 border-b border-slate-200 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          운영 관제 · K-AI 순위 안정성
        </p>
        <h1 className="text-2xl font-bold text-slate-900">문턱 0 안정성 검사 보드</h1>
        <p className="text-sm text-slate-700">
          1위 뒤집힘률(문턱 0.30), 엔진 상위 5 겹침(분리 기준 2 이하), 반복 횟수, 형식 권고, 요동 문항
          식별자와 앞 12자만 점검합니다. 영업·고객 정보는 이 화면에서 조회하지 않습니다.
        </p>
      </header>

      <C08MetricMetadataBar
        cycleId={reports[0]?.cycleId ?? '대기 중'}
        versionLabel={
          reports[0] ? `${reports[0].parcelSetId} r${reports[0].revision}` : '동결 세트 수신 대기'
        }
        dataKind={reports.length > 0 ? 'calculated' : 'not_measured'}
        updatedAt={reports[0]?.createdAt ?? '측정 전'}
        owner="측정 책임자"
        nextAction="문턱 초과 차트의 안정성 사건 해소 확인"
      />

      {viewState !== 'empty' && viewState !== 'hold' ? (
        <C08StatePanel state={viewState} requestId={requestId} />
      ) : null}

      {reports.length === 0 ? (
        <C08StatePanel
          state={viewState === 'hold' ? 'hold' : 'empty'}
          title="등록된 안정성 검사 결과가 없습니다"
          description="관측 회차 계산이 완료되면 1위 뒤집힘률과 엔진 겹침, 요동 문항(앞 12자)이 여기에 표시됩니다."
          reason="아직 완료된 문턱 0 안정성 검사 회차가 없습니다."
          owner="측정 책임자"
          unblockCondition="동결 세트 수신 및 시험 관측 완료"
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
          <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold text-slate-700">
              <tr>
                <th scope="col" className="px-4 py-3">회차 · 차트</th>
                <th scope="col" className="px-4 py-3">1위 뒤집힘률</th>
                <th scope="col" className="px-4 py-3">엔진 상위 5 겹침</th>
                <th scope="col" className="px-4 py-3">반복</th>
                <th scope="col" className="px-4 py-3">형식 권고</th>
                <th scope="col" className="px-4 py-3">요동 문항 (ID · 앞 12자)</th>
                <th scope="col" className="px-4 py-3">차단 사건</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-slate-900">
              {reports.map((report) => (
                <tr key={report.reportId}>
                  <td className="px-4 py-3 font-mono text-xs whitespace-nowrap">
                    {report.cycleId} · {report.rankingKind}:{report.chartId}
                  </td>
                  <td className="px-4 py-3 font-mono">
                    {report.top1FlipRate.toFixed(2)}
                    {report.top1FlipRate > 0.3 ? (
                      <span className="ml-1.5 rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-bold text-red-800">
                        초과
                      </span>
                    ) : null}
                  </td>
                  <td className="px-4 py-3 font-mono">{report.engineOverlapTop5} / 5</td>
                  <td className="px-4 py-3 font-mono">{report.repeats}회</td>
                  <td className="px-4 py-3 text-xs font-semibold">
                    {RECOMMENDATION_LABEL[report.formatRecommendation]}
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-700">
                    {report.volatileQuestions.length === 0
                      ? '없음'
                      : report.volatileQuestions
                          .map((q) => `${q.parcelId} (${q.preview12})`)
                          .join(', ')}
                  </td>
                  <td className="px-4 py-3 font-mono text-xs">
                    {report.blockEventId ?? '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className="space-y-3" aria-label="열린 운영 사건">
        <h2 className="text-lg font-bold text-slate-900">열린 운영 사건 (ops_event 1.1)</h2>
        {openEvents.length === 0 ? (
          <C08StatePanel
            state="empty"
            title="열린 운영 사건이 없습니다"
            description="문턱 초과나 모델 판본 변경이 발생하면 여기에 코드 형식으로 표시됩니다."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-2.5">사건 ID</th>
                  <th scope="col" className="px-4 py-2.5">종류</th>
                  <th scope="col" className="px-4 py-2.5">심각도</th>
                  <th scope="col" className="px-4 py-2.5">대상 참조</th>
                  <th scope="col" className="px-4 py-2.5">메시지 코드</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-900">
                {openEvents.map(({ record }) => (
                  <tr key={record.record_id}>
                    <td className="px-4 py-2.5 font-mono">{record.record_id}</td>
                    <td className="px-4 py-2.5 font-mono">{record.payload.event_type}</td>
                    <td className="px-4 py-2.5 font-semibold">{record.payload.severity}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {record.payload.subject_refs.join(', ')}
                    </td>
                    <td className="px-4 py-2.5 font-mono">{record.payload.message_code}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {gate0Table ? (
        <section className="space-y-3" aria-label="관문 0 판정표">
          <h2 className="text-lg font-bold text-slate-900">
            관문 0 판정표 ({gate0Table.cycleId})
          </h2>
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-2.5">영역</th>
                  <th scope="col" className="px-4 py-2.5">1위 뒤집힘률</th>
                  <th scope="col" className="px-4 py-2.5">두 엔진 상위 5 겹침</th>
                  <th scope="col" className="px-4 py-2.5">공개 형식</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-900">
                {gate0Table.entries.map((entry) => (
                  <tr key={entry.rankingKind}>
                    <td className="px-4 py-2.5 font-mono font-semibold">{entry.rankingKind}</td>
                    <td className="px-4 py-2.5 font-mono">{(entry.top1FlipRate * 100).toFixed(1)}%</td>
                    <td className="px-4 py-2.5 font-mono">{entry.engineOverlapTop5} / 5</td>
                    <td className="px-4 py-2.5 font-semibold">{entry.publicFormatLabel}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-700">
            브랜드 질문 인용 출처 디스패치 도메인 건수:{' '}
            <strong className="font-mono">{gate0Table.brandCitationSummary.dispatchDomainCount}건</strong>
            {' '}(공동 표기 가능: {gate0Table.brandCitationSummary.dispatchCoBrandingAllowed ? '예' : '아니오'})
          </p>
        </section>
      ) : null}
    </main>
  );
}
