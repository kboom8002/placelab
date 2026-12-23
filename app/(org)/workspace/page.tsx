'use client';

// app/(org)/workspace/page.tsx
// MAPS 고객사 워크스페이스 (/workspace)
// 근거: ADR-0026, FR-98 ~ FR-102, MAPS-INV-02, MAPS-INV-03, MAPS-INV-04, MAPS-INV-07, MAPS-INV-08, MAPS-INV-09, MAPS-INV-11, MAPS-INV-16, MAPS-INV-20

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  appendFactVersionRevision,
  buildMapsWorkspaceSnapshot,
  MAPS_BIAS_LENS_META,
  MAPS_GAP_META,
  MAPS_STAGE_PRESCRIPTION_META,
  MAPS_VERDICT_META,
  type MapsConfirmLevel,
  type MapsDiagnosisBasis,
  type MapsFactVersion,
} from '@/lib/maps/core';
import {
  ANSWERRAY_UI_COPY,
  ARAY_LENS1_METHOD_VERSION,
  generateP2RobotsArtifact,
  generateP4FactsArtifact,
  type ArtifactLedgerFact,
} from '@/lib/maps/signals';

interface WorkspaceSignalRow {
  signal_id: string;
  target_url: string;
  collected_at: string;
  robots_search_index?: string | null;
  robots_user_fetch?: string | null;
  robots_training?: string | null;
  robots_undetermined_reason?: string | null;
  undetermined_reason?: string | null;
  readable_char_count?: number | null;
  metrics?: { readable_char_count?: number | null } | null;
  jsonld_blocks_count?: number | null;
  jsonld_present?: boolean | null;
  jsonld_types?: string[];
  has_noindex?: boolean | null;
  noindex?: boolean | null;
}

interface ServerArtifactRecord {
  prescriptionCode: string;
  content: string;
  artifactHash: string;
}

function mapDbFactRowToVersion(row: Record<string, unknown>, fallbackTenantId: string): MapsFactVersion {
  const rawValueNorm = row.value_norm;
  let normalizedValue: MapsFactVersion['valueNorm'] = '';
  if (
    typeof rawValueNorm === 'string' ||
    typeof rawValueNorm === 'number' ||
    typeof rawValueNorm === 'boolean'
  ) {
    normalizedValue = rawValueNorm;
  } else if (
    rawValueNorm &&
    typeof rawValueNorm === 'object' &&
    'value' in (rawValueNorm as Record<string, unknown>)
  ) {
    const inner = (rawValueNorm as Record<string, unknown>).value;
    normalizedValue =
      typeof inner === 'string' || typeof inner === 'number' || typeof inner === 'boolean'
        ? inner
        : String(row.value_raw ?? '');
  } else {
    normalizedValue = String(row.value_raw ?? '');
  }

  return {
    factVersionId: String(row.fact_version_id),
    tenantId: String(row.tenant_id ?? fallbackTenantId),
    entityId: String(row.entity_id ?? ''),
    propKey: String(row.prop_key ?? ''),
    valueNorm: normalizedValue,
    valueRaw: String(row.value_raw ?? ''),
    unit: row.unit ? String(row.unit) : undefined,
    qualifiers: (row.qualifiers as Record<string, string>) ?? {},
    validFrom: row.valid_from ? new Date(String(row.valid_from)).toISOString() : new Date().toISOString(),
    validTo: row.valid_to ? new Date(String(row.valid_to)).toISOString() : null,
    recordedAt: row.recorded_at ? new Date(String(row.recorded_at)).toISOString() : new Date().toISOString(),
    supersededAt: row.superseded_at ? new Date(String(row.superseded_at)).toISOString() : null,
    sourceUrl: String(row.source_url ?? ''),
    sourceQuote: row.source_quote ? String(row.source_quote) : undefined,
    confirmLevel: (row.confirm_level as MapsConfirmLevel) ?? 'owner_signed',
    confirmedBy: row.confirmed_by ? String(row.confirmed_by) : undefined,
    confirmedAt: row.confirmed_at ? new Date(String(row.confirmed_at)).toISOString() : undefined,
    supersedesFactVersionId: row.supersedes_fact_version_id
      ? String(row.supersedes_fact_version_id)
      : null,
  };
}

