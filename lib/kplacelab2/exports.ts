// lib/kplacelab2/exports.ts
// P08 · FR-141 · ADR-0042:
// 단일 봉인 스냅샷 -> 공개(public)/고객(client)/감사(audit) 서버 측 허용 목록 내보내기,
// 타 고객 차단(QA-40), HOLD 공개 차단(QA-41), 원장 독립 재계산 일치(QA-42), DMN/데스크 이중 서명(G16)

import crypto from 'node:crypto';
import { assertExportableOrigin, type DataOrigin } from './origin-guard';
import {
  buildAndValidateKpl2Packet,
  type Kpl2Decision,
  type Kpl2Packet,
} from './stats-engine';
import { enforceMedicalPolicy, MedicalPolicyError } from '../governance/medical-policy';
import { isKaiRankingOutputUnlocked } from './rankings/scope-guard';

export type ExportAudience = 'public' | 'client' | 'audit';

export class ExportPolicyError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 403) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'ExportPolicyError';
  }
}

export class TenantIsolationError extends ExportPolicyError {
  constructor(targetWorkspace: string, actorWorkspace: string) {
    super(
      'TENANT_ISOLATION_VIOLATION',
      `타 고객(${targetWorkspace}) 스냅샷에 접근할 수 없습니다 (요청자: ${actorWorkspace}, P08 · QA-40)`,
      403
    );
    this.name = 'TenantIsolationError';
  }
}

export class HoldPublicationBlockedError extends ExportPolicyError {
  constructor(reasons: readonly string[]) {
    super(
      'HOLD_PUBLICATION_BLOCKED',
      `HOLD 상태 스냅샷은 공개/고객 출력이 차단됩니다 (사유: ${reasons.join(', ')}) (P08 · QA-41)`,
      403
    );
    this.name = 'HoldPublicationBlockedError';
  }
}

export class SnapshotLedgerMismatchError extends ExportPolicyError {
  constructor(detail: string) {
    super('SNAPSHOT_LEDGER_MISMATCH', `원장 독립 재계산 불일치: ${detail} (P08 · QA-42)`, 409);
    this.name = 'SnapshotLedgerMismatchError';
  }
}

export interface SealedSnapshotRecord {
  snapshotId: string;
  workspaceId: string;
  studyId: string;
  revision: number;
  vertical: 'A_STAR' | 'B_BEAUTY' | 'C_PLACE' | 'M_MEDICAL';
  origin: DataOrigin;
  inputHash: string;
  codeVersion: string;
  estimator: string;
  packets: Kpl2Packet[];
  decision: Kpl2Decision;
  holdReasons: string[];
  dmnReviewer: string | null;
  deskReviewer: string | null;
  rankingUnlockedByPolicy: boolean;
  /** 비식별 근거 참조 목록 (감사용 내부 저장 참조 제외) */
  publicEvidenceRefs: string[];
  internalAuditRefs: string[];
  retractedAt: string | null;
  retractionReason: string | null;
  supersededBySnapshotId: string | null;
  sealedAt: string;
}

export interface RawLedgerSummaryForParity {
  metric: string;
  cell: string;
  planned: number;
  valid: number;
  success: number;
  failed: number;
  unknown: number;
  ineligible: number;
  estimate: number | null;
  evidenceRefs: string[];
}

/**
 * QA-42: 원장에서 독립 재계산한 수치·근거와 스냅샷 패킷을 대조한다.
 */
