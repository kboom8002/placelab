// lib/kplacelab2/rankings/prenotice.ts
// KRWP03 · FR-KR-10 · 사전 통지 대상 추리기, 개별 통지 페이로드(타 대상 비노출), 회신 사실 정정 접수

import crypto from 'node:crypto';
import { fileRankingCorrection } from './corrections-ledger';
import type { RankingLedgerStore } from './store';
import type {
  KaiRankingKind,
  PrenoticeNoticePayload,
  PrenoticeReasonCode,
  PrenoticeRecord,
  RankingCorrectionRecord,
} from './types';

export interface PrenoticeCandidate {
  entityId: string;
  entityName: string;
  currentEstimate: number | null;
  currentCiLow?: number | null;
  currentCiHigh?: number | null;
  previousCiLow?: number | null;
  previousCiHigh?: number | null;
  mentionedAsLowInArticle?: boolean;
  brandAccuracyRate?: number;
  brandAccuracyBandMin?: number;
  evidenceCaseCount: number;
}

export interface SelectedPrenoticeTarget {
  entityId: string;
  entityName: string;
  reasonCode: PrenoticeReasonCode;
  currentEstimate: number | null;
  evidenceCaseCount: number;
}

export function selectPrenoticeTargets(
  candidates: readonly PrenoticeCandidate[]
): SelectedPrenoticeTarget[] {
  const out: SelectedPrenoticeTarget[] = [];

  for (const c of candidates) {
    let reasonCode: PrenoticeReasonCode | null = null;
    if (
      typeof c.previousCiLow === 'number' &&
      typeof c.currentCiHigh === 'number' &&
      c.currentCiHigh < c.previousCiLow
    ) {
      reasonCode = 'non_overlapping_drop';
    } else if (c.mentionedAsLowInArticle === true) {
      reasonCode = 'article_low_value_mention';
    } else if (
      typeof c.brandAccuracyRate === 'number' &&
      typeof c.brandAccuracyBandMin === 'number' &&
      c.brandAccuracyRate < c.brandAccuracyBandMin
    ) {
      reasonCode = 'brand_accuracy_below_band';
    }

    if (reasonCode) {
      out.push({
        entityId: c.entityId,
        entityName: c.entityName,
        reasonCode,
        currentEstimate: c.currentEstimate,
        evidenceCaseCount: c.evidenceCaseCount,
      });
    }
  }

  return out;
}

/**
 * 개별 통지 페이로드: 해당 대상 1건의 값과 근거 사례 수만 포함한다. 타 대상 수치는 절대 포함하지 않는다.
 */
export function buildPrenoticePayload(args: {
  target: SelectedPrenoticeTarget;
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  correctionSubmitUrl: string;
  explanationGuide: string;
}): PrenoticeNoticePayload {
  return {
    cycleId: args.cycleId,
    rankingKind: args.rankingKind,
    chartId: args.chartId,
    entityId: args.target.entityId,
    entityName: args.target.entityName,
    reasonCode: args.target.reasonCode,
    currentEstimate: args.target.currentEstimate,
    evidenceCaseCount: args.target.evidenceCaseCount,
    correctionSubmitUrl: args.correctionSubmitUrl,
    explanationGuide: args.explanationGuide,
  };
}

export async function recordPrenoticeReplyAsCorrection(args: {
  prenoticeId: string;
  cycleId: string;
  rankingKind: KaiRankingKind;
  chartId: string;
  cycleSequence: number;
  oldUrl: string;
  reason: string;
  store: RankingLedgerStore;
  nowIso?: string;
}): Promise<RankingCorrectionRecord> {
  const existing = await args.store.listPrenotices(args.cycleId, args.chartId);
  const target = existing.find((p) => p.prenoticeId === args.prenoticeId);
  if (!target) {
    throw new Error(`사전 통지 기록(${args.prenoticeId})을 찾을 수 없습니다`);
  }

  const correction = await fileRankingCorrection(
    {
      correctionId: `kr-corr-${crypto.randomBytes(4).toString('hex')}`,
      cycleId: args.cycleId,
      cycleSequence: args.cycleSequence,
      rankingKind: args.rankingKind,
      chartId: args.chartId,
      oldUrl: args.oldUrl,
      reason: args.reason,
      createdAt: args.nowIso,
    },
    args.store
  );

  const updated: PrenoticeRecord = {
    ...target,
    replyStatus: 'replied_correction_filed',
    replyCorrectionId: correction.correctionId,
  };
  await args.store.savePrenotice(updated);
  return correction;
}
