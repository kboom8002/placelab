// components/rankings/c08-states.tsx
// C08 화면 규칙 공통 컴포넌트: 7가지 상태(빈·로딩·오류·보류·권한 없음·철회/정정됨·늦음) + 숫자 5요소 메타 바

import React from 'react';
import type { RankingDataKind } from '@/lib/kplacelab2/rankings/types';

export type C08ViewState =
  | 'empty'
  | 'loading'
  | 'error'
  | 'hold'
  | 'unauthorized'
  | 'retracted'
  | 'late';

export const C08_DATA_KIND_LABEL: Record<RankingDataKind, string> = {
  measured: '측정함',
  calculated: '계산함',
  synthetic: '합성함',
  authored: '작성함',
  not_measured: '측정 안 함',
};

export interface C08MetricMetadataProps {
  cycleId: string;
  versionLabel: string;
  dataKind: RankingDataKind;
  updatedAt: string;
  owner: string;
  nextAction: string;
  extraNote?: string;
}

export function C08MetricMetadataBar({
  cycleId,
  versionLabel,
  dataKind,
  updatedAt,
  owner,
  nextAction,
  extraNote,
}: C08MetricMetadataProps) {
  return (
    <dl
      aria-label="수치 출처 및 메타 정보"
      className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700"
    >
      <div>
        <dt className="font-semibold text-slate-500">회차 / 연구 ID</dt>
        <dd className="mt-0.5 font-mono text-slate-900 break-all">{cycleId}</dd>
      </div>
      <div>
        <dt className="font-semibold text-slate-500">판본 (필지 세트 · 정의)</dt>
        <dd className="mt-0.5 font-mono text-slate-900 break-all">{versionLabel}</dd>
      </div>
      <div>
        <dt className="font-semibold text-slate-500">데이터 종류</dt>
        <dd className="mt-0.5">
          <span className="inline-flex items-center rounded-md bg-slate-900 px-2 py-0.5 text-[11px] font-semibold text-white">
            {C08_DATA_KIND_LABEL[dataKind]}
          </span>
        </dd>
      </div>
      <div>
        <dt className="font-semibold text-slate-500">갱신 시각</dt>
        <dd className="mt-0.5 font-mono text-slate-900">{updatedAt}</dd>
      </div>
      <div>
        <dt className="font-semibold text-slate-500">담당자 · 다음 행동</dt>
        <dd className="mt-0.5 text-slate-900">
          <span className="font-semibold">{owner}</span>
          <span className="text-slate-600"> — {nextAction}</span>
        </dd>
      </div>
      {extraNote ? (
        <div className="sm:col-span-2 lg:col-span-5 border-t border-slate-200 pt-2 text-slate-600">
          {extraNote}
        </div>
      ) : null}
    </dl>
  );
}

export interface C08StatePanelProps {
  state: C08ViewState;
  title?: string;
  description?: string;
  reason?: string;
  owner?: string;
  unblockCondition?: string;
  requestId?: string;
  loadingStage?: string;
  loadingEta?: string;
  retractedWhat?: string;
  retractedWhen?: string;
  retractedWhy?: string;
  previousUrlNote?: string;
}

const STATE_STYLE: Record<C08ViewState, { badge: string; border: string; bg: string; label: string }> = {
  empty: {
    badge: 'bg-slate-700 text-white',
    border: 'border-slate-300',
    bg: 'bg-white',
    label: '빈 상태',
  },
  loading: {
    badge: 'bg-blue-700 text-white',
    border: 'border-blue-200',
    bg: 'bg-blue-50',
    label: '불러오는 중',
  },
  error: {
    badge: 'bg-red-700 text-white',
    border: 'border-red-300',
    bg: 'bg-red-50',
    label: '오류',
  },
  hold: {
    badge: 'bg-amber-700 text-white',
    border: 'border-amber-300',
    bg: 'bg-amber-50',
    label: '보류 (HOLD)',
  },
  unauthorized: {
    badge: 'bg-slate-900 text-white',
    border: 'border-slate-300',
    bg: 'bg-slate-100',
    label: '권한 없음',
  },
  retracted: {
    badge: 'bg-rose-800 text-white',
    border: 'border-rose-300',
    bg: 'bg-rose-50',
    label: '철회 · 정정됨',
  },
  late: {
    badge: 'bg-orange-700 text-white',
    border: 'border-orange-300',
    bg: 'bg-orange-50',
    label: '늦음 (집계 제외)',
  },
};

