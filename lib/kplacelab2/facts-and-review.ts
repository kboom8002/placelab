// lib/kplacelab2/facts-and-review.ts
// P06 · FR-135 · ADR-0042:
// 시점별 사실표(주장·원천·만료·철회 연쇄 보류), 질문 선정자/판독자 권한 분리,
// 이중 블라인드 판독(1차 판독자 기대값/2차 판독 조회 차단), 이견·만료·모순 중재 및 일치도(0/0 -> null)

import { computeInterRaterAgreement } from '../jeongdap/agreement';

export class ReviewPolicyError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 403) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'ReviewPolicyError';
  }
}

export class RoleSeparationError extends ReviewPolicyError {
  constructor(actorId: string, role: string) {
    super(
      'ROLE_SEPARATION_VIOLATION',
      `문항 선정자/저작자(${actorId})는 동일 문항의 판독자·중재자(${role})를 겸할 수 없습니다 (P06)`,
      403
    );
    this.name = 'RoleSeparationError';
  }
}

export class BlindAccessDeniedError extends ReviewPolicyError {
  constructor(actorId: string, detail: string) {
    super('BLIND_ACCESS_DENIED', `블라인드 판독 위반(${actorId}): ${detail} (P06 · QA-16)`, 403);
    this.name = 'BlindAccessDeniedError';
  }
}

export interface TemporalFactRecord {
  factId: string;
  revision: number;
  entityId: string;
  predicate: string;
  typedValue: unknown;
  unit: string | null;
  market: string;
  validFrom: string;
  validTo: string | null;
  observedAt: string;
  expiresAt: string | null;
  sourceId: string;
  reviewedBy: string;
  withdrawnAt: string | null;
  withdrawReason: string | null;
}

export interface VerdictDependencyRecord {
  verdictId: string;
  cellId: string;
  slotId: string;
  metricId: string;
  entityId: string;
  dependentFactIds: string[];
  outcome: 'pass' | 'fail' | 'pending' | 'ineligible' | 'censored';
  heldByFactId: string | null;
  holdReason: string | null;
}

/**
 * P06 시점별 사실표(TemporalFactStore):
 * - 대상과 시점이 다르면 기존 행을 덮어쓰지 않고 새 revision 을 추가한다.
 * - 만료(expiresAt <= asOf) 및 동일 (entityId, predicate, market, asOf) 상충 값 탐지 시 pending/보류 판정.
 * - 공식 자료 철회(withdrawFact) 시 해당 factId 에 의존하는 판정·셀만 HOLD 처리하고 무관한 셀은 유지한다 (QA-15).
 */
export class TemporalFactStore {
  private readonly facts: TemporalFactRecord[] = [];
  private readonly verdicts: VerdictDependencyRecord[] = [];

  addFact(fact: Omit<TemporalFactRecord, 'revision' | 'withdrawnAt' | 'withdrawReason'>): TemporalFactRecord {
    const prevMax = this.facts
      .filter((f) => f.factId === fact.factId)
      .reduce((m, f) => Math.max(m, f.revision), 0);
    const rec: TemporalFactRecord = {
      ...fact,
      revision: prevMax + 1,
      withdrawnAt: null,
      withdrawReason: null,
    };
    this.facts.push(rec);
    return rec;
  }

  registerVerdictDependency(v: VerdictDependencyRecord): void {
    this.verdicts.push({ ...v });
  }

  getActiveFactsAsOf(params: {
    entityId: string;
    predicate: string;
    market: string;
    asOfIso: string;
  }): {
    facts: TemporalFactRecord[];
    expired: boolean;
    contradiction: boolean;
    withdrawn: boolean;
  } {
    const asOfMs = Date.parse(params.asOfIso);
    const matching = this.facts.filter(
      (f) =>
        f.entityId === params.entityId &&
        f.predicate === params.predicate &&
        f.market === params.market &&
        Date.parse(f.validFrom) <= asOfMs &&
        (f.validTo === null || Date.parse(f.validTo) > asOfMs)
    );

    const withdrawn = matching.some((f) => f.withdrawnAt !== null);
    const liveFacts = matching.filter((f) => f.withdrawnAt === null);
    const expired =
      liveFacts.length > 0 &&
      liveFacts.every((f) => f.expiresAt !== null && Date.parse(f.expiresAt) <= asOfMs);

    const distinctValues = new Set(
      liveFacts.map((f) => JSON.stringify(f.typedValue))
    );
    const contradiction = distinctValues.size > 1;

    return { facts: liveFacts, expired, contradiction, withdrawn };
  }

