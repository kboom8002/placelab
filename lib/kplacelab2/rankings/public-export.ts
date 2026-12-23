// lib/kplacelab2/rankings/public-export.ts
// KRWP03 · FR-KR-07, FR-KR-10, FR-KR-13, FR-KR-14 · 승인표 대조 기반 공개 차트 번들 생성

import crypto from 'node:crypto';
import { verifyAndConsumeApprovalToken, type ApprovalSignatureVerifier } from './approval-gate';
import { assertRankingOutputUnlocked } from './scope-guard';
import { buildChartSubjectRef } from './stability-gate';
import type { RankingLedgerStore } from './store';
import {
  CertificationOrAwardForbiddenError,
  PrenoticeMissingError,
  type CalculatedChartRecord,
  type ControlTowerPublicKeyInput,
  type OpsEventV11Record,
  type PublicChartExportBundle,
  type SponsorBlock,
  type SponsorBlockInput,
} from './types';

export const FORBIDDEN_AWARD_TAGS = [
  'certification_badge',
  'verified_seal',
  'award',
  'trophy',
  'best_award',
  'endorsement_mark',
] as const;

export function assertNoCertificationOrAward(tag: string | undefined): void {
  if (!tag) return;
  const normalized = tag.trim().toLowerCase();
  if ((FORBIDDEN_AWARD_TAGS as readonly string[]).includes(normalized)) {
    throw new CertificationOrAwardForbiddenError(tag);
  }
}

export function computeChartTargetSha256(chart: CalculatedChartRecord): string {
  const canonical = JSON.stringify({
    cycleId: chart.metadata.cycleId,
    rankingKind: chart.metadata.rankingKind,
    chartId: chart.metadata.chartId,
    parcelSetId: chart.metadata.parcelSetId,
    revision: chart.metadata.revision,
    sortMetricId: chart.sortMetricId,
    displayMode: chart.displayMode,
    rows: chart.rows.map((r) => ({
      entityId: r.entityId,
      rank: r.rank,
      isTied: r.isTied,
      estimate: r.sortMetric.estimate,
      ciLow: r.sortMetric.ciLow,
      ciHigh: r.sortMetric.ciHigh,
    })),
  });
  return crypto.createHash('sha256').update(canonical, 'utf8').digest('hex');
}

export async function generatePublicChartExportBundle(args: {
  chart: CalculatedChartRecord;
  token: unknown;
  nowIso: string;
  store: RankingLedgerStore;
  sponsor?: SponsorBlockInput | null;
  badgeOrAwardTag?: string;
  prenoticeNotRequiredZeroTargets?: boolean;
  signatureB64?: string | null;
  publicKeys?: ControlTowerPublicKeyInput | null;
  signatureVerifier?: ApprovalSignatureVerifier;
  policyOverride?: boolean;
}): Promise<{
  bundle: PublicChartExportBundle;
  approvalUsedEvent: OpsEventV11Record;
}> {
  // 1) ADR-0046 미채택 시 최우선 잠금
  assertRankingOutputUnlocked(args.policyOverride);

  // 2) 인증 마크·상 전면 금지
  assertNoCertificationOrAward(args.badgeOrAwardTag);

  // 3) 사전 통지 기록 확인
  const prenotices = await args.store.listPrenotices(
    args.chart.metadata.cycleId,
    args.chart.metadata.chartId
  );
  if (prenotices.length === 0 && !args.prenoticeNotRequiredZeroTargets) {
    throw new PrenoticeMissingError();
  }

  // 4) 승인표 1.1 대조 및 1회 소진
  const targetRef = buildChartSubjectRef(
    args.chart.metadata.rankingKind,
    args.chart.metadata.chartId,
    args.chart.metadata.cycleId
  );
  const targetSha256 = computeChartTargetSha256(args.chart);

  const { token, approvalUsedEvent } = await verifyAndConsumeApprovalToken({
    token: args.token,
    targetRef,
    targetSha256,
    nowIso: args.nowIso,
    store: args.store,
    signatureB64: args.signatureB64,
    publicKeys: args.publicKeys,
    expectedTargetSystem: 'kplacelab',
    expectedDecisionKind: 'publish_chart',
    signatureVerifier: args.signatureVerifier,
  });

  // 5) K-AI 순위 전용 정정 건수 조회
  const allCorrections = await args.store.listCorrections(args.chart.metadata.rankingKind);
  const correctionCount = allCorrections.filter((c) => c.status === 'resolved').length;

  // 6) 스폰서 영역은 차트 블록 밖에 고정
  const sponsorBlock: SponsorBlock | null = args.sponsor
    ? {
        placement: 'outside_chart_block',
        sponsorLabel: args.sponsor.sponsorLabel,
        sponsorName: args.sponsor.sponsorName,
        disclosureText: args.sponsor.disclosureText,
      }
    : null;

  const payingCustomerCount = token.payload.conditions.paying_customer_count ?? 0;

  const bundle: PublicChartExportBundle = {
    chartBlock: {
      metadata: args.chart.metadata,
      sortMetricId: args.chart.sortMetricId,
      displayMode: args.chart.displayMode,
      engineOverlapTop5: args.chart.engineOverlapTop5,
      rows: args.chart.rows,
      engineCharts: args.chart.engineCharts,
      modelChanged: args.chart.modelChanged,
      momComparisonOmitted: args.chart.momComparisonOmitted,
      modelChangeMarkers: args.chart.modelChangeMarkers,
    },
    payingCustomerCount,
    correctionCount,
    correctionsUrl: '/rankings/corrections',
    methodUrl: '/rankings/method',
    citationText: `K-AI 순위 ${args.chart.metadata.rankingKind} ${args.chart.metadata.cycleId} (${args.chart.metadata.chartId}) — 정렬 지표 ${args.chart.sortMetricId}, 필지 세트 ${args.chart.metadata.parcelSetId} r${args.chart.metadata.revision}`,
    sponsorBlock,
    approvalTokenId: token.payload.token_id,
    targetSha256,
    exportedAt: args.nowIso,
  };

  return { bundle, approvalUsedEvent };
}