export function verifySnapshotMatchesLedger(
  packets: readonly Kpl2Packet[],
  recalculated: readonly RawLedgerSummaryForParity[]
): void {
  const byKey = new Map(recalculated.map((r) => [`${r.metric}::${r.cell}`, r]));
  for (const p of packets) {
    const rec = byKey.get(`${p.metric}::${p.cell}`);
    if (!rec) {
      throw new SnapshotLedgerMismatchError(`셀(${p.metric}::${p.cell})이 원장 재계산에 없습니다`);
    }
    if (
      p.planned !== rec.planned ||
      p.valid !== rec.valid ||
      p.success !== rec.success ||
      p.failed !== rec.failed ||
      p.unknown !== rec.unknown ||
      p.ineligible !== rec.ineligible
    ) {
      throw new SnapshotLedgerMismatchError(
        `셀(${p.metric}::${p.cell}) 분자/분모 불일치 (스냅샷 valid=${p.valid}, 원장 valid=${rec.valid})`
      );
    }
    if (p.estimate !== rec.estimate) {
      throw new SnapshotLedgerMismatchError(
        `셀(${p.metric}::${p.cell}) 추정치 불일치 (스냅샷=${p.estimate}, 원장=${rec.estimate})`
      );
    }
    if (p.evidence.length === 0 && p.valid > 0) {
      throw new SnapshotLedgerMismatchError(`근거 없는 차트(${p.metric}::${p.cell})는 봉인할 수 없습니다`);
    }
  }
}

/**
 * G16: 운영자(ops)가 데스크 승인(deskReviewer)을 대행할 수 없으며, DMN과 데스크 역할은 분리되어야 한다.
 */
export function applyDualSignOff(params: {
  snapshot: SealedSnapshotRecord;
  actorId: string;
  actorRoles: readonly string[];
  signOffAs: 'dmn' | 'desk';
  targetDecision: Kpl2Decision;
  rankingPolicyApproved?: boolean;
  policyFlagOverride?: boolean;
}): SealedSnapshotRecord {
  const next = structuredClone(params.snapshot);

  if (params.signOffAs === 'dmn') {
    if (
      !params.actorRoles.some((r) =>
        ['ops_approver', 'ops_analyst', 'ops_admin'].includes(r)
      )
    ) {
      throw new ExportPolicyError('DMN_ROLE_REQUIRED', 'DMN 서명 권한이 없습니다');
    }
    next.dmnReviewer = params.actorId;
  } else {
    // G16: 운영자 권한으로 데스크 승인 대행 금지
    const hasDeskRole = params.actorRoles.includes('desk_reviewer');
    if (!hasDeskRole) {
      throw new ExportPolicyError(
        'DESK_ROLE_REQUIRED_NO_OPS_IMPERSONATION',
        '데스크 승인은 desk_reviewer 역할만 수행할 수 있으며 운영자 권한으로 대행할 수 없습니다 (G16)'
      );
    }
    if (next.dmnReviewer === params.actorId) {
      throw new ExportPolicyError(
        'SAME_ACTOR_DUAL_SIGNOFF_FORBIDDEN',
        'DMN 분석 책임자와 데스크 승인자는 동일인일 수 없습니다 (P08)'
      );
    }
    next.deskReviewer = params.actorId;
  }

  if (
    params.targetDecision === 'RANK_ELIGIBLE' &&
    (!params.rankingPolicyApproved || !isKaiRankingOutputUnlocked(params.policyFlagOverride))
  ) {
    throw new ExportPolicyError(
      'RANKING_LOCKED_WITHOUT_POLICY',
      '별도 정책 승인(ADR-0046 채택 및 서버 플래그 해제) 전에는 순위(RANK_ELIGIBLE) 출력을 잠급니다 (P08)'
    );
  }

  if (next.dmnReviewer && next.deskReviewer && next.origin === 'live' && next.vertical !== 'M_MEDICAL') {
    next.decision = params.targetDecision;
    next.rankingUnlockedByPolicy = Boolean(params.rankingPolicyApproved);
  }
  return next;
}

