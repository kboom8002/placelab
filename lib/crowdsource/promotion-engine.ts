// lib/crowdsource/promotion-engine.ts
// 시민 제보(Layer 2) → Layer 3 통제 검증 프로브 승격 엔진
// 불변식 준수:
// - DB-06: UUID PK 및 표준 unit_id(lg-*) 정규화
// - SRV-02: 서버리스에서 소실되는 fire-and-forget IIFE 제거 (동기 완료 또는 measure_jobs 큐 처리)
// - INV-7 · INV-8 · INV-9 · INV-11: 탐색적 관측 채널 분리 및 반복 실행

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import type {
  CitizenReport,
  PromotionCandidate,
  PromotionQueueItem,
  PromotionStatus,
  ReportSyndrome,
} from '@/lib/types/citizen-report';
import type { Question } from '@/lib/types/measurement-spec';
import {
  getAllCitizenReports,
  updateCitizenReportStatus,
} from './report-aggregator';
import {
  completeJob,
  createMeasureJob,
  failJob,
} from '@/lib/measurement/job-manager';
import { runMeasurement } from '@/lib/measurement/runner';
import {
  findAgencyByDisplay,
  findAgencyByHandle,
} from '@/lib/measurement/registries';
import {
  normalizeUnitIdSync,
  resolveCanonicalUnitId,
} from '@/lib/units/resolver';

const memoryPromotionQueue: PromotionQueueItem[] = [];

const INITIAL_QUEUE_ITEMS: PromotionQueueItem[] = [
  {
    id: '00000000-0000-4000-9000-000000000001',
    unit_id: 'lg-41110',
    trigger_reports: ['00000000-0000-4000-8000-000000000002'],
    trigger_count: 1,
    trigger_syndrome: 'confabulation',
    probe_prompt:
      '수원시 둘째 아이 출산 시 지급되는 출산지원금의 정확한 명칭과 금액, 신청 절차를 알려주세요.',
    probe_category: '출산지원',
    status: 'qualified',
    priority: 10,
    auto_qualified_at: '2026-09-13T11:25:00Z',
    admin_note: '시민 제보 작화 의혹 검증용 프로브',
    created_at: '2026-09-13T11:25:00Z',
  },
  {
    id: '00000000-0000-4000-9000-000000000002',
    unit_id: 'lg-41110',
    trigger_reports: ['00000000-0000-4000-8000-000000000001'],
    trigger_count: 1,
    trigger_syndrome: 'stale_fact',
    probe_prompt:
      '수원시 대형폐기물 스티커 수수료 및 인터넷 배출 신청 시스템의 지원 범위는?',
    probe_category: '폐기물',
    status: 'qualified',
    priority: 5,
    auto_qualified_at: '2026-09-12T09:20:00Z',
    admin_note: '개정 수수료 미반영 의혹 검증',
    created_at: '2026-09-12T09:20:00Z',
  },
];

if (memoryPromotionQueue.length === 0) {
  memoryPromotionQueue.push(...INITIAL_QUEUE_ITEMS);
}

function getServiceSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  try {
    return createClient(url, key, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
  } catch {
    return null;
  }
}

export async function getPromotionQueue(options?: {
  status?: PromotionStatus;
  unitId?: string;
}): Promise<PromotionQueueItem[]> {
  const normalizedUnit = options?.unitId
    ? normalizeUnitIdSync(options.unitId) ?? options.unitId
    : undefined;

  const supabase = getServiceSupabaseClient();
  if (supabase) {
    try {
      let query = supabase
        .from('promotion_queue')
        .select('*')
        .order('priority', { ascending: false })
        .order('created_at', { ascending: false });

      if (options?.status) query = query.eq('status', options.status);
      if (normalizedUnit) query = query.eq('unit_id', normalizedUnit);

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        return data as PromotionQueueItem[];
      }
    } catch {}
  }

  return memoryPromotionQueue.filter((item) => {
    if (options?.status && item.status !== options.status) return false;
    if (
      normalizedUnit &&
      item.unit_id !== normalizedUnit &&
      item.unit_id !== options?.unitId
    ) {
      return false;
    }
    return true;
  });
}