export default function MapsClientWorkspacePage() {
  const [selectedTenantId, setSelectedTenantId] = useState('ten-seoulmiso');
  const baseSnapshot = buildMapsWorkspaceSnapshot(selectedTenantId);

  const [ledger, setLedger] = useState<MapsFactVersion[]>([
    ...baseSnapshot.factVersions,
  ]);
  const [editingPropKey, setEditingPropKey] = useState<string | null>(null);
  const [newValueRaw, setNewValueRaw] = useState('75,000원 (2026-11-01 개정 예고)');
  const [newEffectiveFrom, setNewEffectiveFrom] = useState(
    '2026-11-01T00:00:00Z'
  );
  const [savingRevision, setSavingRevision] = useState<boolean>(false);
  const [revisionToast, setRevisionToast] = useState<string | null>(null);
  const [revisionError, setRevisionError] = useState<string | null>(null);
  const [objectionToast, setObjectionToast] = useState<string | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [deployedTaskIds, setDeployedTaskIds] = useState<Record<string, boolean>>({});
  const [deployJobIdsByTask, setDeployJobIdsByTask] = useState<Record<string, string>>({});
  const [verifiedTaskIds, setVerifiedTaskIds] = useState<Record<string, boolean>>({});
  const [verifiedAtByTask, setVerifiedAtByTask] = useState<Record<string, string | null>>({});
  const [serverArtifactsByTask, setServerArtifactsByTask] = useState<
    Record<string, ServerArtifactRecord>
  >({});
  const [interventionIdsByTask, setInterventionIdsByTask] = useState<Record<string, string>>({});
  const [artifactToast, setArtifactToast] = useState<string | null>(null);
  const [artifactError, setArtifactError] = useState<string | null>(null);
  const [dbConnected, setDbConnected] = useState<boolean>(false);
  const [dbFactCount, setDbFactCount] = useState<number>(0);
  const [recentPageSignals, setRecentPageSignals] = useState<WorkspaceSignalRow[]>([]);
  const [liveSignals, setLiveSignals] = useState<WorkspaceSignalRow[]>([]);
  const [signalsLoading, setSignalsLoading] = useState<boolean>(false);
  const [signalsError, setSignalsError] = useState<string | null>(null);

  const refreshWorkspaceData = useCallback(async (tenantId: string, entityId: string) => {
    setSignalsLoading(true);
    setSignalsError(null);
    try {
      const [overviewRes, signalsRes] = await Promise.all([
        fetch(`/api/workspace/overview?tenantId=${encodeURIComponent(tenantId)}`),
        fetch(
          `/api/workspace/signals?tenantId=${encodeURIComponent(tenantId)}&entityId=${encodeURIComponent(entityId)}`
        ),
      ]);

      if (overviewRes.ok) {
        const overviewData = await overviewRes.json();
        setDbConnected(Boolean(overviewData.dbConnected));
        setDbFactCount(Number(overviewData.dbFactCount ?? 0));
        setRecentPageSignals(
          Array.isArray(overviewData.recentPageSignals)
            ? (overviewData.recentPageSignals as WorkspaceSignalRow[])
            : []
        );

        if (Array.isArray(overviewData.dbFacts) && overviewData.dbFacts.length > 0) {
          const dbRows = (overviewData.dbFacts as Array<Record<string, unknown>>).map((row) =>
            mapDbFactRowToVersion(row, tenantId)
          );
          setLedger((prev) => {
            const seen = new Set(prev.map((f) => f.factVersionId));
            const merged = [...prev];
            for (const row of dbRows) {
              if (!seen.has(row.factVersionId)) {
                merged.push(row);
                seen.add(row.factVersionId);
              }
            }
            return merged;
          });
        }
      }

      if (signalsRes.ok) {
        const signalsData = await signalsRes.json();
        setLiveSignals(
          Array.isArray(signalsData.signals)
            ? (signalsData.signals as WorkspaceSignalRow[])
            : []
        );
      } else if (signalsRes.status === 401 || signalsRes.status === 403) {
        const errJson = await signalsRes.json().catch(() => ({}));
        setSignalsError(
          typeof errJson.error === 'string'
            ? errJson.error
            : '페이지 신호 조회 권한이 없습니다.'
        );
      }
    } catch {
      setSignalsError('실DB 연결 확인에 실패했습니다. 시드 미리보기를 유지합니다.');
    } finally {
      setSignalsLoading(false);
    }
  }, []);

  useEffect(() => {
    const snap = buildMapsWorkspaceSnapshot(selectedTenantId);
    setLedger([...snap.factVersions]);
    setEditingPropKey(null);
    setRevisionToast(null);
    setRevisionError(null);
    setArtifactToast(null);
    setArtifactError(null);
    setDeployedTaskIds({});
    setDeployJobIdsByTask({});
    setVerifiedTaskIds({});
    setVerifiedAtByTask({});
    setServerArtifactsByTask({});
    setInterventionIdsByTask({});
    setLiveSignals([]);
    setRecentPageSignals([]);
    void refreshWorkspaceData(selectedTenantId, snap.entity.entityId);
  }, [selectedTenantId, refreshWorkspaceData]);

  const getBasisCopy = (basis: MapsDiagnosisBasis) => {
    switch (basis) {
      case 'observed':
        return ANSWERRAY_UI_COPY['diagnosis.basis.observed'];
      case 'partly_assumed':
        return ANSWERRAY_UI_COPY['diagnosis.basis.partly_assumed'];
      case 'undetermined':
        return ANSWERRAY_UI_COPY['diagnosis.basis.undetermined'];
      case 'seed':
        return ANSWERRAY_UI_COPY['diagnosis.basis.seed'];
    }
  };

  const handleOneClickFactFix = (propKey: string) => {
    setEditingPropKey(propKey);
    setRevisionToast(null);
    setRevisionError(null);
  };

  const handleAppendFactVersion = async () => {
    const targetPrev =
      ledger.find(
        (f) => f.propKey === (editingPropKey ?? 'prop-exam-fee') && f.validTo === null
      ) ?? ledger[1];

    setSavingRevision(true);
    setRevisionError(null);
    setRevisionToast(null);
    try {
      const res = await fetch('/api/workspace/overview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'append_fact_revision',
          tenantId: selectedTenantId,
          entityId: baseSnapshot.entity.entityId,
          propKey: targetPrev.propKey,
          previousFactVersionId: targetPrev.factVersionId,
          newValueNorm: newValueRaw,
          newValueRaw,
          effectiveFromIso: newEffectiveFrom,
          sourceUrl: targetPrev.sourceUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setRevisionError(
          typeof data.error === 'string'
            ? `정본 개정 실패 (${res.status}): ${data.error}`
            : `정본 개정 실패 (${res.status}): 쓰기 권한 또는 입력값을 확인하세요.`
        );
        return;
      }

      const returned = data.latestFact as MapsFactVersion | undefined;
      const updated = appendFactVersionRevision(ledger, {
        newFactVersionId: returned?.factVersionId ?? `fv-rev-${ledger.length + 1}`,
        previousFact: targetPrev,
        newValueNorm: newValueRaw,
        newValueRaw,
        effectiveFromIso: newEffectiveFrom,
        recordedAtIso: returned?.recordedAt ?? new Date().toISOString(),
        sourceUrl: targetPrev.sourceUrl,
        confirmLevel: 'owner_signed',
        confirmedBy: returned?.confirmedBy ?? '담당자',
      });

      setLedger(updated);
      setEditingPropKey(null);
      if (data.persistedToDb) {
        setDbFactCount((prev) => prev + 1);
      }
      setRevisionToast(
        data.persistedToDb
          ? `실DB(maps_fact_versions) Append-Only 저장 완료: 기존 버전(${targetPrev.factVersionId})을 덮어쓰지 않고 새 정본 버전을 추가했습니다(MAPS-INV-03).`
          : `스냅샷 반영 완료 (DB 미연결/시드 테넌트): 기존 버전(${targetPrev.factVersionId})을 보존하고 새 정본 버전을 추가했습니다(MAPS-INV-03).`
      );
    } catch (err) {
      setRevisionError(
        err instanceof Error ? `네트워크 오류: ${err.message}` : '정본 개정 요청 중 오류가 발생했습니다.'
      );
    } finally {
      setSavingRevision(false);
    }
  };

  const handleGenerateServerArtifact = async (
    task: (typeof baseSnapshot.gapTasks)[number],
    matchingFacts: ArtifactLedgerFact[]
  ) => {
    const isP2 = task.prescriptionCode === 'P2_open_robots_sitemap';
    const targetUrl =
      matchingFacts[0]?.source_url ?? `https://${baseSnapshot.tenant.primaryDomain}`;

    setBusyTaskId(task.gapTaskId);
    setArtifactError(null);
    setArtifactToast(null);
    try {
      const res = await fetch('/api/workspace/artifacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: isP2 ? 'generate_p2' : 'generate_p4',
          tenantId: selectedTenantId,
          gapTaskId: task.gapTaskId,
          targetUrl,
          host: baseSnapshot.tenant.primaryDomain,
          robotsSearchIndexVerdict: 'blocked_selective',
          hasCapturedOverrideNote: task.diagnosisNotes.includes(
            's2_declared_block_but_captured'
          ),
          entityName: baseSnapshot.entity.canonicalName,
          facts: matchingFacts,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok || !data.artifact) {
        setArtifactError(
          typeof data.error === 'string'
            ? `실행물 생성 실패 (${res.status}): ${data.error}`
            : `실행물 생성 실패 (${res.status})`
        );
        return;
      }

      const artifact = data.artifact as ServerArtifactRecord;
      setServerArtifactsByTask((prev) => ({
        ...prev,
        [task.gapTaskId]: artifact,
      }));
      if (data.interventionId) {
        setInterventionIdsByTask((prev) => ({
          ...prev,
          [task.gapTaskId]: String(data.interventionId),
        }));
      }
      setArtifactToast(
        `${artifact.prescriptionCode} 서버 실행물 생성·기록 완료 (SHA-256: ${artifact.artifactHash.slice(0, 12)}…${
          data.interventionId ? ` · 개입 ID: ${data.interventionId}` : ''
        })`
      );
    } catch (err) {
      setArtifactError(
        err instanceof Error ? `네트워크 오류: ${err.message}` : '실행물 생성 요청 오류'
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleMarkDeployed = async (
    task: (typeof baseSnapshot.gapTasks)[number],
    targetUrl: string
  ) => {
    setBusyTaskId(task.gapTaskId);
    setArtifactError(null);
    setArtifactToast(null);
    try {
      const res = await fetch('/api/workspace/artifacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'mark_deployed',
          tenantId: selectedTenantId,
          gapTaskId: task.gapTaskId,
          entityId: baseSnapshot.entity.entityId,
          targetUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setArtifactError(
          typeof data.error === 'string'
            ? `배포 표시 실패 (${res.status}): ${data.error}`
            : `배포 표시 실패 (${res.status})`
        );
        return;
      }

      setDeployedTaskIds((prev) => ({ ...prev, [task.gapTaskId]: true }));
      if (data.jobId) {
        setDeployJobIdsByTask((prev) => ({
          ...prev,
          [task.gapTaskId]: String(data.jobId),
        }));
      }
      setVerifiedTaskIds((prev) => ({ ...prev, [task.gapTaskId]: false }));
      setArtifactToast(
        `배포 완료 표시 및 재수집 작업 등록 완료${data.jobId ? ` (Job ID: ${data.jobId})` : ''}`
      );
    } catch (err) {
      setArtifactError(
        err instanceof Error ? `네트워크 오류: ${err.message}` : '배포 표시 요청 오류'
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const handleVerifyDeployment = async (
    task: (typeof baseSnapshot.gapTasks)[number],
    matchingFacts: ArtifactLedgerFact[]
  ) => {
    const interventionId = interventionIdsByTask[task.gapTaskId];
    if (!interventionId) return;

    setBusyTaskId(task.gapTaskId);
    setArtifactError(null);
    setArtifactToast(null);
    try {
      const res = await fetch('/api/workspace/artifacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'verify_deployment',
          tenantId: selectedTenantId,
          interventionId,
          baselineMethodVersion: ARAY_LENS1_METHOD_VERSION,
          targetFactVersionIds: matchingFacts.map((f) => f.fact_version_id),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ok) {
        setArtifactError(
          typeof data.error === 'string'
            ? `배포 검증 실패 (${res.status}): ${data.error}`
            : `배포 검증 실패 (${res.status})`
        );
        return;
      }

      const verified = Boolean(data.verified);
      setVerifiedTaskIds((prev) => ({ ...prev, [task.gapTaskId]: verified }));
      setVerifiedAtByTask((prev) => ({
        ...prev,
        [task.gapTaskId]: data.verifiedCrawlAt ? String(data.verifiedCrawlAt) : null,
      }));
      setArtifactToast(
        verified
          ? `재수집 배포 검증 확인됨 (verified_crawl_at: ${data.verifiedCrawlAt ?? '기록됨'})`
          : '재수집 신호에서 배포 반영이 아직 확인되지 않았습니다(간극 작업 자동 종료 보류).'
      );
      await refreshWorkspaceData(selectedTenantId, baseSnapshot.entity.entityId);
    } catch (err) {
      setArtifactError(
        err instanceof Error ? `네트워크 오류: ${err.message}` : '배포 검증 요청 오류'
      );
    } finally {
      setBusyTaskId(null);
    }
  };

  const displayedSignals = liveSignals.length > 0 ? liveSignals : recentPageSignals;

  const { metrics, gapTasks, biasLenses, costEfficiency, proofEffect } =
    baseSnapshot;

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      {/* 상단 바 */}
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-6 py-5">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">
                MAPS Workspace
              </span>
              <span className="text-xs text-slate-500">
                {metrics.measuredRoundStamp}
              </span>
            </div>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">
              {baseSnapshot.tenant.name} — 정본 대장 · 6분류 판정 · 간극 작업함
            </h1>
            {baseSnapshot.tenant.sponsorDisclosure && (
              <p className="mt-1 rounded bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-900 border border-emerald-200">
                이해관계 공시: {baseSnapshot.tenant.sponsorDisclosure}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <select
              value={selectedTenantId}
              onChange={(e) => setSelectedTenantId(e.target.value)}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-800"
            >
              <option value="ten-seoulmiso">서울미소안과의원 (병의원)</option>
              <option value="ten-hanbitbio">한빛바이오텍 (민간 기업)</option>
              <option value="ten-gwfound">강원문화관광재단 (준공공 · 공시 완료)</option>
            </select>
            <Link
              href="/studio"
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              스토어프론트 (/studio)
            </Link>
            <Link
              href="/ops/maps"
              className="rounded-lg border border-slate-300 bg-slate-100 px-3.5 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-200"
            >
              운영 어드민 (/ops/maps)
            </Link>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-8 px-6 py-8">
        {/* 실DB 연결 및 AnswerRay 페이지 신호 상태 바 */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs shadow-sm">
          <div className="flex flex-wrap items-center gap-2.5">
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${
                dbConnected
                  ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                  : 'border-amber-300 bg-amber-50 text-amber-800'
              }`}
            >
              {dbConnected ? '실DB 연동됨' : '시드 미리보기 모드'}
            </span>
            <span className="text-slate-600">
              저장 정본(<code>maps_fact_versions</code>): <strong>{dbFactCount}건</strong>
            </span>
            <span className="text-slate-300">·</span>
            <span className="text-slate-600">
              AnswerRay 렌즈 1 신호(<code>maps_page_signals</code>):{' '}
              <strong>{displayedSignals.length}건</strong>
            </span>
          </div>
          <button
            type="button"
            disabled={signalsLoading}
            onClick={() =>
              void refreshWorkspaceData(selectedTenantId, baseSnapshot.entity.entityId)
            }
            className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-100 disabled:opacity-60"
          >
            {signalsLoading ? '불러오는 중…' : '페이지 신호 새로고침'}
          </button>
        </div>

        {/* 1. 4대 헤드라인 지표 + 무인용 단언 분리 (MAPS-INV-02, MAPS-INV-20) */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between">
            <h2 className="text-base font-bold text-slate-900">
              1. 4대 헤드라인 지표 (단일 합산 점수 없음 · Wilson 95% 신뢰 구간 · 반복 노이즈 마루 σ_rep ={' '}
              {metrics.repeatNoiseFloor})
            </h2>
            <span className="text-xs text-slate-500">
              MAPS-INV-20: 공식 인용 없는 단언(asserted)은 정본 일치율 분자에서 제외됩니다.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-slate-500">
                존재율 (Presence)
              </div>
              <div className="mt-1 text-2xl font-bold text-slate-900">
                {(metrics.presenceRate.rate * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                95% CI {(metrics.presenceRate.ci95Low * 100).toFixed(1)}–
                {(metrics.presenceRate.ci95High * 100).toFixed(1)}% (n=
                {metrics.presenceRate.denominator})
              </div>
            </div>

            <div className="rounded-xl border border-emerald-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-emerald-800">
                정본 일치율 (Factual + 공식 인용)
              </div>
              <div className="mt-1 text-2xl font-bold text-emerald-700">
                {(metrics.factualRate.rate * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                95% CI {(metrics.factualRate.ci95Low * 100).toFixed(1)}–
                {(metrics.factualRate.ci95High * 100).toFixed(1)}% (correct만 산입)
              </div>
            </div>

            <div className="rounded-xl border border-sky-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-sky-800">
                무인용 단언 비율 (Asserted 분리)
              </div>
              <div className="mt-1 text-2xl font-bold text-sky-700">
                {(metrics.assertedRate.rate * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                값은 맞으나 공식 인용 부재 ({metrics.assertedRate.numerator}건)
              </div>
            </div>

            <div className="rounded-xl border border-amber-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-amber-800">
                구버전 지연 (Outdated Lag)
              </div>
              <div className="mt-1 text-2xl font-bold text-amber-700">
                평균 {metrics.avgLagDays ?? 0}일
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                구버전 응답 비율 {(metrics.outdatedRate.rate * 100).toFixed(1)}%
              </div>
            </div>

            <div className="rounded-xl border border-red-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-semibold text-red-800">
                피해 위험 비율 (Harm Risk)
              </div>
              <div className="mt-1 text-2xl font-bold text-red-700">
                {(metrics.harmRiskRate.rate * 100).toFixed(1)}%
              </div>
              <div className="mt-1 text-[11px] text-red-700 font-medium">
                고위험 하한선 위반 {metrics.limitViolationCount}건
              </div>
            </div>
          </div>
        </section>

        {/* 2. 관측 시점(as-of) 6분류 판정 & 1클릭 [정본 고치기] */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                2. 관측 시점(as-of) 6분류 판정 내역 & 1클릭 [정본 고치기]
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                응답 원문 전문은 비공개 보관소(<code>raw_ref</code>)에 격리되며 화면에는 정본 대조 판정과 해시만 표시됩니다(INV-6).
                AI 엔진명은 편향 방지를 위해 <code>svc-A</code>, <code>svc-B</code> 로 블라인드 표기됩니다(MAPS-INV-11).
              </p>
            </div>
          </div>

          {revisionToast && (
            <div className="mt-4 rounded-lg border border-emerald-300 bg-emerald-50 p-3 text-xs font-medium text-emerald-950">
              {revisionToast}
            </div>
          )}

          {revisionError && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-900">
              {revisionError}
            </div>
          )}

          {objectionToast && (
            <div className="mt-4 rounded-lg border border-indigo-300 bg-indigo-50 p-3 text-xs font-medium text-indigo-950">
              {objectionToast}
            </div>
          )}

          {artifactToast && (
            <div className="mt-4 rounded-lg border border-slate-300 bg-slate-100 p-3 text-xs font-medium text-slate-900">
              {artifactToast}
            </div>
          )}

          {artifactError && (
            <div className="mt-4 rounded-lg border border-red-300 bg-red-50 p-3 text-xs font-medium text-red-900">
              {artifactError}
            </div>
          )}

          {editingPropKey && (
            <div className="mt-4 rounded-lg border border-indigo-300 bg-indigo-50 p-4">
              <div className="text-xs font-bold text-indigo-950">
                [정본 고치기 · 미래 예고 등록] 대상 속성: {editingPropKey}
              </div>
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    신규 정본 값 (value_raw)
                  </label>
                  <input
                    type="text"
                    value={newValueRaw}
                    onChange={(e) => setNewValueRaw(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-semibold text-slate-700">
                    효력 시작일 (valid_from · 미래 예고 가능)
                  </label>
                  <input
                    type="text"
                    value={newEffectiveFrom}
                    onChange={(e) => setNewEffectiveFrom(e.target.value)}
                    className="mt-1 w-full rounded border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                  />
                </div>
                <div className="flex items-end gap-2">
                  <button
                    type="button"
                    disabled={savingRevision}
                    onClick={() => void handleAppendFactVersion()}
                    className="rounded bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                  >
                    {savingRevision ? '저장 중…' : 'Append-Only 새 정본 버전 등록'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setEditingPropKey(null)}
                    className="rounded border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                  >
                    취소
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5">관측 ID (엔진·언어)</th>
                  <th className="px-3 py-2.5">속성 · 기준 정본 버전</th>
                  <th className="px-3 py-2.5">6분류 판정 (색상+기호+라벨)</th>
                  <th className="px-3 py-2.5">판정 근거 및 지연 일수</th>
                  <th className="px-3 py-2.5">조치</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {baseSnapshot.judgments.map((j) => {
                  const obs = baseSnapshot.observations.find(
                    (o) => o.observationId === j.observationId
                  );
                  const meta = MAPS_VERDICT_META[j.verdict];
                  return (
                    <tr key={j.judgmentId} className="hover:bg-slate-50">
                      <td className="px-3 py-3 font-mono text-[11px]">
                        <div className="font-semibold text-slate-900">
                          {j.observationId} ({obs?.maskedEngineLabel} · {obs?.lang})
                        </div>
                        <div className="text-slate-400">{obs?.rawHash.slice(0, 22)}…</div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="font-semibold text-slate-900">
                          {j.propKey}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          as-of: {j.asOfFactVersionId ?? '없음'} · 인용: {j.citationClass}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span
                          className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-semibold ${meta.badgeClass}`}
                        >
                          {meta.symbol} {meta.labelKo}
                        </span>
                        {j.limitViolation && (
                          <span className="ml-1.5 inline-flex rounded bg-red-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                            하한선 위반
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-slate-700">
                        {j.rationale}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOneClickFactFix(j.propKey)}
                            className="rounded border border-indigo-300 bg-indigo-50 px-2.5 py-1 font-semibold text-indigo-800 hover:bg-indigo-100"
                          >
                            [정본 고치기]
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setObjectionToast(
                                `판정(${j.judgmentId})에 대한 이의 신청이 접수되었습니다. 기존 판정 행을 덮어쓰지 않고 재심 후 supersedes_judgment_id로 새 판정이 추가됩니다(MAPS-INV-04).`
                              )
                            }
                            className="rounded border border-slate-300 bg-white px-2 py-1 text-slate-700 hover:bg-slate-100"
                          >
                            이의 신청
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* 3. 이원 시간(Bitemporal) 정본 대장 & 미래 예고된 변화 */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">
            3. 이원 시간(Bitemporal) 정본 대장 — 과거 만료 · 현행 유효 · 미래 예고(valid_from &gt; now)
          </h2>
          <p className="mt-0.5 text-xs text-slate-600">
            모든 정본 버전은 삭제나 덮어쓰기 없이 추가(Append-Only)되며, 확인 수준(<code>confirm_level</code>)과 공식 근거 URL을 동반합니다.
          </p>

          <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
            {ledger.map((fv) => {
              const isFuture = Date.parse(fv.validFrom) > Date.parse('2026-10-23T12:00:00Z');
              const isExpired =
                fv.validTo !== null &&
                Date.parse(fv.validTo) <= Date.parse('2026-10-23T12:00:00Z');
              return (
                <div
                  key={fv.factVersionId}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono font-bold text-slate-800">
                      {fv.factVersionId} · {fv.propKey}
                    </span>
                    {isFuture ? (
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 font-semibold text-indigo-800">
                        예고된 변화 (미래 효력)
                      </span>
                    ) : isExpired ? (
                      <span className="rounded-full bg-slate-200 px-2.5 py-0.5 font-semibold text-slate-700">
                        기간 만료 (구버전 대조용 보존)
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-800">
                        현행 유효 정본
                      </span>
                    )}
                  </div>
                  <div className="mt-2 text-sm font-bold text-slate-900">
                    {fv.valueRaw}
                  </div>
                  <div className="mt-1 text-slate-600">
                    유효 기간(Valid): {fv.validFrom.slice(0, 10)} ~{' '}
                    {fv.validTo ? fv.validTo.slice(0, 10) : '현재'}
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    확인 수준: {fv.confirmLevel} ({fv.confirmedBy ?? '시스템'}) · 출처:{' '}
                    <code>{fv.sourceUrl}</code>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 3-A. AnswerRay 렌즈 1 수집 신호 원장 (maps_page_signals) */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                3-A. AnswerRay 렌즈 1 수집 신호 원장 (<code>maps_page_signals</code>)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                {ANSWERRAY_UI_COPY['limit.lens1']}
              </p>
            </div>
            <Link
              href="/ops/maps"
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              운영 콘솔에서 수집 실행 (/ops/maps)
            </Link>
          </div>

          {signalsError && (
            <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
              {signalsError}
            </div>
          )}

          {displayedSignals.length === 0 ? (
            <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-xs text-slate-600">
              아직 수집된 렌즈 1 페이지 신호가 없습니다. 운영 콘솔(<code>/ops/maps</code>)에서 수집 작업을 실행하거나{' '}
              <code>/studio</code> 무료 점검으로 도메인 신호를 즉시 확인할 수 있습니다.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2">대상 URL</th>
                    <th className="px-3 py-2">수집 시각</th>
                    <th className="px-3 py-2">robots 3분류 (색인/사용자/학습)</th>
                    <th className="px-3 py-2">가독 문자 수</th>
                    <th className="px-3 py-2">JSON-LD</th>
                    <th className="px-3 py-2">noindex</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {displayedSignals.map((sig) => {
                    const charCount =
                      sig.readable_char_count ?? sig.metrics?.readable_char_count ?? null;
                    const hasJsonLd =
                      sig.jsonld_present ??
                      (typeof sig.jsonld_blocks_count === 'number'
                        ? sig.jsonld_blocks_count > 0
                        : null);
                    const isNoindex = sig.noindex ?? sig.has_noindex ?? null;
                    const reason =
                      sig.robots_undetermined_reason ?? sig.undetermined_reason ?? null;
                    return (
                      <tr key={sig.signal_id} className="hover:bg-slate-50">
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-900">
                          {sig.target_url}
                        </td>
                        <td className="px-3 py-2 text-slate-600 whitespace-nowrap">
                          {sig.collected_at ? new Date(sig.collected_at).toLocaleString('ko-KR') : '-'}
                        </td>
                        <td className="px-3 py-2 font-mono text-[11px] text-slate-700">
                          {sig.robots_search_index ?? '-'} / {sig.robots_user_fetch ?? '-'} /{' '}
                          {sig.robots_training ?? '-'}
                          {reason && <span className="ml-1 text-amber-700">({reason})</span>}
                        </td>
                        <td className="px-3 py-2 font-mono text-slate-700">
                          {charCount !== null ? `${charCount}자` : '-'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {hasJsonLd === true
                            ? `있음${sig.jsonld_blocks_count ? ` (${sig.jsonld_blocks_count})` : ''}`
                            : hasJsonLd === false
                              ? '없음'
                              : '-'}
                        </td>
                        <td className="px-3 py-2 text-slate-700">
                          {isNoindex === true ? '예' : isNoindex === false ? '아니오' : '-'}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* 4. G1~G6 간극 작업함 & 6단계 소거 처방전 + 5요소 우선순위 (MAPS-INV-09) */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                4. G1~G6 간극 작업함 & 6단계 원인 소거 처방전 (5대 우선순위 요소 분해 표기 · MAPS-INV-09)
              </h2>
              <p className="mt-0.5 text-xs text-slate-600">
                메운 간극 1건당 평균 소요: <strong>{costEfficiency.minutesPerGapClosed}분</strong> ·
                메운 간극 1건당 평균 원가: <strong>{costEfficiency.costPerGapClosedKrw?.toLocaleString()}원</strong>
              </p>
            </div>
          </div>

          <div className="mt-4 space-y-4">
            {gapTasks.map((task) => {
              const gMeta = MAPS_GAP_META[task.gapType];
              const sMeta = MAPS_STAGE_PRESCRIPTION_META[task.diagnosisStage];
              const comp = task.priorityComponents;
              return (
                <div
                  key={task.gapTaskId}
                  className="rounded-xl border border-slate-200 p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-indigo-100 px-2.5 py-0.5 text-xs font-bold text-indigo-900">
                        {gMeta.code} · {gMeta.labelKo}
                      </span>
                      <span className="text-sm font-bold text-slate-900">
                        {task.propLabel} ({task.propKey})
                      </span>
                    </div>
                    <span className="text-xs font-semibold text-slate-700">
                      우선순위 결합값: {task.priority.toFixed(3)} (영향 엔진:{' '}
                      {task.affectedEngineLabels.join(', ')})
                    </span>
                  </div>

                  {/* MAPS-INV-09: 5대 우선순위 구성요소 명시 */}
                  <div className="mt-2 flex flex-wrap gap-2 text-[11px] text-slate-600">
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      수요(demand): {comp.demand}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      간극(gap): {comp.gap}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      피해위험(harm): {comp.harm}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      이행성(feasibility): {comp.feasibility}
                    </span>
                    <span className="rounded bg-slate-100 px-2 py-0.5">
                      비용효율(cost): {comp.cost}
                    </span>
                  </div>

                  <div className="mt-3 rounded-lg bg-slate-50 p-3 text-xs space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center rounded bg-slate-200 px-2 py-0.5 text-[11px] font-semibold text-slate-800">
                        {getBasisCopy(task.diagnosisBasis)}
                      </span>
                      <span className="font-mono text-[11px] text-slate-500">
                        {ARAY_LENS1_METHOD_VERSION}
                      </span>
                    </div>

                    {task.diagnosisNotes.includes('s2_declared_block_but_captured') && (
                      <div className="rounded border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-[11px] text-sky-900">
                        {ANSWERRAY_UI_COPY['diagnosis.note.s2_declared_block_but_captured']}
                      </div>
                    )}

                    {task.unknownStages.length > 0 && (
                      <div className="rounded border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-900">
                        <div>{ANSWERRAY_UI_COPY['diagnosis.basis.partly_assumed']}:</div>
                        <div className="mt-0.5 font-semibold">
                          {task.unknownStages
                            .map((st) => MAPS_STAGE_PRESCRIPTION_META[st].stageLabelKo)
                            .join(' · ')}
                        </div>
                      </div>
                    )}

                    {task.diagnosisBasis === 'undetermined' ? (
                      <div className="rounded border border-slate-300 bg-white p-2.5 text-slate-700">
                        {ANSWERRAY_UI_COPY['diagnosis.basis.undetermined']}
                      </div>
                    ) : (
                      <>
                        <div className="font-bold text-slate-800">
                          소거 진단: {sMeta.stageLabelKo} → 처방({task.prescriptionCode}):{' '}
                          {task.prescriptionTitle}
                        </div>
                        <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-600">
                          {task.prescriptionSteps.map((step, i) => (
                            <li key={i}>{step}</li>
                          ))}
                        </ul>
                      </>
                    )}

                    {(task.prescriptionCode === 'P2_open_robots_sitemap' ||
                      task.prescriptionCode === 'P4_html_table_jsonld') &&
                      task.diagnosisBasis !== 'undetermined' && (() => {
                        const propDef = baseSnapshot.props.find(
                          (p) => p.propKey === task.propKey
                        );
                        const matchingFacts = ledger
                          .filter(
                            (f) =>
                              f.propKey === task.propKey && f.validTo === null
                          )
                          .map((f) => ({
                            fact_version_id: f.factVersionId,
                            prop_key: f.propKey,
                            label_ko: propDef?.labelKo ?? task.propLabel,
                            value_raw: f.valueRaw,
                            valid_from: f.validFrom,
                            confirmed_at: f.confirmedAt ?? null,
                            confirm_level: f.confirmLevel,
                            source_url: f.sourceUrl,
                            risk_weight: propDef?.riskWeight ?? 1,
                          }));

                        const generated =
                          task.prescriptionCode === 'P2_open_robots_sitemap'
                            ? generateP2RobotsArtifact({
                                host: baseSnapshot.tenant.primaryDomain,
                                robotsSearchIndexVerdict: 'blocked_selective',
                                hasCapturedOverrideNote:
                                  task.diagnosisNotes.includes(
                                    's2_declared_block_but_captured'
                                  ),
                              })
                            : generateP4FactsArtifact({
                                entityName: baseSnapshot.entity.canonicalName,
                                facts: matchingFacts,
                              });

                        const activeArtifact =
                          serverArtifactsByTask[task.gapTaskId] ?? generated;
                        const isServerBacked = Boolean(
                          serverArtifactsByTask[task.gapTaskId]
                        );
                        const interventionId = interventionIdsByTask[task.gapTaskId];
                        const targetUrlForTask =
                          matchingFacts[0]?.source_url ??
                          `https://${baseSnapshot.tenant.primaryDomain}`;
                        const isBusy = busyTaskId === task.gapTaskId;

                        return (
                          <div className="mt-2 rounded border border-slate-200 bg-white p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-slate-800 inline-flex items-center gap-2 flex-wrap">
                                <span>
                                  {activeArtifact.prescriptionCode} 실행물 (SHA-256:{' '}
                                  <code>{activeArtifact.artifactHash.slice(0, 12)}…</code>)
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${
                                    isServerBacked
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-slate-100 text-slate-600'
                                  }`}
                                >
                                  {isServerBacked ? '서버 기록됨' : '로컬 미리보기'}
                                </span>
                              </span>
                              <div className="flex flex-wrap gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                                      navigator.clipboard.writeText(activeArtifact.content);
                                    }
                                    setArtifactToast(
                                      `${activeArtifact.prescriptionCode} 실행물(해시 ${activeArtifact.artifactHash.slice(0, 12)})을 클립보드에 복사했습니다.`
                                    );
                                  }}
                                  className="rounded border border-slate-300 bg-slate-50 px-2.5 py-1 text-[11px] font-semibold text-slate-800 hover:bg-slate-100"
                                >
                                  실행물 복사
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleGenerateServerArtifact(task, matchingFacts)
                                  }
                                  className="rounded border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-900 hover:bg-indigo-100 disabled:opacity-60"
                                >
                                  {isBusy ? '처리 중…' : '서버 실행물 생성·기록'}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() =>
                                    void handleMarkDeployed(task, targetUrlForTask)
                                  }
                                  className="rounded bg-indigo-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-indigo-700 disabled:opacity-60"
                                >
                                  배포 표시 (재수집 대기)
                                </button>
                                {interventionId && (
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() =>
                                      void handleVerifyDeployment(task, matchingFacts)
                                    }
                                    className="rounded bg-emerald-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
                                  >
                                    재수집 배포 검증
                                  </button>
                                )}
                              </div>
                            </div>
                            <pre className="max-h-36 overflow-auto rounded bg-slate-900 p-2.5 font-mono text-[11px] text-slate-100">
                              {activeArtifact.content}
                            </pre>
                            {deployedTaskIds[task.gapTaskId] && (
                              <div className="text-[11px] font-medium text-indigo-900 space-y-0.5">
                                <div>
                                  {verifiedTaskIds[task.gapTaskId]
                                    ? ANSWERRAY_UI_COPY['artifact.verified']
                                    : ANSWERRAY_UI_COPY['signal.fact.in_raw_text.no']}
                                </div>
                                {deployJobIdsByTask[task.gapTaskId] && (
                                  <div className="font-mono text-[10px] text-slate-500">
                                    재수집 Job ID: {deployJobIdsByTask[task.gapTaskId]}
                                  </div>
                                )}
                                {verifiedAtByTask[task.gapTaskId] && (
                                  <div className="font-mono text-[10px] text-emerald-700">
                                    verified_crawl_at: {verifiedAtByTask[task.gapTaskId]}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                    <div className="border-t border-slate-200 pt-2 text-[11px] text-slate-500 space-y-0.5">
                      <div>{ANSWERRAY_UI_COPY['limit.lens1']}</div>
                      <div>{ANSWERRAY_UI_COPY['limit.no_promise']}</div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* 5. 5대 편향 렌즈 & Proof 대조군 전후 검증 (MAPS-INV-07) */}
        <section className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              5. 5대 편향 렌즈 (L1~L5)
            </h2>
            <div className="mt-4 space-y-2.5">
              {biasLenses.map((b) => (
                <div
                  key={b.lens}
                  className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs"
                >
                  <div className="font-bold text-slate-900">
                    {MAPS_BIAS_LENS_META[b.lens].labelKo}
                  </div>
                  <div className="mt-0.5 text-slate-600">{b.summaryTextKo}</div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">
              6. Proof · 대조군 동반 개입 전후 효과 검증 (DiD · MAPS-INV-07)
            </h2>
            <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-950">
              <div className="font-bold">
                상태: {proofEffect.status} · 카나리아 드리프트:{' '}
                {proofEffect.modelUpdateDetected ? '감지됨(구간 분리)' : '안정'}
              </div>
              <p className="mt-1.5">{proofEffect.interpretationKo}</p>
            </div>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center text-xs">
              <div className="rounded border border-slate-200 p-3">
                <div className="text-slate-500">개입군 전→후</div>
                <div className="mt-1 font-bold text-slate-900">
                  {(proofEffect.treatedPreRate * 100).toFixed(0)}% →{' '}
                  {(proofEffect.treatedPostRate * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded border border-slate-200 p-3">
                <div className="text-slate-500">비개입 대조군 전→후</div>
                <div className="mt-1 font-bold text-slate-900">
                  {((proofEffect.controlPreRate ?? 0) * 100).toFixed(0)}% →{' '}
                  {((proofEffect.controlPostRate ?? 0) * 100).toFixed(0)}%
                </div>
              </div>
              <div className="rounded border border-indigo-200 bg-indigo-50 p-3">
                <div className="text-indigo-800">대조군 차감 순변화(DiD)</div>
                <div className="mt-1 font-bold text-indigo-900">
                  +{((proofEffect.didNetEffect ?? 0) * 100).toFixed(1)}%p
                </div>
              </div>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
}
