// lib/kplacelab2/rankings/jan-pilot.ts
// KRWP04 · FR-KR-15 · 1월 시험 실행 준비 (T=180 슬롯, 66/90 진단 분리, 디스패치 도메인 집계, 관문 0 판정표, gate.ready)

import crypto from 'node:crypto';
import { planSlotsForParcelSet, type RankingEngineTarget } from './slot-planner';
import {
  ENGINE_TOP5_OVERLAP_SPLIT_MAX,
  TOP1_FLIP_THRESHOLD,
  validateOpsEventV11,
} from './stability-gate';
import {
  JanPilotPlanError,
  KAI_RANKING_KINDS,
  type BrandCitationDomainSummary,
  type DiagnosticPilotSlot,
  type Gate0AreaDecision,
  type Gate0DecisionTableRecord,
  type Gate0PublicFormatLabel,
  type JanPilotReadinessChecklist,
  type KaiRankingKind,
  type OpsEventV11Record,
  type PlannedRankingSlot,
  type RankingParcelSetRecord,
  type StabilityFormatRecommendation,
} from './types';

export const JAN_PILOT_EXPECTED_RANKING_SLOTS = 180;
export const JAN_PILOT_ASSUMED_UNIT_COST_KRW = 70;
export const JAN_PILOT_COST_ALERT_MULTIPLIER = 3;
export const DEFAULT_DISPATCH_DOMAINS = ['dispatch.co.kr', 'koreadispatch.com'] as const;

export function planJanPilotRankingSlots(args: {
  parcelSets: readonly RankingParcelSetRecord[];
  engines: readonly RankingEngineTarget[];
  repeats: number;
}): PlannedRankingSlot[] {
  if (args.parcelSets.length !== KAI_RANKING_KINDS.length) {
    throw new JanPilotPlanError(
      `세 영역(kpop, kbeauty, kpoi) 동결 세트가 정확히 3개 필요하지만 ${args.parcelSets.length}개입니다`
    );
  }

  const seen = new Set<KaiRankingKind>();
  const allSlots: PlannedRankingSlot[] = [];

  for (const ps of args.parcelSets) {
    const kind = ps.payload.ranking_kind;
    if (seen.has(kind)) {
      throw new JanPilotPlanError(`동일 영역(${kind}) 동결 세트가 중복되었습니다`);
    }
    seen.add(kind);
    allSlots.push(
      ...planSlotsForParcelSet({
        parcelSet: ps,
        engines: args.engines,
        repeats: args.repeats,
      })
    );
  }

  for (const required of KAI_RANKING_KINDS) {
    if (!seen.has(required)) {
      throw new JanPilotPlanError(`필수 영역(${required}) 동결 세트가 누락되었습니다`);
    }
  }

  return allSlots;
}

export function planDiagnosticPilotSlots(args: {
  diagnosticSetId: string;
  questionIds: readonly string[];
  engines: readonly RankingEngineTarget[];
  repeats: number;
}): DiagnosticPilotSlot[] {
  if (!args.diagnosticSetId.trim()) {
    throw new JanPilotPlanError('diagnosticSetId가 필요합니다');
  }
  if (args.questionIds.length === 0) {
    throw new JanPilotPlanError('진단 질문 목록이 비어 있습니다');
  }
  if (args.engines.length === 0) {
    throw new JanPilotPlanError('엔진 목록이 비어 있습니다');
  }
  const repeats = Math.max(1, Math.floor(args.repeats));
  const out: DiagnosticPilotSlot[] = [];

  for (const qId of args.questionIds) {
    for (const eng of args.engines) {
      for (let r = 1; r <= repeats; r += 1) {
        const slotId = crypto
          .createHash('sha256')
          .update(`${args.diagnosticSetId}::${qId}::${eng.engine}::${eng.modelVersion}::${r}`)
          .digest('hex')
          .slice(0, 24);
        out.push({
          slotId: `diag-${slotId}`,
          diagnosticSetId: args.diagnosticSetId,
          questionId: qId,
          engine: eng.engine,
          requestedModelVersion: eng.modelVersion,
          respondedModelVersion: null,
          repeatNo: r,
          localeSupport: 'supported',
          webSearchStatus: 'unknown',
          status: 'unattempted',
          unattemptedReason: '대표 실행 승인 대기',
        });
      }
    }
  }

  return out;
}

