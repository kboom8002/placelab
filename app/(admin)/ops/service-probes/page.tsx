'use client';

// app/(admin)/ops/service-probes/page.tsx
// FR-129 · K08: 운영자 전용 비공개 민간 프로브 관제 및 편집회의 후속 결정 콘솔

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { OpsSubNav } from '@/components/ops/OpsSubNav';

interface ServiceProbeRow {
  probe_id: string;
  correlation_id: string;
  target_type: string;
  target_ref: string;
  probe_set_kind: string;
  probe_set_ref: string | null;
  resolved_queries_count: number;
  models: string[];
  languages: string[];
  internal_state: string;
  public_status: string;
  incomplete_reasons: Array<{ reason: string; detail: string }>;
  triage_action: string | null;
  triage_note: string | null;
  triage_owner: string | null;
  next_review_at: string | null;
  created_at: string;
}

interface TopicExplorationRow {
  exploration_id: string;
  correlation_id: string;
  prereg_id: string;
  topic_domain: string;
  models: string[];
  languages: string[];
  self_citation_applicability: string;
  status: string;
}

const TRIAGE_LABELS: Record<string, string> = {
  verify_source: '원천 확인',
  update_existing_answer: '기존 답 갱신',
  reobserve_model: '모델 재관측',
  hold: '보류',
};