  /**
   * QA-15: 공식 자료 철회 시 해당 사실에 의존하는 판정/보고서 셀만 보류하고 무관한 셀은 유지한다.
   */
  withdrawFact(factId: string, reason: string, withdrawnAtIso = new Date().toISOString()): {
    heldVerdictIds: string[];
    heldCellIds: string[];
    unaffectedCellIds: string[];
  } {
    for (const f of this.facts) {
      if (f.factId === factId && f.withdrawnAt === null) {
        f.withdrawnAt = withdrawnAtIso;
        f.withdrawReason = reason;
      }
    }

    const heldVerdictIds: string[] = [];
    const heldCellSet = new Set<string>();
    const allCells = new Set<string>();

    for (const v of this.verdicts) {
      allCells.add(v.cellId);
      if (v.dependentFactIds.includes(factId)) {
        v.outcome = 'pending';
        v.heldByFactId = factId;
        v.holdReason = `FACT_WITHDRAWN:${factId}:${reason}`;
        heldVerdictIds.push(v.verdictId);
        heldCellSet.add(v.cellId);
      }
    }

    const unaffectedCellIds = Array.from(allCells).filter((c) => !heldCellSet.has(c));
    return {
      heldVerdictIds,
      heldCellIds: Array.from(heldCellSet),
      unaffectedCellIds,
    };
  }

  listVerdicts(): VerdictDependencyRecord[] {
    return this.verdicts.map((v) => ({ ...v }));
  }
}

export type ReviewRaterRole = 'rater_1' | 'rater_2' | 'adjudicator';
export type ReviewVerdictOutcome = 'pass' | 'fail' | 'pending' | 'ineligible' | 'censored';

export interface BlindReviewItem {
  itemKey: string; // slotId + attemptNo + metricId + entityId
  slotId: string;
  attemptNo: number;
  metricId: string;
  entityId: string;
  questionAuthorId: string;
  evidenceSpan: string;
  expectedAnswerKey: unknown; // 판독자 제출 전 rater_1/rater_2 에 비공개
  factExpired: boolean;
  factContradicted: boolean;
  rater1?: { raterId: string; outcome: ReviewVerdictOutcome; rationale: string; submittedAt: string };
  rater2?: { raterId: string; outcome: ReviewVerdictOutcome; rationale: string; submittedAt: string };
  adjudication?: {
    adjudicatorId: string;
    finalOutcome: ReviewVerdictOutcome;
    reviewRef: string;
    resolvedAt: string;
  };
  finalStatus: 'open' | 'pending_adjudication' | 'resolved';
  finalOutcome: ReviewVerdictOutcome;
}

/**
 * P06 · QA-16 · G15:
 * - 문항 저작자(questionAuthorId)는 판독자/중재자가 될 수 없다.
 * - 첫 판독자(rater_1) 제출 전에는 기대값(expectedAnswerKey)과 두 번째 판독자 답안을 조회할 수 없다.
 * - 두 판독자 불일치, 사실 만료(factExpired), 원천 모순(factContradicted) 시 pending_adjudication 으로 보류되고 중재자가 reviewRef 와 함께 최종 결정한다.
 */
export class BlindReviewLedger {
  private readonly items = new Map<string, BlindReviewItem>();

  registerItem(params: {
    slotId: string;
    attemptNo: number;
    metricId: string;
    entityId: string;
    questionAuthorId: string;
    evidenceSpan: string;
    expectedAnswerKey: unknown;
    factExpired?: boolean;
    factContradicted?: boolean;
  }): BlindReviewItem {
    const itemKey = `${params.slotId}::${params.attemptNo}::${params.metricId}::${params.entityId}`;
    const item: BlindReviewItem = {
      itemKey,
      slotId: params.slotId,
      attemptNo: params.attemptNo,
      metricId: params.metricId,
      entityId: params.entityId,
      questionAuthorId: params.questionAuthorId,
      evidenceSpan: params.evidenceSpan,
      expectedAnswerKey: params.expectedAnswerKey,
      factExpired: Boolean(params.factExpired),
      factContradicted: Boolean(params.factContradicted),
      finalStatus: 'open',
      finalOutcome: 'pending',
    };
    this.items.set(itemKey, item);
    return item;
  }