function normalizeHost(rawUrl: string): string | null {
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    const stripped = trimmed.replace(/^https?:\/\//i, '').split('/')[0]?.toLowerCase().replace(/^www\./, '');
    return stripped || null;
  }
}

export function aggregateBrandCitationDomains(args: {
  citationUrls: readonly string[];
  dispatchDomains?: readonly string[];
}): BrandCitationDomainSummary {
  const dispatchSet = new Set(
    (args.dispatchDomains ?? DEFAULT_DISPATCH_DOMAINS).map((d) => d.toLowerCase().replace(/^www\./, ''))
  );
  const domainCounts: Record<string, number> = {};
  let totalCitations = 0;
  let dispatchDomainCount = 0;

  for (const url of args.citationUrls) {
    const host = normalizeHost(url);
    if (!host) continue;
    totalCitations += 1;
    domainCounts[host] = (domainCounts[host] ?? 0) + 1;
    const isDispatch = Array.from(dispatchSet).some((d) => host === d || host.endsWith(`.${d}`));
    if (isDispatch) dispatchDomainCount += 1;
  }

  return {
    totalCitations,
    domainCounts,
    dispatchDomainCount,
    dispatchCoBrandingAllowed: dispatchDomainCount > 0,
  };
}

export function evaluatePilotCostGuard(args: {
  actualUnitCostKrw: number;
  correlationId: string;
  scopeId: string;
  subjectRef: string;
  occurredAt: string;
}): OpsEventV11Record | null {
  const threshold = JAN_PILOT_ASSUMED_UNIT_COST_KRW * JAN_PILOT_COST_ALERT_MULTIPLIER;
  if (args.actualUnitCostKrw <= threshold) return null;

  return validateOpsEventV11({
    record_id: `kpl-ev-${crypto.randomBytes(6).toString('hex')}`,
    contract_version: '1.1',
    producer: 'kplacelab',
    correlation_id: args.correlationId,
    scope_id: args.scopeId,
    effective_at: args.occurredAt,
    recorded_at: args.occurredAt,
    payload: {
      event_type: 'cost.threshold',
      severity: 'warn',
      subject_refs: [args.subjectRef],
      metric: {
        name: 'pilot_unit_cost_krw',
        value: Number(args.actualUnitCostKrw.toFixed(2)),
        threshold,
      },
      message_code: 'unit_cost_over_3x_estimate',
      occurred_at: args.occurredAt,
      contains_personal_data: false,
    },
  });
}

export interface Gate0AreaMetricInput {
  rankingKind: KaiRankingKind;
  top1FlipRate: number;
  engineOverlapTop5: number;
}

export function buildGate0DecisionTable(args: {
  tableId?: string;
  cycleId: string;
  areas: readonly Gate0AreaMetricInput[];
  brandCitationSummary: BrandCitationDomainSummary;
  occurredAt: string;
}): Gate0DecisionTableRecord {
  const entries: Gate0AreaDecision[] = args.areas.map((area) => {
    const flip = Math.max(0, Math.min(1, Number(area.top1FlipRate.toFixed(4))));
    const overlap = Math.max(0, Math.min(5, Math.floor(area.engineOverlapTop5)));
    let recommendation: StabilityFormatRecommendation = 'ranking_eligible';
    let publicFormatLabel: Gate0PublicFormatLabel = '순위';

    if (flip > TOP1_FLIP_THRESHOLD) {
      recommendation = 'bucket_and_5_repeats';
      publicFormatLabel = '묶음(반복 5번)';
    } else if (overlap <= ENGINE_TOP5_OVERLAP_SPLIT_MAX) {
      recommendation = 'split_by_engine';
      publicFormatLabel = '엔진별';
    }

    return {
      rankingKind: area.rankingKind,
      top1FlipRate: flip,
      engineOverlapTop5: overlap,
      recommendation,
      publicFormatLabel,
    };
  });

  const sortedEntries = [...entries].sort((a, b) => a.rankingKind.localeCompare(b.rankingKind));
  const tableSha256 = crypto
    .createHash('sha256')
    .update(
      JSON.stringify({
        cycleId: args.cycleId,
        entries: sortedEntries,
        brandCitationSummary: args.brandCitationSummary,
      }),
      'utf8'
    )
    .digest('hex');

  return {
    tableId: args.tableId ?? `gate0-${crypto.randomBytes(5).toString('hex')}`,
    cycleId: args.cycleId,
    entries: sortedEntries,
    brandCitationSummary: args.brandCitationSummary,
    tableSha256,
    gateReadyEventId: null,
    createdAt: args.occurredAt,
  };
}

