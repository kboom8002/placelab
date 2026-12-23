// lib/kplacelab2/rankings/agency-portal.ts
// KRWP03 · KR-S05 · 기획사 오답 진단 (로그인 전 건수만, 로그인 후 타 기획사 격리 · 미성년 그룹 단위만)

import {
  AgencyAccessForbiddenError,
  MinorIndividualRankingForbiddenError,
} from './types';

export interface PreLoginAgencyErrorSummary {
  cycleId: string;
  locale: string;
  dataKind: 'calculated';
  totalErrors: number;
  errorTypeCounts: Record<string, number>;
  notice: string;
}

export function buildPreLoginAgencyErrorCounts(args: {
  cycleId: string;
  locale: string;
  errorTypeCounts: Record<string, number>;
}): PreLoginAgencyErrorSummary {
  const cleanCounts: Record<string, number> = {};
  let totalErrors = 0;
  for (const [k, v] of Object.entries(args.errorTypeCounts)) {
    const safe = Math.max(0, Math.floor(Number(v) || 0));
    cleanCounts[k] = safe;
    totalErrors += safe;
  }
  return {
    cycleId: args.cycleId,
    locale: args.locale,
    dataKind: 'calculated',
    totalErrors,
    errorTypeCounts: cleanCounts,
    notice: '로그인 전에는 사실 유형별 오답 건수만 보여 주며 응답 원문과 내용은 표시하지 않습니다.',
  };
}

export interface AgencyDiagnosisCase {
  caseId: string;
  errorType: string;
  evidenceRef: string;
  summary: string;
}

export interface AgencyPortalDiagnosisResult {
  agencyId: string;
  cycleId: string;
  entityId: string;
  entityType: 'group' | 'solo';
  cases: AgencyDiagnosisCase[];
  freeCorrectionAvailable: boolean;
}

export function getAgencyPortalDiagnosis(args: {
  actorAgencyId: string;
  targetAgencyId: string;
  cycleId: string;
  entityId: string;
  entityType: 'group' | 'solo';
  isMinor: boolean;
  hasMinorMember: boolean;
  cases: readonly AgencyDiagnosisCase[];
  freeCorrectionUsed?: boolean;
}): AgencyPortalDiagnosisResult {
  if (!args.actorAgencyId || args.actorAgencyId !== args.targetAgencyId) {
    throw new AgencyAccessForbiddenError();
  }
  if (args.entityType === 'solo' && (args.isMinor || args.hasMinorMember)) {
    throw new MinorIndividualRankingForbiddenError();
  }
  return {
    agencyId: args.targetAgencyId,
    cycleId: args.cycleId,
    entityId: args.entityId,
    entityType: args.entityType,
    cases: args.cases.map((c) => ({ ...c })),
    freeCorrectionAvailable: !args.freeCorrectionUsed,
  };
}