  /**
   * QA-16: rater_1 / rater_2 가 자신의 판정을 저장하기 전에는 기대값과 타 판독자 답안을 숨긴다.
   */
  readForReviewer(params: {
    itemKey: string;
    actorId: string;
    actorRole: ReviewRaterRole;
    requestExpectedAnswer?: boolean;
    requestOtherRater?: boolean;
  }): {
    itemKey: string;
    evidenceSpan: string;
    expectedAnswerKey?: unknown;
    otherRaterOutcome?: ReviewVerdictOutcome | null;
  } {
    const item = this.items.get(params.itemKey);
    if (!item) {
      throw new ReviewPolicyError('REVIEW_ITEM_NOT_FOUND', `검수 항목(${params.itemKey}) 없음`, 404);
    }
    if (item.questionAuthorId === params.actorId) {
      throw new RoleSeparationError(params.actorId, params.actorRole);
    }

    if (params.actorRole === 'rater_1' || params.actorRole === 'rater_2') {
      const ownSubmitted =
        params.actorRole === 'rater_1' ? Boolean(item.rater1) : Boolean(item.rater2);

      if (params.requestExpectedAnswer && !ownSubmitted) {
        throw new BlindAccessDeniedError(
          params.actorId,
          '독립 판독 저장 전에는 기대값(정답표)을 조회할 수 없습니다'
        );
      }
      if (params.requestOtherRater && (!item.rater1 || !item.rater2)) {
        throw new BlindAccessDeniedError(
          params.actorId,
          '양측 독립 판독이 모두 제출되기 전에는 다른 판독자의 답안을 조회할 수 없습니다'
        );
      }
    }

    return {
      itemKey: item.itemKey,
      evidenceSpan: item.evidenceSpan,
      ...(params.actorRole === 'adjudicator'
        ? {
            expectedAnswerKey: item.expectedAnswerKey,
            otherRaterOutcome: item.rater1?.outcome ?? null,
          }
        : {}),
    };
  }

  submitVerdict(params: {
    itemKey: string;
    actorId: string;
    role: ReviewRaterRole;
    outcome: ReviewVerdictOutcome;
    rationale: string;
    reviewRef?: string;
  }): BlindReviewItem {
    const item = this.items.get(params.itemKey);
    if (!item) {
      throw new ReviewPolicyError('REVIEW_ITEM_NOT_FOUND', `검수 항목(${params.itemKey}) 없음`, 404);
    }
    if (item.questionAuthorId === params.actorId) {
      throw new RoleSeparationError(params.actorId, params.role);
    }

    const now = new Date().toISOString();
    if (params.role === 'rater_1') {
      if (item.rater2?.raterId === params.actorId) {
        throw new RoleSeparationError(params.actorId, 'rater_1 (already rater_2)');
      }
      item.rater1 = { raterId: params.actorId, outcome: params.outcome, rationale: params.rationale, submittedAt: now };
    } else if (params.role === 'rater_2') {
      if (item.rater1?.raterId === params.actorId) {
        throw new RoleSeparationError(params.actorId, 'rater_2 (already rater_1)');
      }
      item.rater2 = { raterId: params.actorId, outcome: params.outcome, rationale: params.rationale, submittedAt: now };
    } else {
      if (item.rater1?.raterId === params.actorId || item.rater2?.raterId === params.actorId) {
        throw new RoleSeparationError(params.actorId, 'adjudicator (cannot adjudicate own rating)');
      }
      if (!params.reviewRef || params.reviewRef.trim().length < 2) {
        throw new ReviewPolicyError('MISSING_REVIEW_REF', '중재 확정 시 reviewRef가 필수입니다', 422);
      }
      item.adjudication = {
        adjudicatorId: params.actorId,
        finalOutcome: params.outcome,
        reviewRef: params.reviewRef,
        resolvedAt: now,
      };
      item.finalStatus = 'resolved';
      item.finalOutcome = params.outcome;
      return { ...item };
    }

    // 자동 합의/보류 판정
    if (item.rater1 && item.rater2) {
      const agreed = item.rater1.outcome === item.rater2.outcome;
      if (agreed && !item.factExpired && !item.factContradicted) {
        item.finalStatus = 'resolved';
        item.finalOutcome = item.rater1.outcome;
      } else {
        item.finalStatus = 'pending_adjudication';
        item.finalOutcome = 'pending';
      }
    }
    return { ...item };
  }

  /**
   * 판독 일치도·정밀도·재현율 계산 (0/0 및 단일 범주 카파는 null, G15)
   */
  computeReviewPerformance(params?: {
    goldChecks?: ReadonlyArray<{ predictedPositive: boolean; actualPositive: boolean }>;
  }) {
    const pairs = Array.from(this.items.values())
      .filter((i) => i.rater1 && i.rater2)
      .map((i) => ({
        itemId: i.itemKey,
        raterA: i.rater1!.outcome,
        raterB: i.rater2!.outcome,
      }));
    const agreement = computeInterRaterAgreement(pairs);

    const checks = params?.goldChecks ?? [];
    const tp = checks.filter((c) => c.predictedPositive && c.actualPositive).length;
    const fp = checks.filter((c) => c.predictedPositive && !c.actualPositive).length;
    const fn = checks.filter((c) => !c.predictedPositive && c.actualPositive).length;

    const precision = tp + fp > 0 ? Number((tp / (tp + fp)).toFixed(4)) : null;
    const recall = tp + fn > 0 ? Number((tp / (tp + fn)).toFixed(4)) : null;

    return {
      ...agreement,
      precision,
      recall,
      precisionDenominator: tp + fp,
      recallDenominator: tp + fn,
    };
  }

  listItems(): BlindReviewItem[] {
    return Array.from(this.items.values()).map((i) => ({ ...i }));
  }
}
