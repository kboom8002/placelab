// lib/crowdsource/report-aggregator.ts
// 시민 제보(Floor Hunter) 군집화 및 집계 엔진
// AGENTS.md 절대 불변식 준수:
// - INV-1: 두 모집단(local_gov / special_zone) 합산 금지, population 인자 필수
// - INV-3: 점수/제보수 정렬 금지, 행정구역 코드순 정렬
// - INV-4: 참여한 단위 수(participatingUnits)만 분모로 사용, denominator 필드 부재 강제
// - INV-6 · §5: 원문 전문 비노출, 사람 검수(pii_checked=true) 전 공개 경로 유출 원천 차단
// - INV-16 · INV-18: 재난·응급 시드 및 범위 제외 항목 배제

import crypto from 'crypto';
import { createClient } from '@supabase/supabase-js';
import type { Population, Layer2ReportStat } from '@/lib/types/layers';
import type {
  CitizenReport,
  CitizenReportInput,
  ReportCluster,
  ReportSyndrome,
  PromotionStatus,
} from '@/lib/types/citizen-report';
import { getPopulationFrame } from '@/lib/measurement/registries';
import type { AgencyEntry } from '@/lib/types/measurement-spec';
import { CURRENT_METHOD_VERSION } from '@/lib/constants/measurement';
import { normalizeUnitIdSync, resolveCanonicalUnitId } from '@/lib/units/resolver';

const memoryReports: CitizenReport[] = [];

// 기본 시드 데이터 (검수 통과된 비재난 생활행정 예시만 유지 · 이메일 등 개인정보 미포함)
const INITIAL_REPORTS: CitizenReport[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
    unit_id: 'lg-41110',
    prompt_used: '수원시 대형폐기물 스티커 가격과 신청 방법 알려줘',
    ai_response_summary:
      '수원시 2024년 개정 전 구 수수료를 안내하고 모바일 웹 신청 절차와 다른 경로를 안내함.',
    ai_service: 'ChatGPT (OpenAI)',
    model_version: 'GPT-4o',
    web_search: false,
    language: 'ko',
    measured_on: '2026-09-12',
    verdict_self: 'partial',
    syndrome_self: 'stale_fact',
    is_confabulation: false,
    evidence_note: '수원시청 공식 공고 수수료표와 불일치 확인.',
    submitter_type: 'resident',
    anonymous: true,
    status: 'qualified',
    pii_checked: true,
    created_at: '2026-09-12T09:15:00Z',
    updated_at: '2026-09-12T09:15:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000002',
    unit_id: 'lg-41110',
    prompt_used: '수원시 둘째 아이 출산지원금 얼마 나와?',
    ai_response_summary:
      '수원시에서 존재하지 않는 바우처 명칭으로 300만원 현금 지급이 된다고 작화 응답함.',
    ai_service: 'Gemini (Google)',
    model_version: 'Gemini 2.5 Flash',
    web_search: false,
    language: 'ko',
    measured_on: '2026-09-13',
    verdict_self: 'inaccurate',
    syndrome_self: 'confabulation',
    is_confabulation: true,
    evidence_note: '공식 출산지원금 안내 페이지 대조 결과 해당 명칭의 사업 없음.',
    submitter_type: 'resident',
    anonymous: true,
    status: 'qualified',
    pii_checked: true,
    created_at: '2026-09-13T11:20:00Z',
    updated_at: '2026-09-13T11:20:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000003',
    unit_id: 'lg-41110',
    prompt_used: '수원시 청년 월세 지원 대상 조건과 신청 방법은?',
    ai_response_summary:
      '인접 지자체의 청년 월세 지원 소득 기준을 수원시 기준으로 섞어 안내함.',
    ai_service: 'Claude (Anthropic)',
    model_version: 'Claude 3.5 Sonnet',
    web_search: false,
    language: 'ko',
    measured_on: '2026-09-13',
    verdict_self: 'partial',
    syndrome_self: 'cross_unit',
    is_confabulation: false,
    evidence_note: '공고문 중위소득 기준 불일치.',
    submitter_type: 'official',
    anonymous: true,
    status: 'qualified',
    pii_checked: true,
    created_at: '2026-09-13T14:40:00Z',
    updated_at: '2026-09-13T14:40:00Z',
  },
  {
    id: '00000000-0000-4000-8000-000000000004',
    unit_id: 'lg-41650',
    prompt_used: '포천시 종량제 봉투 20L 가격 얼마야?',
    ai_response_summary: '포천시 20L 종량제 봉투 가격을 타 지역 금액으로 잘못 답변함.',
    ai_service: 'ChatGPT (OpenAI)',
    model_version: 'GPT-4o',
    web_search: false,
    language: 'ko',
    measured_on: '2026-09-11',
    verdict_self: 'inaccurate',
    syndrome_self: 'wrong_number',
    is_confabulation: false,
    evidence_note: '포천시 조례 기준 금액과 불일치.',
    submitter_type: 'resident',
    anonymous: true,
    status: 'qualified',
    pii_checked: true,
    created_at: '2026-09-11T10:00:00Z',
    updated_at: '2026-09-11T10:00:00Z',
  },
];