export function buildGate0ReadyOpsEvent(args: {
  table: Gate0DecisionTableRecord;
  correlationId: string;
  scopeId: string;
  occurredAt: string;
}): OpsEventV11Record {
  return validateOpsEventV11({
    record_id: `kpl-ev-${crypto.randomBytes(6).toString('hex')}`,
    contract_version: '1.1',
    producer: 'kplacelab',
    correlation_id: args.correlationId,
    scope_id: args.scopeId,
    effective_at: args.occurredAt,
    recorded_at: args.occurredAt,
    payload: {
      event_type: 'gate.ready',
      severity: 'info',
      subject_refs: [`gate0:${args.table.cycleId}`],
      metric: {
        name: 'gate0_area_count',
        value: args.table.entries.length,
        threshold: 3,
      },
      message_code: 'gate0_table_ready',
      occurred_at: args.occurredAt,
      contains_personal_data: false,
    },
  });
}

export function getJanPilotReadinessChecklist(): JanPilotReadinessChecklist {
  return {
    cycleId: '2027-01-test',
    totalPlannedCalls: 336,
    rankingSlotsTarget: JAN_PILOT_EXPECTED_RANKING_SLOTS,
    diagnosticSlotsTarget: 156,
    estimatedTotalCostKrw: '4만 원 이내 추정 (1회 70원 가정, 3배 초과 시 경보)',
    liveExecutionAllowed: false,
    items: [
      {
        itemKey: 'api_keys',
        label: 'OpenAI(웹 검색)·Gemini(검색 그라운딩) 운영 API 키 준비',
        owner: '인프라 담당',
        status: 'pending',
        note: '실행 환경 시크릿 주입 전까지 실측 호출 차단',
      },
      {
        itemKey: 'model_ids',
        label: '실행 직전 모델 ID 확정 및 요청/응답 판본 기록 설정',
        owner: '측정 리드',
        status: 'pending',
        note: '실행일 기준 고정 모델 문자열 확정 필요',
      },
      {
        itemKey: 'execution_dates',
        label: '1월 시험 실행 날짜 확정',
        owner: '대표 · 측정 리드',
        status: 'pending',
        note: '관문 0 판정(1월 말) 이전 완료 일정 필요',
      },
      {
        itemKey: 'measurement_owner',
        label: '측정 운영자 지정',
        owner: '대표',
        status: 'pending',
        note: '영업·질문 편집 역할과 겸직 금지(C07)',
      },
      {
        itemKey: 'independent_raters',
        label: '독립 판독자 2인 지정(무작위 10% 이상 이중 판독)',
        owner: '측정 리드',
        status: 'pending',
        note: '같은 회차 측정 운영자와 겸직 금지',
      },
      {
        itemKey: 'bsw_frozen_sets',
        label: 'BSW 동결 세트 3개 최종 해시 수신 (KPOP/KBEAUTY/KPOI-2027-01-test)',
        owner: 'BSW 질문 편집자',
        status: 'pending',
        note: '사전 등록 참조(prereg_ref) 포함',
      },
      {
        itemKey: 'ceo_run_approval',
        label: '대표의 336회 유료 시험 실행 승인',
        owner: '대표',
        status: 'pending',
        note: '승인 전까지 라이브 호출 금지 유지',
      },
    ],
  };
}
