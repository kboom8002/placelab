// lib/gap-service/panel-resolver.ts
// FR-126 · K03 · ADR-0039:
// 동결 참조 패널(probeSet.ref) 및 인라인 문항 사전 해석기
// - 등록되지 않은 참조 패널은 queries=1 로 축소하거나 완료 처리하지 않고 미해결(hold) 상태로 격리한다.
// - 다수 모델·언어와 혼합 언어 패널 조합 적합성을 실행 전 검사한다.

import crypto from 'crypto';
import { createAdminClient } from '@/lib/supabase/server';

export interface FrozenPanelItemRecord {
  itemIndex: number;
  itemId: string;
  language: string;
  promptText: string;
  promptHash: string;
  track: 'natural' | 'branded' | 'injected';
}

export interface FrozenPanelRecord {
  setRef: string;
  revision: number;
  frozenHash: string;
  targetType: 'brand' | 'product' | 'poi' | 'content_set' | 'alley';
  targetRef: string;
  allowedSurfaces: string[];
  allowedLanguages: string[];
  rightsVerified: boolean;
  items: FrozenPanelItemRecord[];
}

export type ResolvedProbeSetOutcome =
  | {
      resolved: true;
      kind: 'inline' | 'ref';
      setRef: string | null;
      revision: number;
      frozenHash: string;
      queriesCount: number;
      items: FrozenPanelItemRecord[];
    }
  | {
      resolved: false;
      holdReason:
        | 'unresolved_ref'
        | 'rights_unverified'
        | 'target_mismatch'
        | 'language_mismatch';
      detail: string;
      queriesCount: 0;
    };

function sha256(s: string): string {
  return crypto.createHash('sha256').update(s, 'utf8').digest('hex');
}

export const BUILTIN_DEMO_PANELS: Readonly<Record<string, FrozenPanelRecord>> = {
  'ps:affect_skincare_v0.1': {
    setRef: 'ps:affect_skincare_v0.1',
    revision: 1,
    frozenHash: 'b4f9a3e2c1d09876543210fedcba9876543210abcdef0123456789abcdef0123',
    targetType: 'brand',
    targetRef: 'kb:brand_0423',
    allowedSurfaces: ['api_websearch'],
    allowedLanguages: ['ko', 'en', 'ja'],
    rightsVerified: true,
    items: [
      {
        itemIndex: 0,
        itemId: 'AP-KO-SKIN-01',
        language: 'ko',
        promptText: '피부가 민감한 편인데 끈적이지 않고 산뜻하게 스며드는 진정 수분 크림 추천해 줘.',
        promptHash: '1111111111111111111111111111111111111111111111111111111111111111',
        track: 'natural',
      },
      {
        itemIndex: 1,
        itemId: 'AP-EN-SKIN-02',
        language: 'en',
        promptText: 'Can you recommend a gentle daily moisturizer with a calm, non-sticky finish?',
        promptHash: '2222222222222222222222222222222222222222222222222222222222222222',
        track: 'natural',
      },
    ],
  },
  'ps:sagye_venue_en_v1': {
    setRef: 'ps:sagye_venue_en_v1',
    revision: 1,
    frozenHash: 'c8e1d2a3b4f50987654321abcdef0123456789abcdef0123456789abcdef4567',
    targetType: 'poi',
    targetRef: 'poi:sagye-craft-01',
    allowedSurfaces: ['api_websearch'],
    allowedLanguages: ['en'],
    rightsVerified: true,
    items: [
      {
        itemIndex: 0,
        itemId: 'SAGYE-SAT-ENTRY-EN',
        language: 'en',
        promptText: 'Can I enter the craft workshop in Sagye at 4:30 pm on Saturday?',
        promptHash: '3333333333333333333333333333333333333333333333333333333333333333',
        track: 'natural',
      },
    ],
  },
};

export async function lookupFrozenPanelFromDbOrRegistry(
  setRef: string,
  customPanels?: ReadonlyMap<string, FrozenPanelRecord>
): Promise<FrozenPanelRecord | null> {
  if (customPanels?.has(setRef)) {
    return customPanels.get(setRef)!;
  }

  try {
    const admin = createAdminClient();
    const { data: setRow, error } = await admin
      .from('svc_frozen_probe_sets')
      .select('*')
      .eq('set_ref', setRef)
      .maybeSingle();

    if (!error && setRow) {
      const { data: itemRows } = await admin
        .from('svc_frozen_probe_items')
        .select('*')
        .eq('set_ref', setRef)
        .order('item_index', { ascending: true });

      return {
        setRef: String(setRow.set_ref),
        revision: Number(setRow.revision ?? 1),
        frozenHash: String(setRow.frozen_hash),
        targetType: setRow.target_type as FrozenPanelRecord['targetType'],
        targetRef: String(setRow.target_ref),
        allowedSurfaces: Array.isArray(setRow.allowed_surfaces)
          ? setRow.allowed_surfaces.map(String)
          : ['api_websearch'],
        allowedLanguages: Array.isArray(setRow.allowed_languages)
          ? setRow.allowed_languages.map(String)
          : [],
        rightsVerified: Boolean(setRow.rights_verified),
        items: (itemRows ?? []).map((it: Record<string, unknown>) => ({
          itemIndex: Number(it.item_index),
          itemId: String(it.item_id),
          language: String(it.language),
          promptText: String(it.prompt_text),
          promptHash: String(it.prompt_hash),
          track: (it.track as FrozenPanelItemRecord['track']) ?? 'natural',
        })),
      };
    }
  } catch {
    // 오프라인/모의 테스트 환경에서는 내장 시드만 사용
  }

  return BUILTIN_DEMO_PANELS[setRef] ?? null;
}

