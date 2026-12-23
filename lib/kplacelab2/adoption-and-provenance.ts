// lib/kplacelab2/adoption-and-provenance.ts
// P05 · FR-134 · ADR-0042:
// 단일 트랜잭션 첫 유효 응답 채택 원장, 증거 바이트 역참조·재해시,
// 5계층 출처 분리(검색 목록 · 본문 링크 · 표시 인용 · 실제 지지 · 원출처 계보)

import crypto from 'node:crypto';
import {
  DoubleAdoptionError,
  EvidenceIntegrityError,
  PayloadHashConflictError,
  UnsupportedCitationClaimError,
} from '../gap-service/x03-reconciler';

export interface PrivateEvidenceBlob {
  evidenceRef: string;
  storageRef: string;
  sha256: string;
  rawBytes: Uint8Array;
  sentPromptHash: string;
  returnedModel: string;
  searchToolUrls: string[];
  bodyUrls: string[];
  displayedCitations: Array<{
    citationId: string;
    url: string;
    displayPosition: number;
    claimId: string;
    supportsClaim: boolean;
    evidenceSpan: string | null;
    originGroupId: string;
    isSyndicated: boolean;
  }>;
}

export interface AdoptionSubmission {
  slotId: string;
  attemptNo: number;
  deliveryId: string;
  payloadHash: string;
  sentHash: string;
  expectedQuestionHash: string;
  terminalStatus: 'answer' | 'decline' | 'no_display' | 'failed';
  evidenceRef: string | null;
  evidenceHash: string | null;
  screenDisplayEvidenceRef?: string | null;
}

export interface AdoptedSlotEntry {
  slotId: string;
  adoptedAttemptNo: number;
  deliveryId: string;
  payloadHash: string;
  evidenceRef: string;
  evidenceHash: string;
  terminalStatus: 'answer' | 'decline' | 'no_display';
  adoptedAt: string;
}

/**
 * P05 단일 트랜잭션 채택 원장:
 * - 동일 (slotId, attemptNo) 또는 동일 deliveryId + 동일 payloadHash -> 멱등 재확인
 * - 동일 deliveryId + 다른 payloadHash -> PayloadHashConflictError (QA-12)
 * - 유효 응답(answer/decline/no_display)에 evidenceRef/해시 누락 또는 역참조 불일치 -> EvidenceIntegrityError (QA-11)
 * - no_display 는 실제 화면 증빙(screenDisplayEvidenceRef) 없이 허용 금지 (DAV-1 §3)
 * - 역순 도착 시에도(attempt 2 먼저 도착, attempt 1 나중 도착) 첫 유효 시도(attemptNo 최소)를 채택 (QA-13)
 */
export class AdoptionLedger {
  private readonly deliveries = new Map<string, { payloadHash: string; slotId: string; attemptNo: number }>();
  private readonly allAttempts = new Map<string, Map<number, AdoptionSubmission>>();
  private readonly adoptedBySlot = new Map<string, AdoptedSlotEntry>();
  private readonly evidenceStore = new Map<string, PrivateEvidenceBlob>();

  registerEvidence(blob: PrivateEvidenceBlob): void {
    const computed = crypto.createHash('sha256').update(blob.rawBytes).digest('hex');
    if (computed !== blob.sha256) {
      throw new EvidenceIntegrityError(
        blob.evidenceRef,
        `증거 바이트 SHA-256 불일치 (기대 ${blob.sha256}, 계산 ${computed})`
      );
    }
    this.evidenceStore.set(blob.evidenceRef, blob);
  }

  getEvidenceMeta(evidenceRef: string): Omit<PrivateEvidenceBlob, 'rawBytes'> | null {
    const found = this.evidenceStore.get(evidenceRef);
    if (!found) return null;
    const { rawBytes: _omit, ...meta } = found;
    return meta;
  }

  verifyEvidenceIntegrity(evidenceRef: string, expectedSha256: string): boolean {
    const found = this.evidenceStore.get(evidenceRef);
    if (!found) return false;
    const recomputed = crypto.createHash('sha256').update(found.rawBytes).digest('hex');
    return recomputed === expectedSha256 && found.sha256 === expectedSha256;
  }

