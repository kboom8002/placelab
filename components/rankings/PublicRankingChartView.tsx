'use client';

// components/rankings/PublicRankingChartView.tsx
// KR-S01 · 공개 K-AI 순위 차트 화면 (C08 7상태, 단일 정렬 지표, 보조 지표 분리, 엔진 탭/분리)

import React, { useState } from 'react';
import Link from 'next/link';
import type {
  CalculatedChartRecord,
  KaiRankingKind,
  RankedChartRow,
  SponsorBlock,
} from '@/lib/kplacelab2/rankings/types';
import { C08MetricMetadataBar, C08StatePanel } from './c08-states';

const KIND_LABELS: Record<KaiRankingKind, string> = {
  kpop: 'K-pop',
  kbeauty: 'K-화장품',
  kpoi: 'K-POI',
};

function formatPct(value: number | null): string {
  if (value === null) return '해당 없음';
  return `${(value * 100).toFixed(1)}%`;
}

function ChartRowsTable({
  rows,
  sortMetricId,
  sideMetricIds,
  momComparisonOmitted,
}: {
  rows: readonly RankedChartRow[];
  sortMetricId: string;
  sideMetricIds: readonly string[];
  momComparisonOmitted: boolean;
}) {
  if (rows.length === 0) {
    return (
      <C08StatePanel
        state="empty"
        title="표시할 차트 행이 없습니다"
        description="동결된 필지 세트에 대한 유효 관측이 아직 집계되지 않았습니다."
      />
    );
  }

  return (
    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
        <thead className="bg-slate-50 text-xs font-semibold text-slate-700">
          <tr>
            <th scope="col" className="px-4 py-3">순위</th>
            <th scope="col" className="px-4 py-3">대상</th>
            <th scope="col" className="px-4 py-3">
              정렬 지표: <span className="font-mono">{sortMetricId}</span>
            </th>
            <th scope="col" className="px-4 py-3">95% 신뢰 구간</th>
            <th scope="col" className="px-4 py-3">분자 / 분모</th>
            {sideMetricIds.map((id) => (
              <th key={id} scope="col" className="px-4 py-3 border-l border-slate-200">
                보조 지표 (정렬 제외): <span className="font-mono">{id}</span>
              </th>
            ))}
            {!momComparisonOmitted ? (
              <th scope="col" className="px-4 py-3">전월 대비</th>
            ) : null}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100 text-slate-900">
          {rows.map((row) => (
            <tr key={row.entityId} className="hover:bg-slate-50">
              <td className="px-4 py-3 font-mono font-bold whitespace-nowrap">
                {row.rank === null ? '미산정' : `${row.rank}`}
                {row.isTied ? (
                  <span className="ml-1.5 inline-flex items-center rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-semibold text-slate-800">
                    동률
                  </span>
                ) : null}
              </td>
              <td className="px-4 py-3 font-semibold">{row.entityName}</td>
              <td className="px-4 py-3 font-mono">{formatPct(row.sortMetric.estimate)}</td>
              <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                {row.sortMetric.ciLow !== null && row.sortMetric.ciHigh !== null
                  ? `${formatPct(row.sortMetric.ciLow)} – ${formatPct(row.sortMetric.ciHigh)}`
                  : '해당 없음'}
              </td>
              <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                {row.sortMetric.numerator} / {row.sortMetric.denominator}
              </td>
              {sideMetricIds.map((id) => {
                const side = row.sideMetrics[id];
                return (
                  <td
                    key={id}
                    className="px-4 py-3 font-mono text-xs text-slate-700 border-l border-slate-100 whitespace-nowrap"
                  >
                    {side
                      ? `${formatPct(side.estimate)} (${side.numerator}/${side.denominator})`
                      : '측정 안 함'}
                  </td>
                );
              })}
              {!momComparisonOmitted ? (
                <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                  {row.rankDelta !== undefined
                    ? `${row.rankDelta >= 0 ? `+${row.rankDelta}` : row.rankDelta}계단`
                    : '—'}
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export interface PublicRankingChartViewProps {
  rankingKind: KaiRankingKind;
  cycleId: string;
  lockedByAdr0046: boolean;
  chart?: CalculatedChartRecord | null;
  payingCustomerCount?: number;
  correctionCount?: number;
  correctionsUrl?: string;
  sponsorBlock?: SponsorBlock | null;
}

export function PublicRankingChartView({
  rankingKind,
  cycleId,
  lockedByAdr0046,
  chart = null,
  payingCustomerCount,
  correctionCount = 0,
  correctionsUrl = '/rankings/corrections',
  sponsorBlock = null,
}: PublicRankingChartViewProps) {
  const [activeEngine, setActiveEngine] = useState<string>('all');
  const label = KIND_LABELS[rankingKind];

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <header className="space-y-3 border-b border-slate-200 pb-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
              K-AI 순위 · {label}
            </p>
            <h1 className="mt-1 text-2xl sm:text-3xl font-bold text-slate-900">
              {label} 차트 ({cycleId})
            </h1>
          </div>
          <Link
            href="/rankings/method"
            className="inline-flex items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900"
          >
            측정 방법과 기준 보기
          </Link>
        </div>
        <p className="text-sm text-slate-700">
          이 화면은 공공기관 측정 결과와 분리된 민간 K-AI 순위 영역입니다. 종합 점수·인증 마크·상은
          만들지 않으며, 하나의 정렬 지표와 보조 지표를 분리해 보여 줍니다.
        </p>
      </header>

      {lockedByAdr0046 ? (
        <>
          <C08MetricMetadataBar
            cycleId={cycleId}
            versionLabel="ADR-0046 제안 상태 (잠금)"
            dataKind="not_measured"
            updatedAt="공개 전"
            owner="편집위원회 · 측정 책임자"
            nextAction="ADR-0046 채택 및 문턱 0 안정성 통과 확인"
            extraNote="잠긴 수치는 흐림 처리하지 않고 보류 상태로만 안내합니다."
          />
          <C08StatePanel
            state="hold"
            title="공개 순위 출력 보류"
            description={`${label} ${cycleId} 회차는 ADR-0046 채택 전이므로 공개 순위와 차트 수치를 표시하지 않습니다.`}
            reason="ADR-0046 미채택으로 서버 측 순위 출력 잠금(k_ai_ranking_output_unlocked=false)이 켜져 있습니다."
            owner="편집위원회 · 측정 책임자"
            unblockCondition="ADR-0046 채택, 문턱 0 안정성 검사 통과, 이중 서명 완료"
          />
        </>
      ) : !chart ? (
        <>
          <C08MetricMetadataBar
            cycleId={cycleId}
            versionLabel="집계 전"
            dataKind="not_measured"
            updatedAt="집계 전"
            owner="측정 운영팀"
            nextAction="동결 세트 수신 및 관측 완료 대기"
          />
          <C08StatePanel
            state="empty"
            title="아직 계산된 차트가 없습니다"
            description="이 회차의 공개 차트가 아직 생성되지 않았습니다."
          />
        </>
      ) : chart.status === 'retracted' ? (
        <C08StatePanel
          state="retracted"
          title="철회된 차트"
          retractedWhat={`${chart.metadata.chartId} (${cycleId})`}
          retractedWhen={chart.metadata.updatedAt}
          retractedWhy={chart.holdReasons[0] ?? '정정 요청 또는 검증 실패로 철회되었습니다.'}
          previousUrlNote="이전 주소는 정정·철회 기록 안내를 위해 유지됩니다."
        />
      ) : chart.status === 'hold' ? (
        <C08StatePanel
          state="hold"
          title="차트 검수 보류"
          reason={chart.holdReasons.join(' · ')}
          owner={chart.metadata.owner}
          unblockCondition={chart.metadata.nextAction}
        />
      ) : (
        <section className="space-y-4">
          <C08MetricMetadataBar
            cycleId={chart.metadata.cycleId}
            versionLabel={`${chart.metadata.parcelSetId} r${chart.metadata.revision} · 정의 v${chart.metadata.definitionVersion}`}
            dataKind={chart.metadata.dataKind}
            updatedAt={chart.metadata.updatedAt}
            owner={chart.metadata.owner}
            nextAction={chart.metadata.nextAction}
            extraNote={`문항 ${chart.metadata.questionCount}개 · 엔진 ${chart.metadata.engines.join(', ')} · 반복 ${chart.metadata.repeats}회 · 기간 ${chart.metadata.periodStart} ~ ${chart.metadata.periodEnd}`}
          />

          {chart.modelChanged ? (
            <div
              role="note"
              className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-slate-900"
            >
              <strong className="font-bold">모델 판본 변경 안내:</strong>{' '}
              이전 회차와 AI 모델 판본이 달라져 전월 대비 비교(순위 변화·수치 증감)를 생략했습니다.
            </div>
          ) : null}

          {chart.displayMode === 'bucket_only' ? (
            <div className="space-y-4">
              <div
                role="note"
                className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-xs text-slate-900"
              >
                <strong className="font-bold">관문 0 묶음 발표 안내:</strong>{' '}
                관문 0 기준 미달로 개별 순위 대신 구간 묶음 형식(다음 회차 반복{' '}
                {chart.recommendedRepeats ?? 5}회 권고)으로 표시하며, 구간 안은 가나다순 무순위로 보여 줍니다.
              </div>
              {(['상위 구간', '중간 구간', '하위 구간'] as const).map((bucket) => {
                const bucketRows = chart.rows
                  .filter((r) => (r.bucketLabel ?? '하위 구간') === bucket)
                  .sort((a, b) => a.entityName.localeCompare(b.entityName, 'ko'));
                if (bucketRows.length === 0) return null;
                return (
                  <section key={bucket} className="space-y-2" aria-label={bucket}>
                    <h2 className="text-base font-bold text-slate-900">
                      {bucket} <span className="text-xs font-normal text-slate-600">(가나다순 · 무순위)</span>
                    </h2>
                    <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                      <table className="min-w-full divide-y divide-slate-200 text-left text-sm">
                        <thead className="bg-slate-50 text-xs font-semibold text-slate-700">
                          <tr>
                            <th scope="col" className="px-4 py-3">대상</th>
                            <th scope="col" className="px-4 py-3">
                              지표: <span className="font-mono">{chart.sortMetricId}</span>
                            </th>
                            <th scope="col" className="px-4 py-3">95% 신뢰 구간</th>
                            <th scope="col" className="px-4 py-3">분자 / 분모</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 text-slate-900">
                          {bucketRows.map((row) => (
                            <tr key={row.entityId} className="hover:bg-slate-50">
                              <td className="px-4 py-3 font-semibold">{row.entityName}</td>
                              <td className="px-4 py-3 font-mono">{formatPct(row.sortMetric.estimate)}</td>
                              <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                                {row.sortMetric.ciLow !== null && row.sortMetric.ciHigh !== null
                                  ? `${formatPct(row.sortMetric.ciLow)} – ${formatPct(row.sortMetric.ciHigh)}`
                                  : '해당 없음'}
                              </td>
                              <td className="px-4 py-3 font-mono text-xs text-slate-700 whitespace-nowrap">
                                {row.sortMetric.numerator} / {row.sortMetric.denominator}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                );
              })}
            </div>
          ) : chart.displayMode === 'split_by_engine' ? (
            <div className="space-y-6">
              <p className="text-xs text-slate-700">
                엔진별 상위 5 겹침({chart.engineOverlapTop5}/5)이 기준(2 이하)이므로 엔진별 분리 차트로 표시합니다.
              </p>
              {chart.engineCharts.map((slice) => (
                <div key={slice.engine} className="space-y-2">
                  <h2 className="text-lg font-bold text-slate-900">
                    {slice.engine} <span className="text-xs font-mono text-slate-600">({slice.modelVersion})</span>
                  </h2>
                  <ChartRowsTable
                    rows={slice.rows}
                    sortMetricId={chart.sortMetricId}
                    sideMetricIds={Object.keys(slice.rows[0]?.sideMetrics ?? {})}
                    momComparisonOmitted={chart.momComparisonOmitted}
                  />
                </div>
              ))}
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2" role="tablist" aria-label="엔진 보기 선택">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeEngine === 'all'}
                  onClick={() => setActiveEngine('all')}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                    activeEngine === 'all'
                      ? 'bg-slate-900 text-white'
                      : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                  }`}
                >
                  합산 보기
                </button>
                {chart.engineCharts.map((slice) => (
                  <button
                    key={slice.engine}
                    type="button"
                    role="tab"
                    aria-selected={activeEngine === slice.engine}
                    onClick={() => setActiveEngine(slice.engine)}
                    className={`rounded-lg px-3 py-1.5 text-xs font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-900 ${
                      activeEngine === slice.engine
                        ? 'bg-slate-900 text-white'
                        : 'border border-slate-300 bg-white text-slate-800 hover:bg-slate-50'
                    }`}
                  >
                    {slice.engine}
                  </button>
                ))}
              </div>
              <ChartRowsTable
                rows={
                  activeEngine === 'all'
                    ? chart.rows
                    : chart.engineCharts.find((s) => s.engine === activeEngine)?.rows ?? []
                }
                sortMetricId={chart.sortMetricId}
                sideMetricIds={Object.keys(chart.rows[0]?.sideMetrics ?? {})}
                momComparisonOmitted={chart.momComparisonOmitted}
              />
            </div>
          )}

          <footer className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-700">
            <div className="flex flex-wrap items-center gap-4">
              <span>
                유료 고객 수(이름 미공개):{' '}
                <strong className="font-mono text-slate-900">
                  {typeof payingCustomerCount === 'number' ? `${payingCustomerCount}곳` : '집계 전'}
                </strong>
              </span>
              <span>
                정정 건수:{' '}
                <strong className="font-mono text-slate-900">{correctionCount}건</strong>
              </span>
            </div>
            <Link
              href={correctionsUrl}
              className="font-semibold text-slate-900 underline underline-offset-4 hover:text-slate-700"
            >
              정정 기록 보기
            </Link>
          </footer>
        </section>
      )}

      {sponsorBlock ? (
        <aside
          aria-label="스폰서 안내"
          data-placement={sponsorBlock.placement}
          className="mt-8 rounded-xl border border-slate-300 bg-slate-100 p-4 text-xs text-slate-800"
        >
          <p className="font-bold text-slate-900">
            {sponsorBlock.sponsorLabel}: {sponsorBlock.sponsorName}
          </p>
          <p className="mt-1 text-slate-700">{sponsorBlock.disclosureText}</p>
        </aside>
      ) : null}
    </main>
  );
}
