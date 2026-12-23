// lib/kplacelab2/rankings/place-conflict.ts
// KRWP03 · FR-KR-19 · K-POI 공공 예산 측정 장소 표시 및 관제 고침 상품 제안 차단 연계

import type { RankingLedgerStore } from './store';
import type { ControlTowerPlaceSyncRecord, PlaceConflictFlagRecord } from './types';

export async function markPublicBudgetMeasuredPlace(
  input: {
    placeId: string;
    budgetYear: number;
    publicBudgetMeasured: boolean;
    sourceRef: string;
    recordedAt?: string;
  },
  store: RankingLedgerStore
): Promise<PlaceConflictFlagRecord> {
  const flag: PlaceConflictFlagRecord = {
    placeId: input.placeId,
    budgetYear: Math.floor(input.budgetYear),
    publicBudgetMeasured: input.publicBudgetMeasured,
    sourceRef: input.sourceRef,
    commercialRemediationBlocked: input.publicBudgetMeasured,
    recordedAt: input.recordedAt ?? new Date().toISOString(),
  };
  await store.savePlaceConflictFlag(flag);
  return flag;
}

export function buildControlTowerPlaceRecord(
  flag: PlaceConflictFlagRecord
): ControlTowerPlaceSyncRecord {
  return {
    place_id: flag.placeId,
    budget_year: flag.budgetYear,
    public_budget_measured: flag.publicBudgetMeasured,
    commercial_remediation_blocked: flag.publicBudgetMeasured,
    source_ref: flag.sourceRef,
    recorded_at: flag.recordedAt,
  };
}