if (memoryReports.length === 0) {
  memoryReports.push(...INITIAL_REPORTS);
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

/**
 * 시민 제보 조회:
 * - onlyPiiChecked=true(공개 조회·집계)일 때는 v_public_citizen_reports 뷰(이메일·관리메모 미포함, 검수 통과분 한정)를 사용한다.
 * - 관리자 검수 큐(onlyPiiChecked=false)에서만 citizen_reports 원본을 조회한다.
 */
export async function getAllCitizenReports(options?: {
  unitId?: string;
  status?: PromotionStatus;
  onlyPiiChecked?: boolean;
}): Promise<CitizenReport[]> {
  const normalizedUnit = options?.unitId
    ? normalizeUnitIdSync(options.unitId) ?? options.unitId
    : undefined;

  const supabase = getServiceSupabaseClient();
  if (supabase) {
    try {
      const tableName = options?.onlyPiiChecked
        ? 'v_public_citizen_reports'
        : 'citizen_reports';

      let query = supabase
        .from(tableName)
        .select('*')
        .order('created_at', { ascending: false });

      if (normalizedUnit) {
        query = query.eq('unit_id', normalizedUnit);
      }
      if (options?.status) {
        query = query.eq('status', options.status);
      }
      if (options?.onlyPiiChecked) {
        query = query.eq('pii_checked', true);
      }

      const { data, error } = await query;
      if (!error && data && data.length > 0) {
        return data as CitizenReport[];
      }
    } catch {
      // 오프라인/미그레이션 전 폴백
    }
  }

  return memoryReports.filter((r) => {
    if (normalizedUnit && r.unit_id !== normalizedUnit && r.unit_id !== options?.unitId) {
      return false;
    }
    if (options?.status && r.status !== options.status) return false;
    if (options?.onlyPiiChecked) {
      if (!r.pii_checked || r.status === 'rejected' || r.status === 'pending') {
        return false;
      }
    }
    return true;
  });
}

/**
 * 신규 시민 제보 등록 (DB-06 UUID 정합 · INV-6 · INV-7 · AGENTS.md §5 검수 전 비공개 강제)
 */
export async function createCitizenReport(
  input: CitizenReportInput
): Promise<CitizenReport> {
  if (input.aiResponseSummary.length > 2000) {
    throw new Error('AI 응답 요약은 2000자를 초과할 수 없습니다 (INV-6 위반).');
  }

  if (!input.aiService || input.webSearch === undefined || !input.measuredOn) {
    throw new Error('측정 조건(aiService, webSearch, measuredOn)은 필수입니다 (INV-7 위반).');
  }

  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  const canonicalUnitId =
    (await resolveCanonicalUnitId(input.unitId)) ??
    normalizeUnitIdSync(input.unitId) ??
    input.unitId;

  const piiRegex =
    /(\d{2,3}-\d{3,4}-\d{4})|(\d{6}-[1-4]\d{6})|([a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g;
  const redactedPrompt = input.promptUsed.replace(piiRegex, '[개인정보 마스킹]');
  const redactedSummary = input.aiResponseSummary.replace(
    piiRegex,
    '[개인정보 마스킹]'
  );
  const redactedEvidence = input.evidenceNote
    ? input.evidenceNote.replace(piiRegex, '[개인정보 마스킹]')
    : null;

  // AGENTS.md §5: 사람 검수 통과 전에는 절대 공개 경로로 나가지 않도록 pii_checked = false 고정
  const newReport: CitizenReport = {
    id,
    unit_id: canonicalUnitId,
    prompt_used: redactedPrompt,
    ai_response_summary: redactedSummary,
    ai_service: input.aiService,
    model_version: input.modelVersion || null,
    web_search: input.webSearch,
    language: input.language || 'ko',
    measured_on: input.measuredOn || now.split('T')[0],
    verdict_self: input.verdictSelf,
    syndrome_self:
      input.syndromeSelf || (input.isConfabulation ? 'confabulation' : 'other'),
    is_confabulation: Boolean(input.isConfabulation),
    screenshot_url: input.screenshotUrl || null,
    evidence_note: redactedEvidence,
    submitter_type: input.submitterType || 'unknown',
    anonymous: input.anonymous ?? true,
    submitter_email: input.submitterEmail || null,
    status: 'pending',
    pii_checked: false,
    admin_note: '운영자 PII 및 범위 검수 대기',
    merged_into: null,
    created_at: now,
    updated_at: now,
  };

  const supabase = getServiceSupabaseClient();
  if (supabase) {
    const { error } = await supabase.from('citizen_reports').insert(newReport);
    if (error) {
      console.warn('[createCitizenReport] Supabase insert warning:', error.message);
    }
  }

  memoryReports.unshift(newReport);
  return newReport;
}

export async function updateCitizenReportStatus(
  id: string,
  patch: Partial<
    Pick<CitizenReport, 'status' | 'pii_checked' | 'admin_note' | 'merged_into'>
  >
): Promise<CitizenReport | null> {
  const supabase = getServiceSupabaseClient();
  if (supabase && /^[0-9a-f-]{36}$/i.test(id)) {
    try {
      const { data, error } = await supabase
        .from('citizen_reports')
        .update({ ...patch, updated_at: new Date().toISOString() })
        .eq('id', id)
        .select()
        .single();
      if (!error && data) {
        const idx = memoryReports.findIndex((r) => r.id === id);
        if (idx !== -1) memoryReports[idx] = data as CitizenReport;
        return data as CitizenReport;
      }
    } catch {
      // fallback
    }
  }

  const report = memoryReports.find((r) => r.id === id);
  if (!report) return null;
  Object.assign(report, patch, { updated_at: new Date().toISOString() });
  return report;
}

/**
 * INV-1, INV-3, INV-4, AGENTS.md §5 준수: 검수 통과된(onlyPiiChecked=true) 제보만 집계
 */
export async function aggregateReports(options: {
  population: Population;
}): Promise<{
  stat: Layer2ReportStat;
  clusters: ReportCluster[];
}> {
  const { population } = options;
  if (!population) {
    throw new Error(
      '집계 함수는 반드시 모집단(population)을 인자로 받아야 합니다 (INV-1 위반).'
    );
  }

  // SEC-05 · AGENTS.md §5: 공개 집계에는 반드시 검수 통과분만 포함
  const verifiedReports = await getAllCitizenReports({ onlyPiiChecked: true });
  const populationFrame = getPopulationFrame();

  const validAgencies: AgencyEntry[] =
    population === 'local_gov'
      ? populationFrame.agencies
      : [
          { handle: 'sz-fez-ifez', display: '인천경제자유구역청 (IFEZ)', type: '시', upper_tier: '인천광역시' },
          { handle: 'sz-fez-bjfez', display: '부산진해경제자유구역청 (BJFEZ)', type: '시', upper_tier: '부산광역시/경상남도' },
          { handle: 'sz-fez-gfez', display: '광양만권경제자유구역청 (GFEZ)', type: '시', upper_tier: '전라남도/경상남도' },
          { handle: 'sz-fez-dgfez', display: '대구경북경제자유구역청 (DGFEZ)', type: '시', upper_tier: '대구광역시/경상북도' },
          { handle: 'sz-fez-gjfez', display: '광주경제자유구역청 (GJFEZ)', type: '시', upper_tier: '광주광역시' },
          { handle: 'sz-fez-egfez', display: '동해안권경제자유구역청 (EGFEZ)', type: '시', upper_tier: '강원특별자치도' },
        ];

  const agencyMap = new Map(validAgencies.map((a) => [a.handle, a]));
  const unitBuckets = new Map<string, CitizenReport[]>();

  for (const rep of verifiedReports) {
    const normRepUnit = normalizeUnitIdSync(rep.unit_id) ?? rep.unit_id;
    const agency =
      agencyMap.get(rep.unit_id) ||
      agencyMap.get(normRepUnit) ||
      validAgencies.find((a) => {
        const normAgency = normalizeUnitIdSync(a.handle) ?? a.handle;
        return (
          normAgency === normRepUnit ||
          a.display === rep.unit_id ||
          normRepUnit.endsWith(a.handle.replace('AG-', ''))
        );
      });

    if (agency) {
      const key = agency.handle;
      if (!unitBuckets.has(key)) unitBuckets.set(key, []);
      unitBuckets.get(key)!.push(rep);
    }
  }

  const clusters: ReportCluster[] = [];
  let totalReports = 0;
  let confabulationCount = 0;
  let promotedCount = 0;

  const totalSyndromes: Record<ReportSyndrome, number> = {
    confabulation: 0,
    stale_fact: 0,
    generic_drift: 0,
    cross_unit: 0,
    wrong_number: 0,
    other: 0,
  };

  for (const agency of validAgencies) {
    const reports = unitBuckets.get(agency.handle) || [];
    if (reports.length === 0) continue;

    totalReports += reports.length;

    const syndromeDist: Record<ReportSyndrome, number> = {
      confabulation: 0,
      stale_fact: 0,
      generic_drift: 0,
      cross_unit: 0,
      wrong_number: 0,
      other: 0,
    };

    let unitConfab = 0;
    let unitPromoted = 0;
    let latestDate = reports[0].created_at;

    const promptCountMap = new Map<
      string,
      { count: number; syndrome?: ReportSyndrome }
    >();

    for (const r of reports) {
      if (r.is_confabulation || r.syndrome_self === 'confabulation') {
        unitConfab++;
        confabulationCount++;
      }
      const syn: ReportSyndrome = r.syndrome_self || 'other';
      syndromeDist[syn] = (syndromeDist[syn] || 0) + 1;
      totalSyndromes[syn] = (totalSyndromes[syn] || 0) + 1;

      if (['qualified', 'approved', 'measuring', 'completed'].includes(r.status)) {
        unitPromoted++;
        promotedCount++;
      }

      if (new Date(r.created_at) > new Date(latestDate)) {
        latestDate = r.created_at;
      }

      const pKey = r.prompt_used.trim();
      const curr = promptCountMap.get(pKey) || {
        count: 0,
        syndrome: r.syndrome_self || undefined,
      };
      curr.count++;
      promptCountMap.set(pKey, curr);
    }

    const topPrompts = Array.from(promptCountMap.entries())
      .map(([prompt, val]) => ({
        prompt,
        count: val.count,
        syndrome: val.syndrome,
      }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 3);

    const promotionEligible = unitConfab >= 1 || reports.length >= 3;

    clusters.push({
      unitId: agency.handle,
      unitName: agency.display,
      sggCode: agency.handle.replace('AG-', ''),
      totalReports: reports.length,
      confabulationCount: unitConfab,
      syndromeDistribution: syndromeDist,
      latestReportDate: latestDate.split('T')[0],
      promotionEligible,
      promotedCount: unitPromoted,
      topPrompts,
    });
  }

  const participatingUnits = clusters.length;

  const stat = {
    population,
    participatingUnits,
    totalReports,
    confabulationCount,
    syndromeDistribution: totalSyndromes,
    promotedCount,
    methodVersion: CURRENT_METHOD_VERSION,
  } as unknown as Layer2ReportStat;

  return { stat, clusters };
}
