// lib/jeongdap/probe-repository.ts
// FR-121 · INV-6 ~ INV-10 · INV-13 · INV-16 · INV-17:
// 모두의 정답노트 정본(probe_sets / probe_instances / probe_runs / probe_answers / probe_judgments / observe_mentions) 실DB 리포지토리

import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/server';
import {
  buildPrecisionResponsesPayload,
  computeFourWeekWindowStateIfAppeared,
  computeOfficialSourceRate,
  filterOutDisasterItems,
  filterWeatherMapAppearingUnits,
  groupAndSortBandEntries,
  JEONGDAP_METHOD_VERSION,
} from './index';
import type { BandUnitEntry, WindowState } from './types';

export interface PersistProbeTrialInput {
  roundId: string;
  setId: string;
  instanceId: string;
  rep: number;
  aiService: string;
  modelVersion: string;
  webSearch: boolean;
  language: string;
  measuredOn: string;
  rawAnswerText: string;
  minimalQuote?: string;
  s1InSearch: boolean;
  s2Cited: boolean;
  s3FirstOfficial: boolean;
  s4Verdict: 'matched' | 'wrong' | 'unverifiable' | 'not_cited' | 'supply_gap' | 'not_applicable';
  harmRiskFlag: boolean;
  disaster?: boolean;
}

/**
 * INV-6 · INV-7 · INV-9 · INV-10:
 * 동결(frozen=true) 문항 세트 여부를 검증하고, 공개 테이블에는 원문 전문 대신 SHA-256 해시와 최소 인용만 회차(rep)별로 적재한다.
 */
export async function persistProbeTrialResult(
  input: PersistProbeTrialInput
): Promise<{ runId: string; answerHash: string }> {
  if (!input.aiService || input.webSearch === undefined || !input.measuredOn) {
    throw new Error('측정 조건(aiService, webSearch, measuredOn) 누락 (INV-7)');
  }
  if (!Number.isInteger(input.rep) || input.rep < 1) {
    throw new Error('회차(rep >= 1)는 개별 행으로 저장해야 합니다 (INV-9)');
  }

  const admin = createAdminClient();

  // INV-10: 동결된(frozen = true) 문항 세트인지 확인
  const { data: pset, error: psetErr } = await admin
    .from('probe_sets')
    .select('id, frozen, method_version')
    .eq('id', input.setId)
    .maybeSingle();

  if (psetErr || !pset || !pset.frozen) {
    throw new Error(
      `동결(frozen=true)되지 않은 문항 세트(${input.setId})는 정식 기록으로 적재할 수 없습니다 (INV-10)`
    );
  }

  const answerHash = crypto
    .createHash('sha256')
    .update(input.rawAnswerText, 'utf8')
    .digest('hex');

  const safeMinimalQuote = (input.minimalQuote ?? input.rawAnswerText.slice(0, 180)).slice(
    0,
    240
  );

  const { data: runRow, error: runErr } = await admin
    .from('probe_runs')
    .insert({
      round_id: input.roundId,
      set_id: input.setId,
      method_version: pset.method_version || JEONGDAP_METHOD_VERSION,
      ai_service: input.aiService,
      model_version: input.modelVersion,
      web_search: input.webSearch,
      language: input.language || 'ko',
      measured_on: input.measuredOn,
    })
    .select('id')
    .single();

  if (runErr || !runRow) {
    throw new Error(`probe_runs 저장 실패: ${runErr?.message ?? 'no id'}`);
  }

  const runId = String(runRow.id);

  const { data: ansRow, error: ansErr } = await admin
    .from('probe_answers')
    .insert({
      run_id: runId,
      instance_id: input.instanceId,
      rep: input.rep,
      raw_hash: answerHash,
      minimal_quote: safeMinimalQuote,
    })
    .select('id')
    .single();

  if (ansErr || !ansRow) {
    throw new Error(`probe_answers 저장 실패: ${ansErr?.message ?? 'no id'}`);
  }

  const { error: jErr } = await admin.from('probe_judgments').insert({
    answer_id: ansRow.id,
    s1_in_search: input.s1InSearch,
    s2_cited: input.s2Cited,
    s3_first_official: input.s3FirstOfficial,
    s4_verdict: input.s4Verdict,
    harm_risk: input.harmRiskFlag,
    judged_by: 'auto_rule',
  });

  if (jErr) {
    throw new Error(`probe_judgments 저장 실패: ${jErr.message}`);
  }

  return { runId, answerHash };
}