  submitAttempt(sub: AdoptionSubmission): {
    outcome: 'adopted' | 'superseded_to_earlier_attempt' | 'recorded_unadopted' | 'replayed';
    adoptedAttemptNo: number | null;
  } {
    // 1. deliveryId 멱등·변조 검사 (QA-12)
    const prevDelivery = this.deliveries.get(sub.deliveryId);
    if (prevDelivery) {
      if (prevDelivery.payloadHash !== sub.payloadHash) {
        throw new PayloadHashConflictError(sub.deliveryId);
      }
      const existing = this.adoptedBySlot.get(sub.slotId);
      return {
        outcome: 'replayed',
        adoptedAttemptNo: existing?.adoptedAttemptNo ?? null,
      };
    }

    // 2. 전송 해시 검증
    if (sub.sentHash !== sub.expectedQuestionHash) {
      throw new EvidenceIntegrityError(
        sub.slotId,
        `sentHash(${sub.sentHash})가 동결 questionHash(${sub.expectedQuestionHash})와 일치하지 않습니다`
      );
    }

    // 3. 유효 종결 상태 증거 무결성 검사 (QA-11)
    const isValidTerminal =
      sub.terminalStatus === 'answer' ||
      sub.terminalStatus === 'decline' ||
      sub.terminalStatus === 'no_display';

    if (sub.terminalStatus === 'no_display' && !sub.screenDisplayEvidenceRef) {
      throw new EvidenceIntegrityError(
        sub.slotId,
        'no_display 상태는 실제 화면 증빙(screenDisplayEvidenceRef)이 필수입니다'
      );
    }

    if (isValidTerminal) {
      if (!sub.evidenceRef || !sub.evidenceHash) {
        throw new EvidenceIntegrityError(sub.slotId, '유효 응답에 evidenceRef/evidenceHash가 누락되었습니다');
      }
      if (!this.verifyEvidenceIntegrity(sub.evidenceRef, sub.evidenceHash)) {
        throw new EvidenceIntegrityError(
          sub.slotId,
          `증거(${sub.evidenceRef}) 역참조 또는 SHA-256 재해시 검증에 실패했습니다`
        );
      }
    }

    // 기록 저장
    this.deliveries.set(sub.deliveryId, {
      payloadHash: sub.payloadHash,
      slotId: sub.slotId,
      attemptNo: sub.attemptNo,
    });
    const slotMap = this.allAttempts.get(sub.slotId) ?? new Map<number, AdoptionSubmission>();
    if (slotMap.has(sub.attemptNo)) {
      throw new DoubleAdoptionError(sub.slotId);
    }
    slotMap.set(sub.attemptNo, sub);
    this.allAttempts.set(sub.slotId, slotMap);

    if (!isValidTerminal || !sub.evidenceRef || !sub.evidenceHash) {
      return {
        outcome: 'recorded_unadopted',
        adoptedAttemptNo: this.adoptedBySlot.get(sub.slotId)?.adoptedAttemptNo ?? null,
      };
    }

    const currentAdopted = this.adoptedBySlot.get(sub.slotId);
    if (!currentAdopted) {
      this.adoptedBySlot.set(sub.slotId, {
        slotId: sub.slotId,
        adoptedAttemptNo: sub.attemptNo,
        deliveryId: sub.deliveryId,
        payloadHash: sub.payloadHash,
        evidenceRef: sub.evidenceRef,
        evidenceHash: sub.evidenceHash,
        terminalStatus: sub.terminalStatus as 'answer' | 'decline' | 'no_display',
        adoptedAt: new Date().toISOString(),
      });
      return { outcome: 'adopted', adoptedAttemptNo: sub.attemptNo };
    }

    // QA-13: 나중 시도(attempt 2)가 먼저 도착한 뒤 더 앞선 유효 시도(attempt 1)가 도착하면
    // 첫 유효 응답(attemptNo 최소) 1건만 최종 채택하도록 단일 트랜잭션으로 승계한다.
    if (sub.attemptNo < currentAdopted.adoptedAttemptNo) {
      this.adoptedBySlot.set(sub.slotId, {
        slotId: sub.slotId,
        adoptedAttemptNo: sub.attemptNo,
        deliveryId: sub.deliveryId,
        payloadHash: sub.payloadHash,
        evidenceRef: sub.evidenceRef,
        evidenceHash: sub.evidenceHash,
        terminalStatus: sub.terminalStatus as 'answer' | 'decline' | 'no_display',
        adoptedAt: new Date().toISOString(),
      });
      return { outcome: 'superseded_to_earlier_attempt', adoptedAttemptNo: sub.attemptNo };
    }

    return {
      outcome: 'recorded_unadopted',
      adoptedAttemptNo: currentAdopted.adoptedAttemptNo,
    };
  }

