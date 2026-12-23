'use client';

// components/rankings/CyclePrepClient.tsx
// KR-S03 · 회차 준비와 사전 통지 운영 화면 (C08 7상태 · 편집·영업 분리)

import React from 'react';
import type {
  PrenoticeRecord,
  RankingCorrectionRecord,
  StoredOpsEventRecord,
} from '@/lib/kplacelab2/rankings/types';
import { C08MetricMetadataBar, C08StatePanel, type C08ViewState } from './c08-states';

export interface CyclePrepClientProps {
  cycleId: string;
  viewState: C08ViewState;
  parcelSetLabel?: string;
  plannedSlots?: number;
  validSlots?: number;
  failedSlots?: number;
  payingCustomerCount?: number | null;
  approvalStatus?: 'none' | 'waiting' | 'issued' | 'rejected';
  prenotices: readonly PrenoticeRecord[];
  rankingCorrections: readonly RankingCorrectionRecord[];
  openEvents: readonly StoredOpsEventRecord[];
  requestId?: string;
}

const APPROVAL_LABEL: Record<NonNullable<CyclePrepClientProps['approvalStatus']>, string> = {
  none: '승인표 요청 전',
  waiting: '관제 승인 대기',
  issued: '승인표 발급됨',
  rejected: '승인 거부됨',
};

export function CyclePrepClient({
  cycleId,
  viewState,
  parcelSetLabel = '동결 세트 수신 대기',
  plannedSlots = 0,
  validSlots = 0,
  failedSlots = 0,
  payingCustomerCount = null,
  approvalStatus = 'none',
  prenotices,
  rankingCorrections,
  openEvents,
  requestId,
}: CyclePrepClientProps) {
  const publishEnabled = approvalStatus === 'issued' && openEvents.every((e) => e.record.payload.severity !== 'block');

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <header className="space-y-2 border-b border-slate-200 pb-5">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">
          운영 관제 · 회차 준비
        </p>
        <h1 className="text-2xl font-bold text-slate-900">
          회차 준비와 사전 통지 ({cycleId})
        </h1>
        <p className="text-sm text-slate-700">
          동결 필지 세트 판본, 계획 슬롯 진행, 사전 통지 기록, 승인표 상태를 확인합니다.
          유료 고객 수는 관제 승인표에 적힌 숫자만 표시합니다.
        </p>
      </header>

      <C08MetricMetadataBar
        cycleId={cycleId}
        versionLabel={parcelSetLabel}
        dataKind={plannedSlots > 0 ? 'calculated' : 'not_measured'}
        updatedAt="운영 확인 중"
        owner="측정 리드"
        nextAction={APPROVAL_LABEL[approvalStatus]}
      />

      {viewState !== 'empty' && viewState !== 'hold' ? (
        <C08StatePanel state={viewState} requestId={requestId} />
      ) : null}

      <section className="grid grid-cols-2 lg:grid-cols-5 gap-3" aria-label="회차 요약 수치">
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">계획 슬롯 T</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{plannedSlots}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">유효 N</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{validSlots}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">실패</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">{failedSlots}</p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">유료 고객 수 (승인표 숫자)</p>
          <p className="mt-1 font-mono text-xl font-bold text-slate-900">
            {payingCustomerCount === null ? '—' : `${payingCustomerCount}`}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4">
          <p className="text-xs text-slate-500">승인표 상태</p>
          <p className="mt-1 text-sm font-bold text-slate-900">{APPROVAL_LABEL[approvalStatus]}</p>
        </div>
      </section>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!publishEnabled}
          className={`rounded-lg px-4 py-2 text-xs font-bold ${
            publishEnabled
              ? 'bg-slate-900 text-white hover:bg-slate-800'
              : 'cursor-not-allowed bg-slate-200 text-slate-500'
          }`}
        >
          공개 파일 생성
        </button>
        {!publishEnabled ? (
          <span className="text-xs text-slate-600">
            유효한 승인표와 차단 사건 없음 확인 후에만 켜집니다.
          </span>
        ) : null}
      </div>

      <section className="space-y-3" aria-label="사전 통지 목록">
        <h2 className="text-lg font-bold text-slate-900">사전 통지 목록</h2>
        {prenotices.length === 0 ? (
          <C08StatePanel
            state={viewState === 'hold' ? 'hold' : 'empty'}
            title="아직 발송한 사전 통지가 없습니다"
            description="하락·낮은 값 언급·기준 미달 대상을 추려 발표 3영업일 전에 통지합니다."
            reason="회차 계산 및 대상 추리기 대기 중"
            owner="측정 리드"
            unblockCondition="차트 초안 확정 및 사전 통지 대상 확인"
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-2.5">대상 ID</th>
                  <th scope="col" className="px-4 py-2.5">사유 코드</th>
                  <th scope="col" className="px-4 py-2.5">보낸 시각</th>
                  <th scope="col" className="px-4 py-2.5">회신 상태</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-900">
                {prenotices.map((p) => (
                  <tr key={p.prenoticeId}>
                    <td className="px-4 py-2.5 font-mono">{p.entityId}</td>
                    <td className="px-4 py-2.5 font-mono">{p.reasonCode}</td>
                    <td className="px-4 py-2.5 font-mono">{p.sentAt}</td>
                    <td className="px-4 py-2.5">{p.replyStatus}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section className="space-y-3" aria-label="정정 접수 현황">
        <h2 className="text-lg font-bold text-slate-900">K-AI 순위 정정 현황</h2>
        {rankingCorrections.length === 0 ? (
          <C08StatePanel
            state="empty"
            title="접수된 K-AI 순위 정정이 없습니다"
            description="회신으로 접수된 사실 정정 요청은 이 목록에 따로 기록됩니다."
          />
        ) : (
          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
            <table className="min-w-full divide-y divide-slate-200 text-left text-xs">
              <thead className="bg-slate-50 font-semibold text-slate-700">
                <tr>
                  <th scope="col" className="px-4 py-2.5">정정 ID</th>
                  <th scope="col" className="px-4 py-2.5">회차 · 차트</th>
                  <th scope="col" className="px-4 py-2.5">상태</th>
                  <th scope="col" className="px-4 py-2.5">사유</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-900">
                {rankingCorrections.map((item) => (
                  <tr key={item.correctionId}>
                    <td className="px-4 py-2.5 font-mono">{item.correctionId}</td>
                    <td className="px-4 py-2.5 font-mono">
                      {item.cycleId} · {item.chartId}
                    </td>
                    <td className="px-4 py-2.5 font-semibold">{item.status}</td>
                    <td className="px-4 py-2.5">{item.reason}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </main>
  );
}