export function sealSnapshotFromLedger(params: {
  snapshotId: string;
  workspaceId: string;
  studyId: string;
  revision: number;
  vertical: 'A_STAR' | 'B_BEAUTY' | 'C_PLACE' | 'M_MEDICAL';
  origin: DataOrigin;
  audience: 'public' | 'client' | 'audit' | 'medical_private';
  codeVersion: string;
  estimator: string;
  packets: Kpl2Packet[];
  recalculatedLedger: RawLedgerSummaryForParity[];
  requestedDecision?: Kpl2Decision;
  holdReasons?: string[];
  publicEvidenceRefs: string[];
  internalAuditRefs: string[];
}): SealedSnapshotRecord {
  for (const p of params.packets) {
    buildAndValidateKpl2Packet(p);
  }
  verifySnapshotMatchesLedger(params.packets, params.recalculatedLedger);

  const reasons = [...(params.holdReasons ?? [])];
  if (params.origin !== 'live' && !reasons.includes(`ORIGIN_${params.origin.toUpperCase()}`)) {
    reasons.push(`ORIGIN_${params.origin.toUpperCase()}`);
  }
  if (params.vertical === 'M_MEDICAL' && !reasons.includes('MEDICAL_PRIVATE_ONLY')) {
    reasons.push('MEDICAL_PRIVATE_ONLY');
  }

  // 기본값은 항상 HOLD (자가 승인 금지)
  const decision: Kpl2Decision = 'HOLD';
  if (reasons.length === 0) reasons.push('AWAITING_HUMAN_REVIEW');

  const inputHash = crypto
    .createHash('sha256')
    .update(JSON.stringify({ packets: params.packets, ledger: params.recalculatedLedger }))
    .digest('hex');

  return {
    snapshotId: params.snapshotId,
    workspaceId: params.workspaceId,
    studyId: params.studyId,
    revision: params.revision,
    vertical: params.vertical,
    origin: params.origin,
    inputHash,
    codeVersion: params.codeVersion,
    estimator: params.estimator,
    packets: params.packets,
    decision,
    holdReasons: reasons,
    dmnReviewer: null,
    deskReviewer: null,
    rankingUnlockedByPolicy: false,
    publicEvidenceRefs: params.publicEvidenceRefs,
    internalAuditRefs: params.internalAuditRefs,
    retractedAt: null,
    retractionReason: null,
    supersededBySnapshotId: null,
    sealedAt: new Date().toISOString(),
  };
}

/**
 * P08 단일 스냅샷 기반 서버 측 허용목록(Allowlist) 내보내기 생성기:
 * - QA-40: 타 고객(workspaceId 불일치) 접근 차단
 * - QA-41: HOLD 보고서 직접 다운로드 시 공개/고객 출력 차단, 감사용(audit)만 권한 확인 후 허용
 * - M01: 의료 연구는 public/client 출력 차단
 * - P01: 비실측(synthetic/replay)은 audit 외 출력 차단
 */