  getAdopted(slotId: string): AdoptedSlotEntry | null {
    return this.adoptedBySlot.get(slotId) ?? null;
  }

  listAdopted(): AdoptedSlotEntry[] {
    return Array.from(this.adoptedBySlot.values());
  }

  listAllAttempts(slotId: string): AdoptionSubmission[] {
    const map = this.allAttempts.get(slotId);
    if (!map) return [];
    return Array.from(map.values()).sort((a, b) => a.attemptNo - b.attemptNo);
  }
}

export interface FiveLayerCitationBreakdown {
  searchToolCount: number;
  bodyUrlCount: number;
  displayedCitationCount: number;
  supportedClaimCount: number;
  primaryOriginGroupCount: number;
  syndicatedDuplicateCount: number;
  integrityErrors: string[];
  validForSupportAggregation: boolean;
}

/**
 * P05 · QA-14 · G09:
 * 1) 검색 목록(searchToolUrls)
 * 2) 본문 링크(bodyUrls)
 * 3) 표시 인용(displayedCitations)
 * 4) 실제 지지(supportedClaims)
 * 5) 원출처 계보(primaryOriginGroups)
 * 를 분리 집계하고, 표시 인용 0건인데 지지 true 인 모순은 집계에서 차단하고 오류를 기록한다.
 */
export function evaluateFiveLayerProvenance(params: {
  slotId: string;
  searchToolUrls: readonly string[];
  bodyUrls: readonly string[];
  displayedCitations: ReadonlyArray<{
    url: string;
    isDisplayed: boolean;
    supportsClaim: boolean;
    originGroupId: string;
    isPrimaryOrigin: boolean;
  }>;
}): FiveLayerCitationBreakdown {
  const integrityErrors: string[] = [];
  const displayedOnly = params.displayedCitations.filter((c) => c.isDisplayed);

  for (const c of params.displayedCitations) {
    if (c.supportsClaim && !c.isDisplayed) {
      integrityErrors.push(
        `UNSUPPORTED_INVARIANT: slot=${params.slotId} url=${c.url} 표시 인용 없이 지지 true 보고됨 (QA-14)`
      );
    }
  }

  // 표시 인용 0건인데 지지 true 가 하나라도 들어온 경우 (QA-14)
  const anySupportReported = params.displayedCitations.some((c) => c.supportsClaim);
  if (displayedOnly.length === 0 && anySupportReported) {
    integrityErrors.push(
      `DISPLAYED_ZERO_SUPPORT_NONZERO: slot=${params.slotId} 표시 인용 0건에서 지지 집계 금지`
    );
  }

  const supportedDisplayed =
    integrityErrors.length === 0
      ? displayedOnly.filter((c) => c.supportsClaim)
      : [];

  const primaryOrigins = new Set(
    supportedDisplayed.filter((c) => c.isPrimaryOrigin).map((c) => c.originGroupId)
  );
  const allOriginGroups = new Set(displayedOnly.map((c) => c.originGroupId));

  return {
    searchToolCount: new Set(params.searchToolUrls).size,
    bodyUrlCount: new Set(params.bodyUrls).size,
    displayedCitationCount: displayedOnly.length,
    supportedClaimCount: supportedDisplayed.length,
    primaryOriginGroupCount: primaryOrigins.size,
    syndicatedDuplicateCount: Math.max(0, displayedOnly.length - allOriginGroups.size),
    integrityErrors,
    validForSupportAggregation: integrityErrors.length === 0,
  };
}

export function assertFiveLayerSupportValid(breakdown: FiveLayerCitationBreakdown, slotId: string): void {
  if (!breakdown.validForSupportAggregation) {
    throw new UnsupportedCitationClaimError(slotId);
  }
}
