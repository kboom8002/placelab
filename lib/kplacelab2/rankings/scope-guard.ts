// lib/kplacelab2/rankings/scope-guard.ts
// KRWP01 · KR-01 · 제안 ADR-0046: K-AI 순위 출력 잠금 플래그 및 공공 측정 범위 분리 가드

import {
  KAI_RANKING_KINDS,
  PublicScopeLeakError,
  RankingPolicyLockedError,
} from './types';

const ALLOWED_KINDS = new Set<string>(KAI_RANKING_KINDS);
const PUBLIC_UNIT_REF_RE = /^(lg|sz|nat|ag)-|^public_unit$/i;

/**
 * ADR-0046 채택 전에는 항상 false 를 반환한다.
 * 프로덕션에서는 테스트 override 를 무시하고 서버 환경변수 두 조건 모두 충족 시에만 true.
 */
export function isKaiRankingOutputUnlocked(override?: boolean): boolean {
  if (
    typeof override === 'boolean' &&
    process.env.NODE_ENV !== 'production' &&
    process.env.VERCEL_ENV !== 'production'
  ) {
    return override;
  }
  return (
    process.env.K_AI_RANKING_ADR0046_ADOPTED === 'true' &&
    process.env.K_AI_RANKING_OUTPUT_UNLOCKED === 'true'
  );
}

export function assertRankingOutputUnlocked(override?: boolean): void {
  if (!isKaiRankingOutputUnlocked(override)) {
    throw new RankingPolicyLockedError();
  }
}

/**
 * K-AI 순위 범위(kpop/kbeauty/kpoi) 검증 및 공공 단위 식별자 유입 차단.
 */
export function assertRankingScopeBoundary(params: {
  rankingKind?: string;
  entityRef?: string | null;
  scopeId?: string | null;
}): void {
  if (params.rankingKind !== undefined && !ALLOWED_KINDS.has(params.rankingKind)) {
    throw new PublicScopeLeakError(
      `허용되지 않는 순위 범위입니다: "${params.rankingKind}" (허용: kpop, kbeauty, kpoi)`
    );
  }
  if (params.entityRef && PUBLIC_UNIT_REF_RE.test(params.entityRef.trim())) {
    throw new PublicScopeLeakError(
      `공공기관 단위 참조("${params.entityRef}")는 K-AI 순위 범위 대상이 아닙니다`
    );
  }
  if (params.scopeId && PUBLIC_UNIT_REF_RE.test(params.scopeId.trim())) {
    throw new PublicScopeLeakError(
      `공공기관 scope_id("${params.scopeId}")는 K-AI 순위 범위에서 사용할 수 없습니다`
    );
  }
}