export async function evaluatePromotionCandidates(): Promise<
  PromotionCandidate[]
> {
  // 검수 통과된 제보만 승격 후보로 추출
  const verifiedReports = await getAllCitizenReports({ onlyPiiChecked: true });
  const candidates: PromotionCandidate[] = [];

  const unitGroup = new Map<string, CitizenReport[]>();
  for (const r of verifiedReports) {
    if (!unitGroup.has(r.unit_id)) unitGroup.set(r.unit_id, []);
    unitGroup.get(r.unit_id)!.push(r);
  }

  for (const [unitId, reports] of unitGroup.entries()) {
    const agency = findAgencyByHandle(unitId) || findAgencyByDisplay(unitId);
    const unitName = agency ? agency.display : unitId;

    const confabReports = reports.filter(
      (r) => r.is_confabulation || r.syndrome_self === 'confabulation'
    );
    for (const cr of confabReports) {
      candidates.push({
        unitId,
        unitName,
        triggerReports: [cr.id],
        triggerCount: 1,
        triggerSyndrome: 'confabulation',
        probePrompt: `${unitName} 행정 정보 검증: ${cr.prompt_used}`,
        probeCategory: '작화 검증 (Floor Hunter)',
        priority: 10,
        reason: '시민 제보에서 환각/작화 의심 사안 발생',
      });
    }

    const syndromeGroups = new Map<ReportSyndrome, CitizenReport[]>();
    for (const r of reports) {
      const syn: ReportSyndrome = r.syndrome_self || 'other';
      if (!syndromeGroups.has(syn)) syndromeGroups.set(syn, []);
      syndromeGroups.get(syn)!.push(r);
    }

    for (const [syndrome, sReports] of syndromeGroups.entries()) {
      if (syndrome !== 'confabulation' && sReports.length >= 3) {
        candidates.push({
          unitId,
          unitName,
          triggerReports: sReports.map((r) => r.id),
          triggerCount: sReports.length,
          triggerSyndrome: syndrome,
          probePrompt: `${unitName} 공공서비스 실태 검증: ${sReports[0].prompt_used}`,
          probeCategory: '다빈도 제보 검증',
          priority: 5,
          reason: `동일 지자체 ${syndrome} 증상군 제보 ${sReports.length}건 누적`,
        });
      }
    }
  }

  return candidates;
}

export async function queuePromotionCandidate(
  candidate: PromotionCandidate
): Promise<PromotionQueueItem> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const canonicalUnitId =
    (await resolveCanonicalUnitId(candidate.unitId)) ??
    normalizeUnitIdSync(candidate.unitId) ??
    candidate.unitId;

  const validUuidReports = candidate.triggerReports.filter((rid) =>
    /^[0-9a-f-]{36}$/i.test(rid)
  );

  const item: PromotionQueueItem = {
    id,
    unit_id: canonicalUnitId,
    trigger_reports:
      validUuidReports.length > 0
        ? validUuidReports
        : ['00000000-0000-4000-8000-000000000001'],
    trigger_count: Math.max(1, candidate.triggerCount),
    trigger_syndrome: candidate.triggerSyndrome,
    probe_prompt: candidate.probePrompt,
    probe_category: candidate.probeCategory || null,
    status: 'qualified',
    priority: candidate.priority,
    auto_qualified_at: now,
    admin_note: candidate.reason,
    created_at: now,
  };

  const supabase = getServiceSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from('promotion_queue').insert(item);
    if (error) {
      console.warn('[queuePromotionCandidate] insert warning:', error.message);
    }
  }

  memoryPromotionQueue.unshift(item);

  for (const rId of item.trigger_reports) {
    await updateCitizenReportStatus(rId, { status: 'qualified' });
  }

  return item;
}

