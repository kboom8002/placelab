// lib/units/resolver.ts
// FR-117 · ADR-0022 · INV-1: 4종 단위 식별자(lg-*, AG-*, 5자리 행정코드, 영문 슬러그) 단일 정규화 해석기 및 모집단 판별기

import { createAdminClient } from '@/lib/supabase/server';

const STATIC_UNIT_ALIASES: Readonly<Record<string, string>> = {
  // 과거 오타 코드 교정 (증평군 정본 lg-43745)
  'lg-43770': 'lg-43745',
  '43770': 'lg-43745',

  // 1차 기준 패널 5곳 및 주요 코드 매핑
  guro: 'lg-11530',
  'ag-0017': 'lg-11530',
  suwon: 'lg-41110',
  'ag-0076': 'lg-41110',
  hwaseong: 'lg-41590',
  'ag-0080': 'lg-41590',
  jeungpyeong: 'lg-43745',
  'ag-0171': 'lg-43745',
  gwangju_seo: 'lg-29140',
  'gwangju-seo': 'lg-29140',
  seogwipo: 'lg-50130',
  'ag-50130': 'lg-50130',
  jeju: 'lg-50000',
  'ag-50000': 'lg-50000',
  nonsan: 'lg-44230',
  wando: 'lg-46890',
  yeosu: 'lg-46130',
  gwangyang: 'lg-46230',
  self: 'nat-jeongdap-self',
  'jeongdap-self': 'nat-jeongdap-self',
};

/**
 * 동기 정적 규칙으로 단위 식별자를 표준 PK(lg-*, sz-*, nat-*)로 변환한다.
 */
export function normalizeUnitIdSync(rawId: string | null | undefined): string | null {
  if (!rawId) return null;
  const trimmed = rawId.trim();
  if (!trimmed) return null;

  const lower = trimmed.toLowerCase();
  if (STATIC_UNIT_ALIASES[lower]) {
    return STATIC_UNIT_ALIASES[lower];
  }

  // 5자리 숫자 행정코드 -> lg-{code}
  if (/^\d{5}$/.test(trimmed)) {
    return STATIC_UNIT_ALIASES[trimmed] ?? `lg-${trimmed}`;
  }

  // AG-50130 형태 중 5자리 코드가 내장된 경우
  const ag5 = /^ag-(\d{5})$/i.exec(trimmed);
  if (ag5) {
    return STATIC_UNIT_ALIASES[ag5[1]] ?? `lg-${ag5[1]}`;
  }

  if (/^(lg|sz|nat)-[a-z0-9_-]+$/i.test(trimmed)) {
    return lower;
  }

  return null;
}

/**
 * 정적 규칙 우선 해석 후, 미해결 AG-* 또는 슬러그는 DB unit_id_map / units 에서 조회한다.
 */
export async function resolveCanonicalUnitId(
  rawId: string | null | undefined
): Promise<string | null> {
  const syncResolved = normalizeUnitIdSync(rawId);
  if (syncResolved) return syncResolved;
  if (!rawId || !rawId.trim()) return null;

  const candidate = rawId.trim();
  try {
    const admin = createAdminClient();
    const { data: mapped } = await admin
      .from('unit_id_map')
      .select('unit_id')
      .eq('external_id', candidate)
      .limit(1)
      .maybeSingle();

    if (mapped?.unit_id) {
      return String(mapped.unit_id);
    }

    const { data: byName } = await admin
      .from('units')
      .select('id')
      .or(`id.eq.${candidate},sgg_code.eq.${candidate},name.eq.${candidate}`)
      .limit(1)
      .maybeSingle();

    if (byName?.id) {
      return String(byName.id);
    }
  } catch {
    // DB 미연결 시 null 반환
  }

  return null;
}

/**
 * INV-1: 기초자치단체(227곳) 모집단 필터 — 일반 시·군·자치구('basic')뿐 아니라
 * 기초자치단체 지위를 가진 특례시 5곳('special_city': 수원·성남·고양·용인·창원)을 반드시 포함한다.
 */
export function isBasicMunicipalityUnit(unit: {
  population?: string | null;
  unit_type?: string | null;
  unit_kind?: string | null;
}): boolean {
  if (unit.unit_kind === 'basic' || unit.population === 'basic') {
    return true;
  }
  if (unit.population === 'local_gov') {
    return unit.unit_type === 'basic' || unit.unit_type === 'special_city';
  }
  return false;
}

export function isMetroMunicipalityUnit(unit: {
  population?: string | null;
  unit_type?: string | null;
  unit_kind?: string | null;
}): boolean {
  if (unit.unit_kind === 'metro' || unit.population === 'metro') {
    return true;
  }
  return unit.population === 'local_gov' && unit.unit_type === 'metro';
}
