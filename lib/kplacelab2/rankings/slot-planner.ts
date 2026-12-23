// lib/kplacelab2/rankings/slot-planner.ts
// KRWP01 · KR-04: 동결 필지 세트 판본별 계획 슬롯 생성(미시도 보존) 및 이종 판본 합산 차단

import {
  RevisionMismatchError,
  type PlannedRankingSlot,
  type RankingParcelSetRecord,
} from './types';

export interface RankingEngineTarget {
  engine: string;
  modelVersion: string;
}

export function planSlotsForParcelSet(params: {
  parcelSet: RankingParcelSetRecord;
  engines: readonly RankingEngineTarget[];
  repeats: number;
}): PlannedRankingSlot[] {
  if (!Number.isInteger(params.repeats) || params.repeats < 1) {
    throw new RevisionMismatchError('repeats 는 1 이상의 정수여야 합니다');
  }
  if (params.engines.length === 0) {
    throw new RevisionMismatchError('최소 1개 이상의 engine 대상이 필요합니다');
  }

  const { parcel_set_id, revision, freeze_sha256, parcels } = params.parcelSet.payload;
  const slots: PlannedRankingSlot[] = [];

  for (const parcel of parcels) {
    for (const eng of params.engines) {
      for (let rep = 1; rep <= params.repeats; rep++) {
        const slotId = `${parcel_set_id}::r${revision}::${parcel.parcel_id}::${eng.engine}::${eng.modelVersion}::rep${rep}`;
        slots.push({
          slotId,
          parcelSetId: parcel_set_id,
          revision,
          freezeSha256: freeze_sha256,
          parcelId: parcel.parcel_id,
          chartId: parcel.chart_id,
          locale: parcel.locale,
          market: parcel.market,
          engine: eng.engine,
          modelVersion: eng.modelVersion,
          repeatNo: rep,
          status: 'unattempted',
          unattemptedReason: null,
        });
      }
    }
  }

  return slots;
}

/**
 * 판본이 다른 동결 세트의 관측이 하나로 합산되지 않도록 강제한다.
 */
export function assertSingleParcelSetRevision(
  items: ReadonlyArray<{ parcelSetId: string; revision: number; freezeSha256?: string }>
): { parcelSetId: string; revision: number } {
  if (items.length === 0) {
    throw new RevisionMismatchError('집계할 관측 목록이 비어 있습니다');
  }
  const ref = items[0];
  for (const item of items.slice(1)) {
    if (item.parcelSetId !== ref.parcelSetId) {
      throw new RevisionMismatchError(
        `서로 다른 parcel_set_id 혼입 (${ref.parcelSetId} vs ${item.parcelSetId})`
      );
    }
    if (item.revision !== ref.revision) {
      throw new RevisionMismatchError(
        `서로 다른 revision 혼입 (${ref.parcelSetId} r${ref.revision} vs r${item.revision})`
      );
    }
    if (ref.freezeSha256 && item.freezeSha256 && item.freezeSha256 !== ref.freezeSha256) {
      throw new RevisionMismatchError(
        `동일 판본 내 상이한 freeze_sha256 혼입 (${ref.freezeSha256.slice(0, 12)}… vs ${item.freezeSha256.slice(0, 12)}…)`
      );
    }
  }
  return { parcelSetId: ref.parcelSetId, revision: ref.revision };
}
