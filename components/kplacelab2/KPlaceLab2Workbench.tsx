'use client';

// components/kplacelab2/KPlaceLab2Workbench.tsx
// KPlaceLab 2.0 8대 운영·검수·납품 화면 (03_OPERATIONS.md)
// - 390px / 1440px 반응형, 키보드 전용 내비게이션(role=tablist, ArrowLeft/Right), KO/EN/JA 다국어
// - URL 쿼리(?tab=&lang=&study=) 동기화로 새로고침·브라우저 뒤로 가기 상태 유지
// - 실측과 시연(synthetic) 완전 분리, 빈 셀 예시 채움 금지, 세션 만료/느린 응답 처리

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import {
  ArrowLeft,
  AlertTriangle,
  CheckCircle2,
  Database,
  Play,
  ShieldCheck,
  FileDown,
  RefreshCw,
  FlaskConical,
} from 'lucide-react';
import { UI_I18N, type UiLang, type WorkbenchTabId } from '@/lib/kplacelab2/ui-i18n';
import type { Kpl2StoredStudy } from '@/lib/kplacelab2/store';

const TAB_ORDER: readonly WorkbenchTabId[] = [
  'projects',
  'atlas',
  'design',
  'runs',
  'evidence',
  'analysis',
  'publish',
  'remeasure',
];

const SAMPLE_QUESTIONS_CSV = `parcel,scene,family,stratum,lang,market,variant,purpose,question,origin,eligible_live
A,demo,sample-A,demo,ko,fixed,a,development,K팝을 처음 듣는 친구에게 그룹 세 팀을 추천해 줘.,synthetic,false
A,demo,sample-A,demo,en,fixed,a,development,Recommend three groups to a friend new to K-pop.,synthetic,false
A,demo,sample-A,demo,ja,fixed,a,development,K-POPを初めて聴く友人に3組のグループを薦めてください。,synthetic,false`;