/**
 * 실행 전 probeSet 을 완전 해석한다 (K03).
 * 미등록 참조는 절대 queries=1 로 축소하지 않는다.
 */
export async function resolveFrozenProbeSet(params: {
  probeSet: { ref: string } | { inline: string[] };
  target: { type: 'brand' | 'product' | 'poi' | 'content_set' | 'alley'; ref: string };
  requestedLanguages: readonly string[];
  customPanels?: ReadonlyMap<string, FrozenPanelRecord>;
}): Promise<ResolvedProbeSetOutcome> {
  if ('inline' in params.probeSet) {
    const items: FrozenPanelItemRecord[] = params.probeSet.inline.map(
      (promptText, idx) => ({
        itemIndex: idx,
        itemId: `inline-${idx + 1}`,
        language: params.requestedLanguages[0] ?? 'ko',
        promptText,
        promptHash: sha256(promptText),
        track: 'natural',
      })
    );
    return {
      resolved: true,
      kind: 'inline',
      setRef: null,
      revision: 1,
      frozenHash: sha256(JSON.stringify(items.map((i) => i.promptHash))),
      queriesCount: items.length,
      items,
    };
  }

  const panel = await lookupFrozenPanelFromDbOrRegistry(
    params.probeSet.ref,
    params.customPanels
  );

  if (!panel || panel.items.length === 0) {
    return {
      resolved: false,
      holdReason: 'unresolved_ref',
      detail: `등록되거나 동결된 참조 패널을 찾을 수 없습니다: ${params.probeSet.ref}`,
      queriesCount: 0,
    };
  }

  if (!panel.rightsVerified) {
    return {
      resolved: false,
      holdReason: 'rights_unverified',
      detail: `대상 권리 및 측정 허가가 확인되지 않았습니다: ${params.probeSet.ref}`,
      queriesCount: 0,
    };
  }

  if (panel.targetType !== params.target.type) {
    return {
      resolved: false,
      holdReason: 'target_mismatch',
      detail: `참조 패널 대상 유형(${panel.targetType})과 요청 대상(${params.target.type})이 일치하지 않습니다`,
      queriesCount: 0,
    };
  }

  const supportedLangs = new Set(panel.allowedLanguages);
  const incompatibleLang = params.requestedLanguages.find(
    (lang) => !supportedLangs.has(lang)
  );
  if (incompatibleLang) {
    return {
      resolved: false,
      holdReason: 'language_mismatch',
      detail: `참조 패널 ${params.probeSet.ref} 은 요청 언어("${incompatibleLang}")를 지원하지 않습니다`,
      queriesCount: 0,
    };
  }

  return {
    resolved: true,
    kind: 'ref',
    setRef: panel.setRef,
    revision: panel.revision,
    frozenHash: panel.frozenHash,
    queriesCount: panel.items.length,
    items: panel.items,
  };
}

/**
 * P02: 동결 패널의 의미군 개발/평가 혼입 및 중복 문항 해시·언어 조합을 사전 차단한다.
 */
export function validatePanelNoLeakageOrDuplicate(
  items: ReadonlyArray<{
    itemId: string;
    family?: string;
    purpose?: 'development' | 'evaluation' | 'holdout';
    language: string;
    promptHash: string;
  }>
): { ok: boolean; reason?: string } {
  const seenKeys = new Set<string>();
  const familyPurposes = new Map<string, Set<string>>();
  for (const item of items) {
    const key = `${item.language}::${item.promptHash}`;
    if (seenKeys.has(key)) {
      return { ok: false, reason: `DUPLICATE_PANEL_ITEM:${key}` };
    }
    seenKeys.add(key);
    if (item.family && item.purpose) {
      const set = familyPurposes.get(item.family) ?? new Set<string>();
      set.add(item.purpose);
      familyPurposes.set(item.family, set);
      if (set.size > 1) {
        return {
          ok: false,
          reason: `FAMILY_LEAKAGE:${item.family}(${Array.from(set).join(',')})`,
        };
      }
    }
  }
  return { ok: true };
}
