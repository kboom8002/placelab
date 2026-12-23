// app/(org)/kbrandlab/measurement/page.tsx
// AI 응답 측정 실행 및 M-01 ~ M-16 지표 리포트 화면 (PRD v3 §5.1, §8.6, §14.1, P01 시연/실측 격리)

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  SearchCheck,
  AlertTriangle,
  FileDown,
  FlaskConical,
  ShieldAlert,
} from 'lucide-react';
import { describeMeasurementViewStatus } from '@/lib/kplacelab2/origin-guard';

interface LiveRunSummary {
  studyId: string;
  revision: number;
  origin: 'live' | 'replay' | 'synthetic';
  validCount: number;
  evidenceCount: number;
  plannedCount: number;
  updatedAt: string | null;
  owner: string | null;
}

export default function MeasurementPage() {
  const [viewMode, setViewMode] = useState<'live' | 'synthetic_demo'>('live');
  const [liveSummary, setLiveSummary] = useState<LiveRunSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string>(
    '실측 원장 조회 중 — 실행 증거가 없으면 완료로 표시하지 않습니다 (P01 · QA-02).'
  );

  useEffect(() => {
    let active = true;
    fetch('/api/kbrandlab/v2/studies')
      .then(async (res) => {
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const firstLive = Array.isArray(data?.studies)
          ? data.studies.find((s: Record<string, unknown>) => s.origin === 'live')
          : null;
        if (firstLive) {
          setLiveSummary({
            studyId: String(firstLive.studyId),
            revision: Number(firstLive.latestRevision ?? 0),
            origin: 'live',
            validCount: 0,
            evidenceCount: 0,
            plannedCount: Number(firstLive.questionsCount ?? 0),
            updatedAt: String(firstLive.updatedAt ?? ''),
            owner: String(firstLive.ownerId ?? ''),
          });
        } else {
          setLiveSummary(null);
        }
        setStatusNotice('실측 원장 조회 완료 (실측 0건 · 미측정).');
      })
      .catch(() => {
        if (!active) return;
        setLoadError('인증 세션 또는 원장 연결이 없어 실측 0건(미측정) 상태로 표시합니다.');
        setStatusNotice('미측정 상태 (실측 증거 0건).');
      });
    return () => {
      active = false;
    };
  }, []);

  const isDemo = viewMode === 'synthetic_demo';
  const statusMeta = describeMeasurementViewStatus({
    origin: isDemo ? 'synthetic' : 'live',
    validCount: liveSummary?.validCount ?? 0,
    evidenceCount: liveSummary?.evidenceCount ?? 0,
  });

  const handleRemeasureClick = () => {
    if (isDemo) {
      setStatusNotice('시연 모드에서는 재측정을 실행하지 않으며 완료를 표시할 수 없습니다.');
      return;
    }
    // P01 · QA-02: 빈 조사에서 타이머 가짜 완료 금지 — 실제 API 접수 경로 안내
    setStatusNotice(
      '실행 증거 없음: KPlaceLab 2.0 워크벤치(/kbrandlab/v2)에서 계획 동결(planSHA) 후 202 실행 접수가 필요합니다.'
    );
  };

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-slate-900 py-10 px-4 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href="/kbrandlab"
            className="inline-flex items-center gap-2 text-xs font-bold text-slate-500 hover:text-slate-900"
          >
            <ArrowLeft className="w-4 h-4" /> 대시보드로 돌아가기
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setViewMode('live')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border ${
                !isDemo
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              실측 원장 (LIVE)
            </button>
            <button
              type="button"
              onClick={() => setViewMode('synthetic_demo')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border flex items-center gap-1 ${
                isDemo
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-amber-800 border-amber-300'
              }`}
            >
              <FlaskConical className="w-3.5 h-3.5" /> 시연 견본 (클린보틀 · SYNTHETIC)
            </button>
          </div>
        </div>

        {/* 원천 격리 배너 */}
        {isDemo ? (
          <div className="bg-amber-100 border-2 border-amber-400 rounded-2xl p-4 text-xs text-amber-950 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
              <span>
                <strong>시연 전용 (SYNTHETIC · 비실측):</strong> 아래 클린보틀 수치는 교육용 가상 예시이며 실측 저장소와 완전히 분리됩니다. 내보내기·공개는 차단됩니다.
              </span>
            </div>
            <span className="font-mono font-bold px-2 py-1 rounded bg-amber-200">EXPORT BLOCKED</span>
          </div>
        ) : (
          <div className="bg-slate-900 text-white rounded-2xl p-4 text-xs flex flex-wrap items-center justify-between gap-3">
            <div>
              <strong>원천: LIVE</strong> · 상태: <strong>{statusMeta.statusLabel}</strong> · 연구 ID:{' '}
              <code className="font-mono">{liveSummary?.studyId ?? '미등록'}</code> · 판본:{' '}
              <strong>r{liveSummary?.revision ?? 0}</strong> · 갱신:{' '}
              <span>{liveSummary?.updatedAt ?? '없음'}</span>
            </div>
            <Link
              href="/kbrandlab/v2"
              className="px-3 py-1.5 rounded-lg bg-emerald-500 text-slate-950 font-bold hover:bg-emerald-400"
            >
              2.0 실측 워크벤치 열기 →
            </Link>
          </div>
        )}

        {/* 측정 런 헤더 */}
        <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-100 text-slate-700 text-xs font-bold">
              <SearchCheck className="w-3.5 h-3.5" /> {statusMeta.statusLabel}
            </div>
            <h1 className="text-2xl font-black text-slate-900">
              {isDemo ? '[시연] 클린보틀 가상 가시성 견본' : 'AI 가시성·정확도 정밀 실측 현황'}
            </h1>
            <p className="text-xs sm:text-sm text-slate-600">{statusNotice}</p>
            {loadError && !isDemo && (
              <p className="text-xs text-amber-700 flex items-center gap-1">
                <ShieldAlert className="w-3.5 h-3.5" /> {loadError}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRemeasureClick}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white font-bold text-xs hover:bg-slate-800 transition-all"
            >
              재측정 접수 조건 확인
            </button>
            <button
              type="button"
              disabled={!statusMeta.exportAllowed}
              className="px-4 py-2.5 rounded-xl border border-slate-200 bg-white font-bold text-xs text-slate-700 disabled:opacity-40 flex items-center gap-1.5"
            >
              <FileDown className="w-4 h-4 text-slate-500" />
              {statusMeta.exportAllowed ? 'D-04 내보내기' : '내보내기 차단 (미실측/시연)'}
            </button>
          </div>
        </div>

        {/* 실측 0건일 때 가짜 수치 대신 미측정 카드 표시 */}
        {!isDemo && (!liveSummary || liveSummary.validCount === 0) ? (
          <div className="bg-white rounded-3xl p-8 border border-slate-200 text-center space-y-3">
            <p className="text-lg font-black text-slate-900">실측 0건 · 미측정 (HOLD)</p>
            <p className="text-xs text-slate-500 max-w-xl mx-auto">
              실제 전송 증거가 0건이므로 M-01~M-16 수치를 가상 값으로 채우지 않습니다.
              실행 증거가 수집되고 이중 검수가 완료되면 원장 재계산으로 지표가 채워집니다.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {[
              { id: 'M-01 수집 완료율 (시연)', val: '100.0% (240/240)' },
              { id: 'M-04 브랜드 언급률 (시연)', val: '68.2% (150/220)' },
              { id: 'M-06 추천 응답률 (시연)', val: '42.5% (17/40)' },
              { id: 'M-13 확인 주장 정확도 (시연)', val: '92.0% (23/25)' },
            ].map((item) => (
              <div key={item.id} className="bg-amber-50/40 p-5 rounded-2xl border border-amber-200 space-y-1">
                <span className="text-xs text-amber-800 block font-semibold">{item.id}</span>
                <div className="text-xl font-black text-slate-900">{item.val}</div>
                <p className="text-[11px] text-amber-700">시연 전용 합성 데이터 (내보내기 불가)</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