/**
 * INV-15: observe_mentions 최근 4주 집계를 조회하여 '안정'·'신규' 상태 지역만 반환한다 (미등장 목록 미생성).
 */
export async function queryAppearingWeatherUnits(params?: {
  population?: 'metro' | 'basic' | 'special_zone';
}): Promise<Array<{ unitId: string; state: WindowState }>> {
  try {
    const admin = createAdminClient();
    const { data: mentions, error } = await admin
      .from('observe_mentions')
      .select('unit_id, week_index, hit_count, population')
      .order('created_at', { ascending: false })
      .limit(500);

    if (error || !mentions || mentions.length === 0) {
      return [];
    }

    const byUnit = new Map<string, [number, number, number, number]>();
    for (const row of mentions as Array<Record<string, unknown>>) {
      if (params?.population && row.population && row.population !== params.population) {
        continue;
      }
      const uid = String(row.unit_id ?? '');
      if (!uid) continue;
      const wk = Number(row.week_index ?? 0);
      if (wk < 0 || wk > 3) continue;
      const arr = byUnit.get(uid) ?? [0, 0, 0, 0];
      arr[wk] += Number(row.hit_count ?? 1);
      byUnit.set(uid, arr);
    }

    const computed = Array.from(byUnit.entries()).map(([unitId, hits]) => ({
      unitId,
      state: computeFourWeekWindowStateIfAppeared({ weeklyHits: hits }),
    }));

    return filterWeatherMapAppearingUnits(computed);
  } catch {
    return [];
  }
}

/**
 * INV-14 · INV-16: 재난 문항(disaster=true)을 제외하고 특정 단위의 공식 근거율·피해 위험 건수를 조회 시점에 산출한다.
 */
export async function queryUnitPublicMetricPair(unitId: string) {
  try {
    const admin = createAdminClient();
    const { data, error } = await admin
      .from('probe_instances')
      .select(
        'instance_id, disaster, probe_answers(rep, probe_judgments(s1_in_search, s2_cited, s3_first_official, s4_verdict, harm_risk))'
      )
      .eq('unit_id', unitId)
      .eq('holdout', false)
      .eq('disaster', false);

    if (error || !data || data.length === 0) {
      return null;
    }

    const safeItems = filterOutDisasterItems(
      data as Array<{
        instance_id: string;
        disaster?: boolean;
        probe_answers?: Array<{
          rep: number;
          probe_judgments?: Array<{
            s1_in_search: boolean;
            s2_cited: boolean;
            s3_first_official: boolean;
            s4_verdict: string;
            harm_risk: boolean;
          }>;
        }>;
      }>
    );

    const stageRows = safeItems.flatMap((inst) =>
      (inst.probe_answers ?? []).flatMap((ans) =>
        (ans.probe_judgments ?? []).map((j) => ({
          s1AppearedInSearch: Boolean(j.s1_in_search),
          s2CitedByAi: Boolean(j.s2_cited),
          s3FirstCitationOfficial: Boolean(j.s3_first_official),
          s4Candidate:
            j.s4_verdict === 'matched'
              ? ('match_candidate' as const)
              : ('mismatch_candidate' as const),
          supplyGap: j.s4_verdict === 'supply_gap',
          notApplicable: j.s4_verdict === 'not_applicable',
          harmRisk: Boolean(j.harm_risk),
        }))
      )
    );

    if (stageRows.length === 0) return null;

    const rateInfo = computeOfficialSourceRate(stageRows as any);
    const harmRiskCount = stageRows.filter((r) => r.harmRisk).length;

    return {
      officialSourceRate: rateInfo,
      harmRiskCount,
      trialCount: stageRows.length,
    };
  } catch {
    return null;
  }
}

export async function queryPopulationBands(population: 'metro' | 'basic') {
  try {
    const admin = createAdminClient();
    const { data: boundaries } = await admin
      .from('band_boundaries')
      .select('high_min_rate, mid_min_rate, method_version')
      .eq('population', population)
      .order('locked_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    const entries: BandUnitEntry[] = [];
    return {
      thresholds: boundaries ?? null,
      bands: groupAndSortBandEntries(entries, population),
    };
  } catch {
    return {
      thresholds: null,
      bands: groupAndSortBandEntries([], population),
    };
  }
}

export { buildPrecisionResponsesPayload };
