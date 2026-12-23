// lib/kbrandlab/local/repository.ts
// FR-93 ~ FR-96 · FR-130 · ADR-0025 · P01:
// 로컬레이다(kbl_local_*) 실DB 조회 리포지토리 및 시드 미리보기/미측정 구분기
// 공익 트랙(units, probe_*)과 테이블·집계를 절대 혼합하지 않는다.

import { createAdminClient } from '@/lib/supabase/server';

export interface LocalCohortDbSummary {
  dataOrigin: 'database_measured' | 'unmeasured' | 'seed_preview_non_measured';
  cohortsCount: number;
  shopsCount: number;
  factResultsCount: number;
  latestMeasuredOn: string | null;
}

export async function getLocalRadarDbStatus(
  cohortId?: string
): Promise<LocalCohortDbSummary> {
  try {
    const admin = createAdminClient();
    let shopQuery = admin
      .from('kbl_local_shops')
      .select('*', { count: 'exact', head: true });
    if (cohortId) {
      shopQuery = shopQuery.eq('cohort_id', cohortId);
    }

    const [
      { count: cohortsCount },
      { count: shopsCount },
      { count: factResultsCount },
      { data: latestRow },
    ] = await Promise.all([
      admin
        .from('kbl_local_cohorts')
        .select('*', { count: 'exact', head: true })
        .eq('active', true),
      shopQuery,
      admin
        .from('kbl_local_fact_results')
        .select('*', { count: 'exact', head: true }),
      admin
        .from('kbl_local_fact_results')
        .select('measured_on, created_at')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle(),
    ]);

    const resultsN = factResultsCount ?? 0;
    const latestMeasuredOn =
      resultsN > 0 && latestRow
        ? String(
            (latestRow as Record<string, unknown>).measured_on ??
              (latestRow as Record<string, unknown>).created_at ??
              ''
          ).slice(0, 10) || null
        : null;

    return {
      dataOrigin: resultsN > 0 ? 'database_measured' : 'unmeasured',
      cohortsCount: cohortsCount ?? 0,
      shopsCount: shopsCount ?? 0,
      factResultsCount: resultsN,
      latestMeasuredOn,
    };
  } catch {
    return {
      dataOrigin: 'unmeasured',
      cohortsCount: 0,
      shopsCount: 0,
      factResultsCount: 0,
      latestMeasuredOn: null,
    };
  }
}