export default function OpsServiceProbesPage() {
  const [jobs, setJobs] = useState<ServiceProbeRow[]>([]);
  const [explorations, setExplorations] = useState<TopicExplorationRow[]>([]);
  const [counts, setCounts] = useState({
    queued: 0,
    unattemptedHold: 0,
    failed: 0,
    partial: 0,
    running: 0,
    completed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [selectedProbeId, setSelectedProbeId] = useState('');
  const [triageAction, setTriageAction] = useState('verify_source');
  const [triageOwner, setTriageOwner] = useState('bsw-editor');
  const [triageNote, setTriageNote] = useState('');
  const [nextReviewAt, setNextReviewAt] = useState('2026-12-21T09:00:00Z');
  const [saveMessage, setSaveMessage] = useState<string | null>(null);

  async function loadData() {
    setLoading(true);
    try {
      const res = await fetch('/api/ops/service-probes', { cache: 'no-store' });
      const json = await res.json();
      if (json.ok) {
        setJobs(json.jobs ?? []);
        setExplorations(json.explorations ?? []);
        if (json.summaryCounts) setCounts(json.summaryCounts);
        if (!selectedProbeId && json.jobs?.length > 0) {
          setSelectedProbeId(json.jobs[0].probe_id);
        }
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleSaveTriage(e: React.FormEvent) {
    e.preventDefault();
    setSaveMessage(null);
    const res = await fetch('/api/ops/service-probes', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        probeId: selectedProbeId,
        triageAction,
        triageOwner,
        triageNote,
        nextReviewAt,
      }),
    });
    const json = await res.json();
    if (res.ok && json.ok) {
      setSaveMessage(`후속 조치(${TRIAGE_LABELS[triageAction]}) 및 재검토일이 저장되었습니다.`);
      await loadData();
    } else {
      setSaveMessage(`저장 실패: ${json.error ?? '권한 또는 입력을 확인하세요.'}`);
    }
  }

  return (
    <>
    <OpsSubNav />
    <div className="min-h-screen bg-slate-50 px-6 py-8">
      <div className="mx-auto max-w-6xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-6">
          <div>
            <div className="text-xs font-bold text-indigo-700 uppercase tracking-wider">
              KPlaceLab × BSW Private Ops Console (K08 · FR-129)
            </div>
            <h1 className="text-2xl font-black text-slate-900 mt-1">
              민간 프로브 접수·미완료·증표 전달 및 주제 탐색 관제
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              비공개 운영 전용 화면입니다. 공공 측정(`units` · `probe_*`)과 분리되며,
              원천 조사가 필요한 항목은 미완료·확인 대기로 표시합니다.
            </p>
          </div>
          <Link
            href="/ops/maps"
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            MAPS 통합 운영으로
          </Link>
        </header>

        {/* 상태 요약 카드 6종: 접수 · 미시도/보류 · 실패 · 부분완료 · 실행중 · 증표 전달 */}
        <section className="grid grid-cols-2 sm:grid-cols-6 gap-3">
          {[
            { label: '접수 대기', val: counts.queued },
            { label: '미시도 (참조 보류)', val: counts.unattemptedHold },
            { label: '실패 (재시도 후보)', val: counts.failed },
            { label: '부분 완료', val: counts.partial },
            { label: '실행 중', val: counts.running },
            { label: '판독·증표 완료', val: counts.completed },
          ].map((c) => (
            <div
              key={c.label}
              className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm"
            >
              <div className="text-xs font-semibold text-slate-500">{c.label}</div>
              <div className="text-2xl font-black text-slate-900 mt-1">{c.val}</div>
            </div>
          ))}
        </section>

        {/* 현장 기준 사례 2종 요약 */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-5 space-y-2">
            <div className="text-xs font-bold text-amber-800">현장 사례 1 · 사계 체험처</div>
            <h2 className="text-sm font-bold text-slate-900">
              토요일 마지막 입장(16:00) vs 폐장(17:00) 분리 관측
            </h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              영어 질문(&quot;4:30 pm 입장 가능 여부&quot;)에 대해 일부 지면만 정정된 경우
              실제 공개 재조회가 확인된 지면만 사후 관측에 연결하고 이미 최신인 지면은 재발행하지 않습니다.
            </p>
          </div>
          <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-5 space-y-2">
            <div className="text-xs font-bold text-sky-800">
              현장 사례 2 · 글로벌 K-Food 비브랜드 탐색
            </div>
            <h2 className="text-sm font-bold text-slate-900">
              &quot;수입자가 로트 규격을 확인하는 방법&quot; (대상 미지정 조사 후보)
            </h2>
            <p className="text-xs text-slate-700 leading-relaxed">
              등록된 소유 URL이 없는 단계에서는 조사 후보로만 보존하며 자사 인용 지표는
              해당 없음(not_applicable)으로 표기합니다.
            </p>
          </div>
        </section>

        {/* 접수·실행 원장 목록 */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            프로브 접수·실행 원장 (최근 50건)
          </h2>
          {loading ? (
            <p className="text-sm text-slate-500">불러오는 중...</p>
          ) : jobs.length === 0 ? (
            <p className="text-sm text-slate-500">접수된 서비스 프로브가 없습니다.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-slate-200 text-slate-500">
                    <th className="py-2 pr-3">Probe ID</th>
                    <th className="py-2 pr-3">대상</th>
                    <th className="py-2 pr-3">내부 상태</th>
                    <th className="py-2 pr-3">문항수</th>
                    <th className="py-2 pr-3">미완료 사유</th>
                    <th className="py-2 pr-3">후속 결정 / 재검토일</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {jobs.map((j) => (
                    <tr key={j.probe_id} className="hover:bg-slate-50">
                      <td className="py-2.5 pr-3 font-mono text-slate-800">
                        {j.probe_id}
                      </td>
                      <td className="py-2.5 pr-3">
                        {j.target_type}:{j.target_ref}
                      </td>
                      <td className="py-2.5 pr-3 font-semibold">{j.internal_state}</td>
                      <td className="py-2.5 pr-3">{j.resolved_queries_count}</td>
                      <td className="py-2.5 pr-3 text-slate-600">
                        {j.incomplete_reasons?.length > 0
                          ? j.incomplete_reasons.map((r) => r.reason).join(', ')
                          : '—'}
                      </td>
                      <td className="py-2.5 pr-3">
                        {j.triage_action
                          ? `${TRIAGE_LABELS[j.triage_action] ?? j.triage_action} (${j.triage_owner ?? '-'}) · ${j.next_review_at?.slice(0, 10) ?? '-'}`
                          : '미지정'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 편집회의 후속 결정 등록 */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
          <h2 className="text-base font-bold text-slate-900">
            후속 행동 결정 및 재검토일 기록 (K08-B)
          </h2>
          <form onSubmit={handleSaveTriage} className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">대상 Probe ID</span>
              <input
                value={selectedProbeId}
                onChange={(e) => setSelectedProbeId(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
                placeholder="prb_..."
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">후속 조치</span>
              <select
                value={triageAction}
                onChange={(e) => setTriageAction(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              >
                <option value="verify_source">원천 확인</option>
                <option value="update_existing_answer">기존 답 갱신</option>
                <option value="reobserve_model">모델 재관측</option>
                <option value="hold">보류</option>
              </select>
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">담당자</span>
              <input
                value={triageOwner}
                onChange={(e) => setTriageOwner(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
              />
            </label>
            <label className="space-y-1">
              <span className="font-semibold text-slate-700">다음 재검토일 (ISO)</span>
              <input
                value={nextReviewAt}
                onChange={(e) => setNextReviewAt(e.target.value)}
                required
                className="w-full rounded-lg border border-slate-300 px-3 py-2 font-mono"
              />
            </label>
            <label className="space-y-1 sm:col-span-2">
              <span className="font-semibold text-slate-700">판단 근거</span>
              <textarea
                value={triageNote}
                onChange={(e) => setTriageNote(e.target.value)}
                required
                rows={2}
                className="w-full rounded-lg border border-slate-300 px-3 py-2"
                placeholder="확인된 원문 조건, 누락 근거, 재조회 지면 등을 기록하세요."
              />
            </label>
            <div className="sm:col-span-2 flex items-center gap-3">
              <button
                type="submit"
                className="rounded-lg bg-slate-900 px-4 py-2 font-bold text-white hover:bg-slate-800"
              >
                결정 기록 저장
              </button>
              {saveMessage && <span className="text-slate-700">{saveMessage}</span>}
            </div>
          </form>
        </section>

        {/* 비브랜드 주제 탐색 목록 */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <h2 className="text-base font-bold text-slate-900">
            비브랜드 주제 탐색 현황 (`topic_exploration`)
          </h2>
          {explorations.length === 0 ? (
            <p className="text-xs text-slate-500">접수된 비브랜드 주제 탐색 요청이 없습니다.</p>
          ) : (
            <ul className="divide-y divide-slate-100 text-xs">
              {explorations.map((ex) => (
                <li key={ex.exploration_id} className="py-2 flex items-center justify-between">
                  <span>
                    <strong className="font-mono">{ex.exploration_id}</strong> · {ex.topic_domain} (
                    {ex.prereg_id})
                  </span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 font-semibold text-slate-700">
                    {ex.status} · 자사인용: {ex.self_citation_applicability}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
    </>
  );
}
