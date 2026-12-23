// lib/kplacelab2/origin-guard.ts
// P01 · FR-130 · ADR-0042: 시연(synthetic) · 재현(replay) · 실측(live) 원천 격리 가드

export type DataOrigin = 'synthetic' | 'replay' | 'live';

export interface OriginScopedRecord {
  origin: DataOrigin;
}

export class OriginIsolationError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'OriginIsolationError';
  }
}

/**
 * 실측 조회/집계 창에 synthetic 또는 replay 행이 섞이면 즉시 차단한다 (QA-01).
 */
export function assertLiveOriginOnly<T extends OriginScopedRecord>(
  records: readonly T[],
  context = '실측 집계'
): T[] {
  const nonLive = records.filter((r) => r.origin !== 'live');
  if (nonLive.length > 0) {
    throw new OriginIsolationError(
      'NON_LIVE_ORIGIN_CONTAMINATION',
      `[${context}] 실측 창에 비실측(${nonLive.map((r) => r.origin).join(', ')}) 데이터가 ${nonLive.length}건 혼입되어 조회·집계·출력을 차단합니다 (P01)`
    );
  }
  return [...records];
}

/**
 * 내보내기 대상 검증: synthetic 데이터는 외부·고객·공개 내보내기에서 절대 차단한다 (QA-01).
 */
export function assertExportableOrigin(
  origin: DataOrigin,
  audience: 'public' | 'client' | 'audit' | 'medical_private'
): void {
  if (origin === 'synthetic') {
    throw new OriginIsolationError(
      'SYNTHETIC_EXPORT_BLOCKED',
      `시연 전용(synthetic) 자료는 ${audience} 내보내기가 차단됩니다 (P01)`
    );
  }
  if (origin === 'replay' && audience !== 'audit') {
    throw new OriginIsolationError(
      'REPLAY_PUBLIC_EXPORT_BLOCKED',
      `오프라인 대역(replay) 자료는 감사용(audit) 외 ${audience} 내보내기가 허용되지 않습니다 (P01)`
    );
  }
}

/**
 * P01 / QA-02: 실행 증거(채택 시도 또는 확정 관측 건)가 0건이면 완료 상태를 표시하지 않는다.
 */
export function canDisplayCompletedRun(params: {
  validCount: number;
  evidenceCount: number;
  origin: DataOrigin;
}): boolean {
  if (params.origin === 'synthetic') return false;
  return params.validCount > 0 && params.evidenceCount > 0;
}

export function describeMeasurementViewStatus(params: {
  origin: DataOrigin;
  validCount: number;
  evidenceCount: number;
}): {
  statusLabel: '측정 전 (실측 0건)' | '시연 전용 (비실측)' | '대역 검증 완료 (비공개)' | '실측 관측';
  exportAllowed: boolean;
  isMeasured: boolean;
} {
  if (params.origin === 'synthetic') {
    return {
      statusLabel: '시연 전용 (비실측)',
      exportAllowed: false,
      isMeasured: false,
    };
  }
  if (params.validCount <= 0 || params.evidenceCount <= 0) {
    return {
      statusLabel: '측정 전 (실측 0건)',
      exportAllowed: false,
      isMeasured: false,
    };
  }
  if (params.origin === 'replay') {
    return {
      statusLabel: '대역 검증 완료 (비공개)',
      exportAllowed: false,
      isMeasured: false,
    };
  }
  return {
    statusLabel: '실측 관측',
    exportAllowed: true,
    isMeasured: true,
  };
}