export function C08StatePanel({
  state,
  title,
  description,
  reason,
  owner,
  unblockCondition,
  requestId,
  loadingStage,
  loadingEta,
  retractedWhat,
  retractedWhen,
  retractedWhy,
  previousUrlNote,
}: C08StatePanelProps) {
  const s = STATE_STYLE[state];

  return (
    <section
      role={state === 'error' ? 'alert' : 'status'}
      aria-live={state === 'loading' ? 'polite' : 'off'}
      data-c08-state={state}
      className={`rounded-2xl border ${s.border} ${s.bg} p-6 text-slate-900`}
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-flex items-center rounded-md px-2.5 py-1 text-xs font-bold ${s.badge}`}>
          {s.label}
        </span>
        {title ? <h2 className="text-lg font-bold text-slate-900">{title}</h2> : null}
      </div>

      {description ? <p className="mt-3 text-sm leading-6 text-slate-800">{description}</p> : null}

      {state === 'empty' ? (
        <p className="mt-2 text-xs text-slate-600">
          아직 측정하거나 계산한 결과가 없습니다. 자리표시 숫자는 표시하지 않습니다.
        </p>
      ) : null}

      {state === 'loading' ? (
        <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-800">
          <div>
            <dt className="font-semibold text-slate-600">진행 단계</dt>
            <dd>{loadingStage ?? '관측 기록 확인 중'}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">예상 소요</dt>
            <dd>{loadingEta ?? '잠시 후 다시 확인'}</dd>
          </div>
        </dl>
      ) : null}

      {state === 'error' ? (
        <p className="mt-3 text-xs text-slate-800">
          요청을 처리하지 못했습니다. 문의 시 요청 ID만 전달해 주세요:{' '}
          <span className="font-mono font-semibold text-slate-900">{requestId ?? 'req-unavailable'}</span>
        </p>
      ) : null}

      {state === 'hold' ? (
        <dl className="mt-4 grid grid-cols-1 md:grid-cols-3 gap-3 rounded-xl border border-amber-200 bg-white p-4 text-xs text-slate-800">
          <div>
            <dt className="font-semibold text-slate-600">보류 사유</dt>
            <dd className="mt-1 text-slate-900">{reason ?? '공개 전 검수 또는 정책 채택을 기다리고 있습니다.'}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">담당자</dt>
            <dd className="mt-1 text-slate-900">{owner ?? '편집위원회 · 측정 책임자'}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">해제 조건</dt>
            <dd className="mt-1 text-slate-900">{unblockCondition ?? 'ADR-0046 채택 및 문턱 0 안정성 통과'}</dd>
          </div>
        </dl>
      ) : null}

      {state === 'unauthorized' ? (
        <p className="mt-2 text-xs text-slate-700">
          이 화면에 접근할 권한이 없습니다. 대상 자료의 존재 여부는 안내하지 않습니다.
        </p>
      ) : null}

      {state === 'retracted' ? (
        <dl className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-3 rounded-xl border border-rose-200 bg-white p-4 text-xs text-slate-800">
          <div>
            <dt className="font-semibold text-slate-600">무엇이</dt>
            <dd className="mt-1 text-slate-900">{retractedWhat ?? '해당 회차 차트'}</dd>
          </div>
          <div>
            <dt className="font-semibold text-slate-600">언제</dt>
            <dd className="mt-1 font-mono text-slate-900">{retractedWhen ?? '-'}</dd>
          </div>
          <div className="md:col-span-2">
            <dt className="font-semibold text-slate-600">왜</dt>
            <dd className="mt-1 text-slate-900">{retractedWhy ?? '정정 요청 또는 검증 실패로 철회되었습니다.'}</dd>
          </div>
          <div className="md:col-span-2 text-slate-600">
            {previousUrlNote ?? '기존 주소는 철회 이력 안내 페이지로 유지됩니다.'}
          </div>
        </dl>
      ) : null}

      {state === 'late' ? (
        <p className="mt-2 text-xs text-slate-800">
          제출 기한 이후에 도착한 기록입니다. 이번 회차 집계에서 제외하며 늦음 상태로만 남깁니다.
        </p>
      ) : null}
    </section>
  );
}