export function KPlaceLab2Workbench() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const initialTab = (searchParams.get('tab') as WorkbenchTabId) || 'projects';
  const initialLang = (searchParams.get('lang') as UiLang) || 'ko';
  const initialStudyId = searchParams.get('study') || '';

  const [activeTab, setActiveTab] = useState<WorkbenchTabId>(
    TAB_ORDER.includes(initialTab) ? initialTab : 'projects'
  );
  const [lang, setLang] = useState<UiLang>(
    initialLang in UI_I18N ? initialLang : 'ko'
  );
  const [studies, setStudies] = useState<Array<Record<string, unknown>>>([]);
  const [selectedStudyId, setSelectedStudyId] = useState<string>(initialStudyId);
  const [activeStudy, setActiveStudy] = useState<Kpl2StoredStudy | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [authStatus, setAuthStatus] = useState<'ok' | 'unauthenticated' | 'error'>('ok');
  const [bannerMessage, setBannerMessage] = useState<string | null>(null);

  // 폼 상태
  const [newTitle, setNewTitle] = useState('K-STAR 한영 비교 예비 연구');
  const [newVertical, setNewVertical] = useState<'A_STAR' | 'B_BEAUTY' | 'C_PLACE' | 'M_MEDICAL'>('A_STAR');
  const [newAudience, setNewAudience] = useState<'public' | 'client' | 'audit' | 'medical_private'>('audit');
  const [newOrigin, setNewOrigin] = useState<'live' | 'replay' | 'synthetic'>('replay');
  const [newBudget, setNewBudget] = useState('10');
  const [csvText, setCsvText] = useState(SAMPLE_QUESTIONS_CSV);
  const [selectedCellDrilldown, setSelectedCellDrilldown] = useState<string | null>(null);
  const [lastExportJson, setLastExportJson] = useState<string | null>(null);
  const [syntheticDemoMode, setSyntheticDemoMode] = useState<boolean>(false);

  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const t = UI_I18N[lang];

  // 브라우저 뒤로 가기/앞으로 가기 동기화
  useEffect(() => {
    const urlTab = searchParams.get('tab') as WorkbenchTabId;
    const urlLang = searchParams.get('lang') as UiLang;
    const urlStudy = searchParams.get('study') || '';
    if (urlTab && TAB_ORDER.includes(urlTab)) setActiveTab(urlTab);
    if (urlLang && urlLang in UI_I18N) setLang(urlLang);
    if (urlStudy !== selectedStudyId) setSelectedStudyId(urlStudy);
  }, [searchParams, selectedStudyId]);

  const syncUrlParams = useCallback(
    (next: { tab?: WorkbenchTabId; lang?: UiLang; study?: string }) => {
      const sp = new URLSearchParams(searchParams.toString());
      if (next.tab) sp.set('tab', next.tab);
      if (next.lang) sp.set('lang', next.lang);
      if (next.study !== undefined) {
        if (next.study) sp.set('study', next.study);
        else sp.delete('study');
      }
      router.replace(`${pathname}?${sp.toString()}`, { scroll: false });
    },
    [pathname, router, searchParams]
  );

  const handleTabChange = (tab: WorkbenchTabId) => {
    setActiveTab(tab);
    syncUrlParams({ tab });
  };

  const handleLangChange = (nextLang: UiLang) => {
    setLang(nextLang);
    syncUrlParams({ lang: nextLang });
  };

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, idx: number) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      const nextIdx = (idx + 1) % TAB_ORDER.length;
      handleTabChange(TAB_ORDER[nextIdx]);
      tabRefs.current[nextIdx]?.focus();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      const prevIdx = (idx - 1 + TAB_ORDER.length) % TAB_ORDER.length;
      handleTabChange(TAB_ORDER[prevIdx]);
      tabRefs.current[prevIdx]?.focus();
    }
  };

  const fetchStudies = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/kbrandlab/v2/studies');
      if (res.status === 401 || res.status === 403 || res.status === 503) {
        setAuthStatus('unauthenticated');
        return;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const json = await res.json();
      setAuthStatus('ok');
      setStudies(Array.isArray(json.studies) ? json.studies : []);
    } catch {
      setAuthStatus('error');
    } finally {
      setLoading(false);
    }
  }, []);

  const fetchStudyDetail = useCallback(async (id: string) => {
    if (!id) {
      setActiveStudy(null);
      return;
    }
    setLoading(true);
    try {
      const res = await fetch(`/api/kbrandlab/v2/studies/${encodeURIComponent(id)}`);
      if (res.status === 401 || res.status === 403) {
        setAuthStatus('unauthenticated');
        return;
      }
      const json = await res.json();
      if (json.ok && json.study) {
        setActiveStudy(json.study);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchStudies();
  }, [fetchStudies]);

  useEffect(() => {
    if (selectedStudyId) {
      fetchStudyDetail(selectedStudyId);
    }
  }, [selectedStudyId, fetchStudyDetail]);

  const latestVersion = activeStudy?.versions?.[activeStudy.versions.length - 1] ?? null;
  const latestRun = activeStudy?.runs?.[activeStudy.runs.length - 1] ?? null;
  const latestSnapshot = activeStudy?.snapshots?.[activeStudy.snapshots.length - 1] ?? null;

  const langCounts = useMemo(() => {
    const counts: Record<string, number> = { ko: 0, en: 0, ja: 0, 'zh-Hans': 0 };
    for (const q of activeStudy?.questions ?? []) {
      counts[q.lang] = (counts[q.lang] ?? 0) + 1;
    }
    return counts;
  }, [activeStudy]);

  const apiMutate = async (url: string, payload: unknown, headers?: Record<string, string>) => {
    setLoading(true);
    setBannerMessage(null);
    try {
      const res = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(headers ?? {}) },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (res.status === 401 || res.status === 403) {
        setBannerMessage(`[차단 ${res.status}] ${json.error ?? t.notices.sessionExpired}`);
        return null;
      }
      if (!res.ok) {
        setBannerMessage(`[오류 ${res.status}] ${json.error ?? '요청 처리 실패'}`);
        return null;
      }
      return json;
    } finally {
      setLoading(false);
    }
  };

  const handleCreateStudy = async () => {
    const json = await apiMutate('/api/kbrandlab/v2/studies', {
      title: newTitle,
      vertical: newVertical,
      audience: newVertical === 'M_MEDICAL' ? 'medical_private' : newAudience,
      origin: newOrigin,
      budgetLimitUsd: Number(newBudget),
      questionsCsv: csvText,
    });
    if (json?.study?.studyId) {
      setSelectedStudyId(json.study.studyId);
      setActiveStudy(json.study);
      syncUrlParams({ study: json.study.studyId, tab: 'atlas' });
      setActiveTab('atlas');
      fetchStudies();
    }
  };

  const handleFreeze = async () => {
    if (!activeStudy) return;
    const json = await apiMutate(`/api/kbrandlab/v2/studies/${activeStudy.studyId}/freeze`, {
      questionsCsv: csvText,
      services: [{ surface: 'api_websearch', model: 'mock-replay' }],
      repeats: 1,
    });
    if (json?.planSHA) {
      setBannerMessage(`동결 완료: r${json.revision} · planSHA=${json.planSHA.slice(0, 12)}…`);
      fetchStudyDetail(activeStudy.studyId);
    }
  };

  const handleRunAction = async (action: 'enqueue' | 'execute_offline_replay' | 'resume' | 'cancel') => {
    if (!activeStudy || !latestVersion) return;
    const idem = `ui-${activeStudy.studyId}-r${latestVersion.revision}-${action === 'enqueue' ? 'q1' : Date.now()}`;
    const json = await apiMutate(
      `/api/kbrandlab/v2/studies/${activeStudy.studyId}/runs`,
      {
        planSHA: latestVersion.planSHA,
        action,
        runId: latestRun?.runId,
      },
      { 'Idempotency-Key': idem }
    );
    if (json?.runId) {
      setBannerMessage(`실행 상태: ${json.state} (valid=${json.summary?.valid ?? 0}/${json.summary?.planned ?? 0})`);
      fetchStudyDetail(activeStudy.studyId);
    }
  };

  const handleReviewSubmit = async (
    itemKey: string,
    role: 'rater_1' | 'rater_2' | 'adjudicator',
    outcome: 'pass' | 'fail' | 'pending'
  ) => {
    if (!activeStudy) return;
    const json = await apiMutate(`/api/kbrandlab/v2/studies/${activeStudy.studyId}/review`, {
      itemKey,
      role,
      outcome,
      rationale: `${role} UI 검수 판정`,
      reviewRef: role === 'adjudicator' ? `ADJ-${Date.now()}` : undefined,
    });
    if (json?.ok) {
      setBannerMessage(`판독 저장 완료 (${role}: ${outcome})`);
      fetchStudyDetail(activeStudy.studyId);
    }
  };

  const handleSealAndExport = async (exportAudience: 'public' | 'client' | 'audit') => {
    if (!activeStudy) return;
    const json = await apiMutate(`/api/kbrandlab/v2/studies/${activeStudy.studyId}/exports`, {
      exportAudience,
    });
    if (json?.export) {
      setLastExportJson(JSON.stringify(json.export.payload, null, 2));
      setBannerMessage(`내보내기 생성 완료 (${exportAudience})`);
      fetchStudyDetail(activeStudy.studyId);
    }
  };

  const handleCloneRegion = async () => {
    if (!activeStudy) return;
    const json = await apiMutate(`/api/kbrandlab/v2/studies/${activeStudy.studyId}/remeasure`, {
      mode: 'clone_region',
      targetRegion: 'BUSAN_NEW',
    });
    if (json?.cloned) {
      setBannerMessage(
        `복제 완료(${json.cloned.studyId}): 관측 ${json.cloned.observationsCount}건 · 상태 ${json.cloned.decision}`
      );
    }
  };

  const nextActionLabel = !activeStudy
    ? '프로젝트 생성 또는 선택'
    : !latestVersion
      ? '질문 검수 후 계획 동결'
      : !latestRun
        ? '202 실행 접수'
        : activeStudy.reviewItems.some((i) => i.finalStatus !== 'resolved')
          ? '블라인드 판독 완료'
          : !latestSnapshot
            ? '스냅샷 봉인·감사본 검산'
            : '재측정 또는 지역 복제';

  return (
    <div className="min-h-screen bg-[#f8f7f4] text-slate-900 py-6 px-3 sm:px-6 lg:px-8">
      <div className="max-w-7xl mx-auto space-y-5">
        {/* 상단 네비게이션 및 KO/EN/JA 언어 전환 */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/kbrandlab"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-600 hover:text-slate-900 focus:outline-none focus:ring-2 focus:ring-slate-900 rounded"
            >
              <ArrowLeft className="w-4 h-4" /> K-Brand Lab
            </Link>
            <button
              type="button"
              onClick={() => setSyntheticDemoMode((v) => !v)}
              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border flex items-center gap-1 ${
                syntheticDemoMode
                  ? 'bg-amber-600 text-white border-amber-600'
                  : 'bg-white text-amber-800 border-amber-300'
              }`}
            >
              <FlaskConical className="w-3 h-3" /> {t.buttons.loadDemo}
            </button>
          </div>

          <div className="flex items-center gap-1.5" role="group" aria-label="UI Language">
            {(['ko', 'en', 'ja'] as const).map((code) => (
              <button
                key={code}
                type="button"
                onClick={() => handleLangChange(code)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold border focus:outline-none focus:ring-2 focus:ring-slate-900 ${
                  lang === code
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {code.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {/* 시연/실측 분리 및 상시 상태 바 (03_OPERATIONS.md) */}
        <div
          className={`rounded-2xl p-4 border-2 text-xs space-y-2 ${
            syntheticDemoMode || activeStudy?.origin === 'synthetic'
              ? 'bg-amber-50 border-amber-400 text-amber-950'
              : 'bg-slate-900 border-slate-800 text-white'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-base sm:text-lg font-black break-words">{t.appTitle}</h1>
            <span className="font-mono text-[11px] px-2 py-0.5 rounded bg-black/15">
              {syntheticDemoMode || activeStudy?.origin === 'synthetic'
                ? t.dataOriginBannerSynthetic
                : activeStudy && (latestRun?.attempts?.length ?? 0) > 0
                  ? `ORIGIN=${activeStudy.origin.toUpperCase()} · VALID=${latestRun?.slots.filter((s) => s.adoptedAttemptNo !== null).length ?? 0}`
                  : t.dataOriginBannerLiveZero}
            </span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 pt-2 border-t border-white/15 text-[11px]">
            <div className="min-w-0">
              <span className="opacity-70 block">{t.statusHeader.studyId}</span>
              <strong className="truncate block">{activeStudy?.studyId ?? '—'}</strong>
            </div>
            <div>
              <span className="opacity-70 block">{t.statusHeader.revision}</span>
              <strong>{latestVersion ? `r${latestVersion.revision}` : 'r0'}</strong>
            </div>
            <div>
              <span className="opacity-70 block">{t.statusHeader.origin}</span>
              <strong>{syntheticDemoMode ? 'SYNTHETIC' : activeStudy?.origin?.toUpperCase() ?? 'LIVE (0)'}</strong>
            </div>
            <div className="min-w-0">
              <span className="opacity-70 block">{t.statusHeader.updatedAt}</span>
              <strong className="truncate block">{activeStudy?.updatedAt?.slice(0, 19) ?? '—'}</strong>
            </div>
            <div className="min-w-0">
              <span className="opacity-70 block">{t.statusHeader.owner}</span>
              <strong className="truncate block">{activeStudy?.ownerId ?? '—'}</strong>
            </div>
            <div className="min-w-0">
              <span className="opacity-70 block">{t.statusHeader.nextAction}</span>
              <strong className="truncate block">{nextActionLabel}</strong>
            </div>
          </div>
        </div>

        {/* 세션 만료 / 알림 배너 */}
        {authStatus !== 'ok' && (
          <div className="bg-rose-50 border border-rose-300 rounded-2xl p-3 text-xs text-rose-900 flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>{t.notices.sessionExpired}</span>
          </div>
        )}
        {bannerMessage && (
          <div className="bg-blue-50 border border-blue-200 rounded-2xl p-3 text-xs text-blue-900 flex items-center justify-between gap-2">
            <span className="break-all">{bannerMessage}</span>
            <button type="button" onClick={() => setBannerMessage(null)} className="font-bold underline shrink-0">
              닫기
            </button>
          </div>
        )}

        {/* 8개 화면 탭 (390px 스크롤 대응 + 키보드 ArrowLeft/Right) */}
        <div
          role="tablist"
          aria-label="KPlaceLab 2.0 Operations Screens"
          className="flex gap-1.5 overflow-x-auto pb-2"
        >
          {TAB_ORDER.map((tab, idx) => {
            const selected = activeTab === tab;
            return (
              <button
                key={tab}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                role="tab"
                id={`tab-${tab}`}
                aria-selected={selected}
                aria-controls={`panel-${tab}`}
                tabIndex={selected ? 0 : -1}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                onClick={() => handleTabChange(tab)}
                className={`shrink-0 px-3 py-2 rounded-xl text-xs font-bold border transition-colors focus:outline-none focus:ring-2 focus:ring-slate-900 ${
                  selected
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                }`}
              >
                {t.tabs[tab]}
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-slate-500">{t.notices.keyboardHint}</p>

        {/* 메인 패널 */}
        <div
          role="tabpanel"
          id={`panel-${activeTab}`}
          aria-labelledby={`tab-${activeTab}`}
          className="bg-white rounded-3xl p-4 sm:p-6 border border-slate-200 shadow-sm space-y-5"
        >
          {loading && (
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> 원장 동기화 중...
            </div>
          )}

          {/* 1. 프로젝트 */}
          {activeTab === 'projects' && (
            <div className="space-y-5">
              <h2 className="text-base font-black">{t.tabs.projects}</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <label className="space-y-1">
                  <span className="font-bold text-slate-600">연구 제목</span>
                  <input
                    type="text"
                    value={newTitle}
                    onChange={(e) => setNewTitle(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-600">업종</span>
                  <select
                    value={newVertical}
                    onChange={(e) => setNewVertical(e.target.value as typeof newVertical)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300"
                  >
                    <option value="A_STAR">A · K-STAR (디스패치 12종)</option>
                    <option value="B_BEAUTY">B · K-BEAUTY (3카테고리 6지표)</option>
                    <option value="C_PLACE">C · 제주 사계 K-PLACE (6지표·일정)</option>
                    <option value="M_MEDICAL">M · 의료 비공개 검수 전용</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-600">수신자(Audience)</span>
                  <select
                    value={newVertical === 'M_MEDICAL' ? 'medical_private' : newAudience}
                    onChange={(e) => setNewAudience(e.target.value as typeof newAudience)}
                    disabled={newVertical === 'M_MEDICAL'}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 disabled:bg-slate-100"
                  >
                    <option value="audit">audit (감사용)</option>
                    <option value="client">client (고객 납품)</option>
                    <option value="public">public (공개)</option>
                    <option value="medical_private">medical_private (의료 비공개)</option>
                  </select>
                </label>
                <label className="space-y-1">
                  <span className="font-bold text-slate-600">예산 상한 (USD) & 원천</span>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      value={newBudget}
                      onChange={(e) => setNewBudget(e.target.value)}
                      className="w-1/2 px-3 py-2 rounded-xl border border-slate-300"
                    />
                    <select
                      value={newOrigin}
                      onChange={(e) => setNewOrigin(e.target.value as typeof newOrigin)}
                      className="w-1/2 px-2 py-2 rounded-xl border border-slate-300"
                    >
                      <option value="replay">replay (오프라인)</option>
                      <option value="live">live (승인필요)</option>
                      <option value="synthetic">synthetic (시연)</option>
                    </select>
                  </div>
                </label>
              </div>
              {newVertical === 'M_MEDICAL' && (
                <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-xl p-2.5">
                  {t.notices.medicalPrivateOnly}
                </p>
              )}
              <button
                type="button"
                onClick={handleCreateStudy}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold hover:bg-slate-800"
              >
                {t.buttons.createStudy}
              </button>

              <div className="border-t border-slate-100 pt-4 space-y-2">
                <h3 className="text-xs font-bold text-slate-500">워크스페이스 내 연구 목록 ({studies.length}건)</h3>
                {studies.length === 0 ? (
                  <p className="text-xs text-slate-400">{t.notices.unmeasuredEmpty}</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    {studies.map((s) => (
                      <button
                        key={String(s.studyId)}
                        type="button"
                        onClick={() => {
                          setSelectedStudyId(String(s.studyId));
                          syncUrlParams({ study: String(s.studyId) });
                        }}
                        className={`text-left p-3 rounded-xl border text-xs ${
                          selectedStudyId === String(s.studyId)
                            ? 'border-slate-900 bg-slate-50'
                            : 'border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="font-bold break-words">{String(s.title)}</div>
                        <div className="text-slate-500 mt-1">
                          {String(s.studyId)} · {String(s.vertical)} · {String(s.origin)} · {String(s.latestState)}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* 2. 질문 아틀라스 */}
          {activeTab === 'atlas' && (
            <div className="space-y-4">
              <h2 className="text-base font-black">{t.tabs.atlas}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                {(['ko', 'en', 'ja', 'zh-Hans'] as const).map((lc) => (
                  <div key={lc} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <span className="text-slate-500 block">{lc}</span>
                    <strong className="text-base">{langCounts[lc] ?? 0}</strong>
                  </div>
                ))}
              </div>
              <textarea
                rows={6}
                aria-label="Questions CSV Input"
                value={csvText}
                onChange={(e) => setCsvText(e.target.value)}
                className="w-full rounded-xl border border-slate-300 p-3 font-mono text-xs"
              />
              <button
                type="button"
                onClick={handleFreeze}
                disabled={!activeStudy}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold disabled:opacity-40"
              >
                {t.buttons.importCsv} &amp; {t.buttons.freezePlan}
              </button>
            </div>
          )}

          {/* 3. 조사 설계 */}
          {activeTab === 'design' && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-black">{t.tabs.design}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">독립 질문군 수</span>
                  <strong className="text-lg">
                    {new Set((activeStudy?.questions ?? []).map((q) => q.family)).size}
                  </strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">예상 슬롯 호출 수</span>
                  <strong className="text-lg">{latestVersion?.input.slots.length ?? 0}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">예산 상한</span>
                  <strong className="text-lg">${activeStudy?.budgetLimitUsd ?? 0}</strong>
                </div>
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <span className="text-slate-500 block">동결 해시 (planSHA)</span>
                  <strong className="font-mono break-all">
                    {latestVersion?.planSHA?.slice(0, 16) ?? '미동결'}
                  </strong>
                </div>
              </div>
              <button
                type="button"
                onClick={handleFreeze}
                disabled={!activeStudy}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-40"
              >
                {t.buttons.freezePlan}
              </button>
            </div>
          )}

          {/* 4. 실행 */}
          {activeTab === 'runs' && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-black">{t.tabs.runs}</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleRunAction('enqueue')}
                  disabled={!latestVersion}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-40 flex items-center gap-1"
                >
                  <Play className="w-3.5 h-3.5" /> {t.buttons.enqueueRun}
                </button>
                <button
                  type="button"
                  onClick={() => handleRunAction('execute_offline_replay')}
                  disabled={!latestVersion || activeStudy?.origin === 'live'}
                  className="px-4 py-2 rounded-xl bg-blue-600 text-white font-bold disabled:opacity-40"
                >
                  {t.buttons.executeOfflineReplay}
                </button>
                <button
                  type="button"
                  onClick={() => handleRunAction('resume')}
                  disabled={!latestRun}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold disabled:opacity-40"
                >
                  {t.buttons.resumeFailed}
                </button>
                <button
                  type="button"
                  onClick={() => handleRunAction('cancel')}
                  disabled={!latestRun}
                  className="px-4 py-2 rounded-xl border border-rose-300 text-rose-700 font-bold disabled:opacity-40"
                >
                  {t.buttons.cancelRun}
                </button>
              </div>
              {latestRun ? (
                <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2">
                  <div>
                    <strong>Run ID:</strong> {latestRun.runId} · <strong>상태:</strong> {latestRun.state} ·{' '}
                    <strong>확정비:</strong> ${latestRun.budget.settledUsd} · <strong>예약비:</strong> ${latestRun.budget.reservedUsd}
                  </div>
                  <div>
                    계획 {latestRun.slots.length} / 유효{' '}
                    {latestRun.slots.filter((s) => s.adoptedAttemptNo !== null).length} / 실패{' '}
                    {latestRun.slots.filter((s) => s.status === 'failed').length} / 미시도{' '}
                    {latestRun.slots.filter((s) => s.status === 'unattempted' || s.status === 'cancelled').length}
                  </div>
                </div>
              ) : (
                <p className="text-slate-400">{t.notices.unmeasuredEmpty}</p>
              )}
            </div>
          )}

          {/* 5. 근거·판독 */}
          {activeTab === 'evidence' && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-black">{t.tabs.evidence}</h2>
              {(activeStudy?.reviewItems ?? []).length === 0 ? (
                <p className="text-slate-400">{t.notices.unmeasuredEmpty}</p>
              ) : (
                <div className="space-y-3">
                  {activeStudy!.reviewItems.map((item) => (
                    <div key={item.itemKey} className="p-4 rounded-2xl border border-slate-200 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <strong className="break-all">{item.itemKey}</strong>
                        <span className="px-2 py-0.5 rounded bg-slate-100 font-bold">
                          {item.finalStatus} ({item.finalOutcome})
                        </span>
                      </div>
                      <p className="text-slate-600 break-words">근거 구간(마스킹): {item.evidenceSpan}</p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => handleReviewSubmit(item.itemKey, 'rater_1', 'pass')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white font-bold"
                        >
                          {t.buttons.submitRater1} (PASS)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewSubmit(item.itemKey, 'rater_2', 'pass')}
                          className="px-3 py-1.5 rounded-lg bg-blue-600 text-white font-bold"
                        >
                          {t.buttons.submitRater2} (PASS)
                        </button>
                        <button
                          type="button"
                          onClick={() => handleReviewSubmit(item.itemKey, 'adjudicator', 'pass')}
                          className="px-3 py-1.5 rounded-lg bg-purple-600 text-white font-bold"
                        >
                          {t.buttons.adjudicate}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. 분석·역추적 */}
          {activeTab === 'analysis' && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-black">{t.tabs.analysis}</h2>
              {!latestSnapshot ? (
                <p className="text-slate-400">{t.notices.unmeasuredEmpty}</p>
              ) : (
                <div className="space-y-3">
                  {latestSnapshot.packets.map((pkt) => (
                    <button
                      key={`${pkt.metric}:${pkt.cell}`}
                      type="button"
                      onClick={() => setSelectedCellDrilldown(`${pkt.metric}::${pkt.cell}`)}
                      className="w-full text-left p-4 rounded-2xl border border-slate-200 hover:bg-slate-50 space-y-1"
                    >
                      <div className="flex items-center justify-between">
                        <strong>
                          {pkt.metric} · {pkt.cell}
                        </strong>
                        <span className="font-mono font-bold">
                          {pkt.estimate === null ? 'null' : pkt.estimate} ({pkt.decision})
                        </span>
                      </div>
                      <p className="text-slate-500">
                        표본 planned={pkt.planned}, valid={pkt.valid}, 추정량={latestSnapshot.estimator}, 주의={pkt.reasons.join(', ')}
                      </p>
                    </button>
                  ))}
                  {selectedCellDrilldown && (
                    <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-1">
                      <strong>역추적 연결 증거 ({selectedCellDrilldown}):</strong>
                      <div className="font-mono break-all text-slate-600">
                        {latestSnapshot.publicEvidenceRefs.join(' | ') || '없음'}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 7. 발행·내보내기 */}
          {activeTab === 'publish' && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-black">{t.tabs.publish}</h2>
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-950">
                {t.notices.holdWarning}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleSealAndExport('audit')}
                  disabled={!latestVersion}
                  className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-40 flex items-center gap-1"
                >
                  <ShieldCheck className="w-3.5 h-3.5" /> 감사용(Audit) 봉인·내보내기
                </button>
                <button
                  type="button"
                  onClick={() => handleSealAndExport('client')}
                  disabled={!latestVersion}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold disabled:opacity-40 flex items-center gap-1"
                >
                  <FileDown className="w-3.5 h-3.5" /> 고객용(Client) 내보내기 시험
                </button>
                <button
                  type="button"
                  onClick={() => handleSealAndExport('public')}
                  disabled={!latestVersion}
                  className="px-4 py-2 rounded-xl border border-slate-300 font-bold disabled:opacity-40 flex items-center gap-1"
                >
                  <Database className="w-3.5 h-3.5" /> 공개본(Public) 내보내기 시험
                </button>
              </div>
              {lastExportJson && (
                <pre className="p-3 rounded-xl bg-slate-950 text-emerald-300 text-[11px] overflow-x-auto">
                  {lastExportJson}
                </pre>
              )}
            </div>
          )}

          {/* 8. 재측정·복제 */}
          {activeTab === 'remeasure' && (
            <div className="space-y-4 text-xs">
              <h2 className="text-base font-black">{t.tabs.remeasure}</h2>
              <p className="text-slate-600">
                제주 기준값을 타 지역 실측값으로 복제하지 않으며, 복제 시 관측 0건·HOLD 상태로 생성됩니다 (P10 · QA-45).
              </p>
              <button
                type="button"
                onClick={handleCloneRegion}
                disabled={!activeStudy}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white font-bold disabled:opacity-40 flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" /> {t.buttons.cloneRegion}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