export function buildServerAllowlistedExport(params: {
  snapshot: SealedSnapshotRecord;
  audience: ExportAudience;
  actorWorkspaceId: string;
  actorRoles: readonly string[];
}): {
  exportId: string;
  audience: ExportAudience;
  snapshotId: string;
  payloadSha256: string;
  payload: Record<string, unknown>;
} {
  const { snapshot, audience } = params;
  const isOpsOrAuditor = params.actorRoles.some((r) =>
    ['ops_admin', 'ops_analyst', 'ops_approver', 'ops_measure', 'desk_reviewer'].includes(r)
  );

  // QA-40: 테넌트 격리 (운영 감사자가 아닌 이상 다른 workspaceId 차단)
  if (!isOpsOrAuditor && snapshot.workspaceId !== params.actorWorkspaceId) {
    throw new TenantIsolationError(snapshot.workspaceId, params.actorWorkspaceId);
  }
  if (audience === 'client' && snapshot.workspaceId !== params.actorWorkspaceId && !params.actorRoles.includes('ops_admin')) {
    throw new TenantIsolationError(snapshot.workspaceId, params.actorWorkspaceId);
  }

  // M01 의료 비공개 격리
  if (snapshot.vertical === 'M_MEDICAL') {
    if (audience === 'public') {
      enforceMedicalPolicy({
        classification: 'confirmed_medical',
        audience: 'public',
        action: 'promotional_export',
      });
    }
    if (audience === 'audit' && !isOpsOrAuditor) {
      throw new MedicalPolicyError('MEDICAL_AUDIT_AUTH_REQUIRED', '의료 감사용 파일 접근 권한이 없습니다');
    }
  }

  // P01 비실측 격리
  assertExportableOrigin(snapshot.origin, audience);

  // QA-41: HOLD 보고서 공개 차단, 감사본(audit)만 권한 확인 후 허용
  if (
    audience === 'public' &&
    snapshot.decision === 'RANK_ELIGIBLE' &&
    (!snapshot.rankingUnlockedByPolicy || !isKaiRankingOutputUnlocked())
  ) {
    throw new ExportPolicyError(
      'RANKING_LOCKED_WITHOUT_POLICY',
      '별도 정책 승인(ADR-0046 채택 및 서버 플래그 해제) 전에는 순위(RANK_ELIGIBLE) 공개 출력을 차단합니다 (P08)'
    );
  }

  if (snapshot.decision === 'HOLD') {
    if (audience === 'public' || audience === 'client') {
      throw new HoldPublicationBlockedError(snapshot.holdReasons);
    }
    if (audience === 'audit' && !isOpsOrAuditor) {
      throw new ExportPolicyError(
        'AUDIT_EXPORT_FORBIDDEN',
        'HOLD 스냅샷 감사본은 승인된 운영자/감사자만 다운로드할 수 있습니다 (QA-41)',
        403
      );
    }
  }

  if (snapshot.retractedAt && audience === 'public') {
    throw new ExportPolicyError(
      'SNAPSHOT_RETRACTED',
      `철회된 스냅샷(${snapshot.snapshotId})은 정정 안내본(${snapshot.supersededBySnapshotId ?? 'pending'})으로 리다이렉트해야 합니다`,
      410
    );
  }

  let payload: Record<string, unknown>;
  if (audience === 'public') {
    // 공개본 허용 목록: 내부 저장 참조·고객 키·원문 일체 배제
    payload = {
      exportAudience: 'public',
      studyId: snapshot.studyId,
      revision: snapshot.revision,
      decision: snapshot.decision,
      estimator: snapshot.estimator,
      codeVersion: snapshot.codeVersion,
      sealedAt: snapshot.sealedAt,
      rankingUnlocked: snapshot.rankingUnlockedByPolicy,
      packets: snapshot.packets.map((p) => ({
        version: p.version,
        metric: p.metric,
        cell: p.cell,
        planned: p.planned,
        valid: p.valid,
        unknown: p.unknown,
        ineligible: p.ineligible,
        success: p.success,
        failed: p.failed,
        estimate: p.estimate,
        unit: p.unit,
        interval: p.interval,
        decision: p.decision,
        reasons: p.reasons,
      })),
      publicEvidenceRefs: snapshot.publicEvidenceRefs,
    };
  } else if (audience === 'client') {
    // 고객본 허용 목록: 해당 workspaceId 전용 지표 + 공개 근거 + 조치 요약
    payload = {
      exportAudience: 'client',
      workspaceId: snapshot.workspaceId,
      studyId: snapshot.studyId,
      revision: snapshot.revision,
      decision: snapshot.decision,
      packets: snapshot.packets.map((p) => ({
        metric: p.metric,
        cell: p.cell,
        planned: p.planned,
        valid: p.valid,
        success: p.success,
        failed: p.failed,
        unknown: p.unknown,
        estimate: p.estimate,
        interval: p.interval,
        evidence: p.evidence,
      })),
      sealedAt: snapshot.sealedAt,
    };
  } else {
    // 감사용 허용 목록: 실행 해시·판정 이력·내부 증표 참조·재현 정보
    payload = {
      exportAudience: 'audit',
      workspaceId: snapshot.workspaceId,
      studyId: snapshot.studyId,
      revision: snapshot.revision,
      origin: snapshot.origin,
      decision: snapshot.decision,
      holdReasons: snapshot.holdReasons,
      inputHash: snapshot.inputHash,
      codeVersion: snapshot.codeVersion,
      estimator: snapshot.estimator,
      dmnReviewer: snapshot.dmnReviewer,
      deskReviewer: snapshot.deskReviewer,
      packets: snapshot.packets,
      internalAuditRefs: snapshot.internalAuditRefs,
      sealedAt: snapshot.sealedAt,
    };
  }

  const payloadSha256 = crypto
    .createHash('sha256')
    .update(JSON.stringify(payload))
    .digest('hex');

  return {
    exportId: `exp_${snapshot.snapshotId}_${audience}_${payloadSha256.slice(0, 8)}`,
    audience,
    snapshotId: snapshot.snapshotId,
    payloadSha256,
    payload,
  };
}