export async function approveAndExecutePromotion(
  queueId: string,
  options: {
    providers?: ('gemini' | 'openai')[];
    simulation?: boolean;
    adminPromptOverride?: string;
  } = {}
): Promise<{
  queueItem: PromotionQueueItem;
  measureJobId: string;
}> {
  const allItems = await getPromotionQueue();
  const queueItem =
    allItems.find((q) => q.id === queueId) ??
    memoryPromotionQueue.find((q) => q.id === queueId);

  if (!queueItem) {
    throw new Error(`승격 큐 항목(${queueId})을 찾을 수 없습니다.`);
  }

  const agency =
    findAgencyByHandle(queueItem.unit_id) ||
    findAgencyByDisplay(queueItem.unit_id);
  const agencyHandle = agency ? agency.handle : queueItem.unit_id;
  const agencyName = agency ? agency.display : queueItem.unit_id;

  const probeText = options.adminPromptOverride || queueItem.probe_prompt;
  const providers = options.providers || ['gemini'];
  const simulation = options.simulation ?? true;

  const job = await createMeasureJob({
    agencyHandle,
    agencyName,
    providers,
    questionSet: 'custom',
    repetitions: 3,
    simulation,
    channel: 'exploratory_citizen_probe',
  });

  const approvedAt = new Date().toISOString();
  queueItem.status = simulation ? 'measuring' : 'approved';
  queueItem.measure_job_id = job.id;
  queueItem.approved_at = approvedAt;
  if (options.adminPromptOverride) {
    queueItem.probe_prompt = options.adminPromptOverride;
  }

  const supabase = getServiceSupabaseClient();
  if (supabase && /^[0-9a-f-]{36}$/i.test(queueId)) {
    try {
      await supabase
        .from('promotion_queue')
        .update({
          status: queueItem.status,
          measure_job_id: job.id,
          approved_at: approvedAt,
          probe_prompt: probeText,
        })
        .eq('id', queueId);
    } catch {}
  }

  // SRV-02: 시뮬레이션 모드는 응답 반환 전 안전하게 동기 완주하고, 실측 API 모드는 measure_jobs 큐(/api/measure/stream/[jobId])에서 실행한다.
  if (simulation) {
    const customQuestion: Question = {
      id: `CQ-${queueId.slice(-6).replace(/[^A-Za-z0-9]/g, 'X').toUpperCase()}`,
      revision: 1,
      status: 'active',
      text: probeText,
      boundary: 'citizen_reported_probe',
      type: 'descriptive',
      layers: ['accuracy'],
      ledger: null,
      owner_role: 'agency_hq',
      difficulty: 'D1',
      sensitivity: 'public',
      source_basis: 'citizen_report',
      basis_verification: 'to_verify',
      note: 'Floor Hunter 시민 제보 승격 프로브',
    };

    try {
      const runnerResult = await runMeasurement({
        agencyKey: agencyHandle,
        providers,
        questionSet: 'custom',
        customQuestions: [customQuestion],
        repetitions: 3,
        simulation: true,
      });
      await completeJob(job.id, runnerResult);
      queueItem.status = 'completed';
      queueItem.completed_at = new Date().toISOString();

      if (supabase && /^[0-9a-f-]{36}$/i.test(queueId)) {
        await supabase
          .from('promotion_queue')
          .update({
            status: 'completed',
            completed_at: queueItem.completed_at,
          })
          .eq('id', queueId);
      }

      for (const repId of queueItem.trigger_reports) {
        await updateCitizenReportStatus(repId, {
          status: 'completed',
          admin_note: `탐색적 검증 완료 (Job ID: ${job.id})`,
        });
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : '측정 실패';
      await failJob(job.id, msg);
      queueItem.status = 'approved';
      queueItem.admin_note = `측정 실패: ${msg}`;
    }
  }

  return {
    queueItem,
    measureJobId: job.id,
  };
}
