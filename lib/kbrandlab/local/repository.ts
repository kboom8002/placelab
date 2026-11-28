// lib/kbrandlab/local/repository.ts
// FR-93 ~ FR-96 · ADR-0025: 로컬레이다(kbl_local_*) 실DB 조회 리포지토리 및 시드 미리보기 구분기
// 공익 트랙(units, probe_*)과 테이블·집계를 절대 혼합하지 않는다.

import { createAdminClient } from '@/lib/supabase/server';

export interface LocalCohortDbSummary {
  dataOrigin: 'database_measured' | 'seed_preview_non_measured';
  cohortsCount: number;
  shopsCount: number;
  factResultsCount: number;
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

    const [{ count: cohortsCount }, { count: shopsCount }, { count: factResultsCount }] =
      await Promise.all([
        admin
          .from('kbl_local_cohorts')
          .select('*', { count: 'exact', head: true })
          .eq('active', true),
        shopQuery,
        admin
          .from('kbl_local_fact_results')
          .select('*', { count: 'exact', head: true }),
      ]);

    const resultsN = factResultsCount ?? 0;
    return {
      dataOrigin:
        resultsN > 0 ? 'database_measured' : 'seed_preview_non_measured',
      cohortsCount: cohortsCount ?? 0,
      shopsCount: shopsCount ?? 0,
      factResultsCount: resultsN,
    };
  } catch {
    return {
      dataOrigin: 'seed_preview_non_measured',
      cohortsCount: 0,
      shopsCount: 0,
      factResultsCount: 0,
    };
  }
}
