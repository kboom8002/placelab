// lib/kplacelab2/study-freeze.ts
// P02 · FR-131 · ADR-0042: CSV 입력, 연구 설계·동결(planSHA), 멱등성, 의미군 누출·중복 슬롯 차단

import crypto from 'node:crypto';
import type { DataOrigin } from './origin-guard';
import {
  classifyMedicalScope,
  enforceMedicalPolicy,
  type MedicalApprovalGrant,
} from '../governance/medical-policy';

export type StudyVertical = 'A_STAR' | 'B_BEAUTY' | 'C_PLACE' | 'M_MEDICAL';
export type StudyAudience = 'public' | 'client' | 'audit' | 'medical_private';
export type StudyState =
  | 'DRAFT'
  | 'FROZEN'
  | 'QUEUED'
  | 'RUNNING'
  | 'COLLECTED'
  | 'PARTIAL'
  | 'REVIEWED'
  | 'SEALED';
export type ProbePurpose = 'development' | 'evaluation' | 'holdout';

export class StudyFreezeError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 422) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'StudyFreezeError';
  }
}

export class FamilyLeakageError extends StudyFreezeError {
  constructor(family: string, purposes: string[]) {
    super(
      'FAMILY_LEAKAGE_DETECTED',
      `의미군(${family})이 서로 다른 목적(${purposes.join(', ')})에 동시에 사용되어 누출이 차단되었습니다 (P02 · QA-03)`,
      422
    );
    this.name = 'FamilyLeakageError';
  }
}

export class DuplicateSlotPlanError extends StudyFreezeError {
  constructor(detail: string) {
    super('DUPLICATE_SLOT_PLAN', detail, 422);
    this.name = 'DuplicateSlotPlanError';
  }
}

export class UnresolvedReferenceError extends StudyFreezeError {
  constructor(ref: string) {
    super(
      'UNRESOLVED_REFERENCE_ID',
      `미해결 참조 ID(${ref})가 포함되어 있어 전송·동결할 수 없습니다 (P02)`,
      422
    );
    this.name = 'UnresolvedReferenceError';
  }
}

export class FrozenStudyMutationError extends StudyFreezeError {
  constructor(studyId: string, revision: number) {
    super(
      'FROZEN_STUDY_IMMUTABLE',
      `연구(${studyId} r${revision})는 이미 동결되어 수정할 수 없습니다. 새 판본을 생성하세요 (P02)`,
      409
    );
    this.name = 'FrozenStudyMutationError';
  }
}

export interface QuestionCsvRow {
  parcel: string;
  scene: string;
  family: string;
  stratum: string;
  lang: string;
  market: string;
  variant: string;
  purpose: ProbePurpose;
  question: string;
  origin: DataOrigin;
  eligible_live: boolean;
}

export interface IdentityCsvRow {
  entity_id: string;
  type: 'group' | 'solo' | 'unit' | 'work';
  alias: string;
  language: string;
  parent_id: string;
  valid_from: string;
  valid_to: string;
  debut: string;
  source_ref: string;
  review_status: string;
}

export interface SkuCsvRow {
  brand_id: string;
  product_id: string;
  sku: string;
  revision: string;
  market: string;
  language: string;
  volume: string;
  unit: string;
  claim: string;
  official_url: string;
  seller_url: string;
  effective_from: string;
  expires_at: string;
  source_ref: string;
  reviewer: string;
  status: string;
}

export interface FieldCsvRow {
  scene_id: string;
  place_id: string;
  branch: string;
  path_id: string;
  claim: string;
  value: string;
  unit: string;
  timezone: string;
  effective_from: string;
  effective_to: string;
  observed_at: string;
  expires_at: string;
  owner: string;
  source_ref: string;
  permission: string;
  reviewer: string;
  state: string;
}

export interface PlannedSlotInput {
  slotId: string;
  family: string;
  scene: string;
  stratum: string;
  purpose: ProbePurpose;
  language: string;
  market: string;
  surface: string;
  searchPolicy: string;
  requestedModel: string;
  window: string;
  variant: string;
  repeat: number;
  question: string;
  questionHash: string;
  origin: DataOrigin;
  eligibleLive: boolean;
  targetEntityRef?: string;
}

export interface StudyFreezeInput {
  workspaceId: string;
  studyId: string;
  title: string;
  vertical: StudyVertical;
  audience: StudyAudience;
  origin: DataOrigin;
  region: string;
  ownerId: string;
  periodStart: string;
  periodEnd: string;
  markets: string[];
  services: Array<{ surface: string; model: string }>;
  searchPolicy: string;
  budgetLimitUsd: number;
  currency: 'USD' | 'KRW';
  pricingVersion: string;
  targetDifferencePp: number | null;
  judgingPolicyVersion: string;
  preregHash: string;
  policyHash: string;
  approvedPanelRefs?: string[];
  requiredPanelRefs?: string[];
  knownEntityRefs?: string[];
  medicalApproval?: MedicalApprovalGrant | null;
  slots: PlannedSlotInput[];
}

export interface FrozenStudyVersion {
  workspaceId: string;
  studyId: string;
  revision: number;
  state: StudyState;
  planSHA: string;
  canonicalPlanJson: string;
  idempotentReplay: boolean;
  frozenAt: string;
  input: StudyFreezeInput;
}

export function sha256Utf8(text: string): string {
  return crypto.createHash('sha256').update(text, 'utf8').digest('hex');
}

/**
 * RFC 4180 호환 CSV 파서 (BOM 제거, 따옴표 내 쉼표 보존)
 */
export function parseCsvRows(csvText: string): Array<Record<string, string>> {
  const clean = csvText.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const lines: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];
    if (ch === '"') {
      if (inQuotes && clean[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === '\n' && !inQuotes) {
      if (current.trim().length > 0) lines.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.trim().length > 0) lines.push(current);
  if (lines.length === 0) return [];

  const splitLine = (line: string): string[] => {
    const cells: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (quoted && line[i + 1] === '"') {
          cell += '"';
          i++;
        } else {
          quoted = !quoted;
        }
      } else if (ch === ',' && !quoted) {
        cells.push(cell.trim());
        cell = '';
      } else {
        cell += ch;
      }
    }
    cells.push(cell.trim());
    return cells;
  };

  const headers = splitLine(lines[0]);
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? '';
    });
    return obj;
  });
}

export function parseQuestionsCsv(csvText: string): QuestionCsvRow[] {
  const rows = parseCsvRows(csvText);
  return rows.map((r, idx) => {
    const origin = (r.origin || 'synthetic') as DataOrigin;
    if (!['synthetic', 'replay', 'live'].includes(origin)) {
      throw new StudyFreezeError('INVALID_CSV_ORIGIN', `questions.csv #${idx + 1} 잘못된 origin: ${r.origin}`);
    }
    const purpose = (r.purpose || 'development') as ProbePurpose;
    if (!['development', 'evaluation', 'holdout'].includes(purpose)) {
      throw new StudyFreezeError('INVALID_CSV_PURPOSE', `questions.csv #${idx + 1} 잘못된 purpose: ${r.purpose}`);
    }
    if (!r.question || r.question.trim().length < 2) {
      throw new StudyFreezeError('EMPTY_CSV_QUESTION', `questions.csv #${idx + 1} question 비어 있음`);
    }
    return {
      parcel: r.parcel,
      scene: r.scene,
      family: r.family,
      stratum: r.stratum,
      lang: r.lang,
      market: r.market,
      variant: r.variant,
      purpose,
      question: r.question,
      origin,
      eligible_live: String(r.eligible_live).toLowerCase() === 'true',
    };
  });
}

export function parseIdentityCsv(csvText: string): IdentityCsvRow[] {
  return parseCsvRows(csvText).map((r) => ({
    entity_id: r.entity_id ?? '',
    type: (r.type || 'group') as IdentityCsvRow['type'],
    alias: r.alias ?? '',
    language: r.language ?? '',
    parent_id: r.parent_id ?? '',
    valid_from: r.valid_from ?? '',
    valid_to: r.valid_to ?? '',
    debut: r.debut ?? '',
    source_ref: r.source_ref ?? '',
    review_status: r.review_status ?? 'pending',
  }));
}

export function parseSkuCsv(csvText: string): SkuCsvRow[] {
  return parseCsvRows(csvText).map((r) => ({
    brand_id: r.brand_id ?? '',
    product_id: r.product_id ?? '',
    sku: r.sku ?? '',
    revision: r.revision ?? '',
    market: r.market ?? '',
    language: r.language ?? '',
    volume: r.volume ?? '',
    unit: r.unit ?? '',
    claim: r.claim ?? '',
    official_url: r.official_url ?? '',
    seller_url: r.seller_url ?? '',
    effective_from: r.effective_from ?? '',
    expires_at: r.expires_at ?? '',
    source_ref: r.source_ref ?? '',
    reviewer: r.reviewer ?? '',
    status: r.status ?? 'pending',
  }));
}

export function parseFieldCsv(csvText: string): FieldCsvRow[] {
  return parseCsvRows(csvText).map((r) => ({
    scene_id: r.scene_id ?? '',
    place_id: r.place_id ?? '',
    branch: r.branch ?? '',
    path_id: r.path_id ?? '',
    claim: r.claim ?? '',
    value: r.value ?? '',
    unit: r.unit ?? '',
    timezone: r.timezone || 'Asia/Seoul',
    effective_from: r.effective_from ?? '',
    effective_to: r.effective_to ?? '',
    observed_at: r.observed_at ?? '',
    expires_at: r.expires_at ?? '',
    owner: r.owner ?? '',
    source_ref: r.source_ref ?? '',
    permission: r.permission ?? '',
    reviewer: r.reviewer ?? '',
    state: r.state ?? 'pending',
  }));
}

/**
 * 질문 CSV 행에서 실행 가능한 계획 슬롯 조합을 생성한다.
 */
export function expandQuestionsToSlots(params: {
  studyId: string;
  questions: readonly QuestionCsvRow[];
  services: ReadonlyArray<{ surface: string; model: string }>;
  searchPolicy: string;
  window: string;
  repeats: number;
}): PlannedSlotInput[] {
  const slots: PlannedSlotInput[] = [];
  let seq = 1;
  for (const q of params.questions) {
    for (const svc of params.services) {
      for (let rep = 1; rep <= params.repeats; rep++) {
        slots.push({
          slotId: `${params.studyId}-slot-${seq++}`,
          family: q.family,
          scene: q.scene,
          stratum: q.stratum,
          purpose: q.purpose,
          language: q.lang,
          market: q.market,
          surface: svc.surface,
          searchPolicy: params.searchPolicy,
          requestedModel: svc.model,
          window: params.window,
          variant: q.variant,
          repeat: rep,
          question: q.question,
          questionHash: sha256Utf8(q.question),
          origin: q.origin,
          eligibleLive: q.eligible_live,
        });
      }
    }
  }
  return slots;
}

/**
 * P02 핵심 검증:
 * 1) M01 의료 분류 시 medical_private 및 범위 승인 필수
 * 2) 미해결 참조 패널 / 대상 ID 차단
 * 3) 의미군(family)이 development 와 evaluation/holdout 에 동시 등장(번역 복제 포함) 시 FamilyLeakageError 차단 (QA-03)
 * 4) 슬롯 ID 중복 및 동일 논리 조합(family+scene+language+market+surface+searchPolicy+model+window+variant+repeat)의 다른 ID 전송 차단 (QA-04)
 * 5) live 연구에 eligibleLive=false 또는 synthetic 질문 포함 시 차단
 */
export function validateStudyPlanBeforeFreeze(input: StudyFreezeInput): void {
  if (!input.slots || input.slots.length === 0) {
    throw new StudyFreezeError('EMPTY_SLOTS', '계획 슬롯이 최소 1개 이상 필요합니다');
  }
  if (!/^[a-f0-9]{64}$/.test(input.preregHash)) {
    throw new StudyFreezeError('INVALID_PREREG_HASH', 'preregHash는 64자리 SHA-256이어야 합니다');
  }
  if (input.budgetLimitUsd < 0) {
    throw new StudyFreezeError('INVALID_BUDGET', '예산 상한은 0 이상이어야 합니다');
  }

  // M01 의료 격리 확인
  const medClass = classifyMedicalScope({
    vertical: input.vertical,
    entityName: input.title,
    text: input.slots.map((s) => s.question).join(' '),
  });
  if (medClass !== 'non_medical') {
    enforceMedicalPolicy({
      classification: medClass,
      audience: input.audience,
      action: 'private_quality_audit',
      queryText: input.slots.map((s) => s.question).join(' '),
      approval: input.medicalApproval ?? null,
    });
  }

  // BSW 승인 참조 패널 / 엔티티 검증
  if (input.requiredPanelRefs && input.requiredPanelRefs.length > 0) {
    const approved = new Set(input.approvedPanelRefs ?? []);
    for (const reqRef of input.requiredPanelRefs) {
      if (!approved.has(reqRef)) {
        throw new UnresolvedReferenceError(reqRef);
      }
    }
  }
  if (input.knownEntityRefs) {
    const knownSet = new Set(input.knownEntityRefs);
    for (const slot of input.slots) {
      if (slot.targetEntityRef && !knownSet.has(slot.targetEntityRef)) {
        throw new UnresolvedReferenceError(slot.targetEntityRef);
      }
    }
  }

  // 의미군 누출 검사 (QA-03: 같은 의미군/번역 복제가 development와 evaluation/holdout에 섞이면 거부)
  const familyPurposes = new Map<string, Set<ProbePurpose>>();
  const slotIdSet = new Set<string>();
  const logicalTupleSet = new Set<string>();

  for (const s of input.slots) {
    if (s.questionHash !== sha256Utf8(s.question)) {
      throw new StudyFreezeError(
        'QUESTION_HASH_MISMATCH',
        `슬롯(${s.slotId}) questionHash가 실제 UTF-8 본문 해시와 일치하지 않습니다`
      );
    }

    if (input.origin === 'live' && (!s.eligibleLive || s.origin === 'synthetic')) {
      throw new StudyFreezeError(
        'INELIGIBLE_LIVE_SLOT',
        `실측(live) 연구에 eligibleLive=false 또는 synthetic 슬롯(${s.slotId})을 포함할 수 없습니다`
      );
    }

    const pSet = familyPurposes.get(s.family) ?? new Set<ProbePurpose>();
    pSet.add(s.purpose);
    familyPurposes.set(s.family, pSet);

    if (slotIdSet.has(s.slotId)) {
      throw new DuplicateSlotPlanError(`중복 slotId 감지: ${s.slotId}`);
    }
    slotIdSet.add(s.slotId);

    const tupleKey = [
      s.family,
      s.scene,
      s.stratum,
      s.purpose,
      s.language,
      s.market,
      s.surface,
      s.searchPolicy,
      s.requestedModel,
      s.window,
      s.variant,
      String(s.repeat),
    ].join('::');

    if (logicalTupleSet.has(tupleKey)) {
      throw new DuplicateSlotPlanError(
        `동일 계획 조합(${tupleKey})이 다른 슬롯 ID(${s.slotId})로 중복 전송되었습니다 (QA-04)`
      );
    }
    logicalTupleSet.add(tupleKey);
  }

  for (const [family, purposes] of Array.from(familyPurposes.entries())) {
    if (purposes.size > 1) {
      throw new FamilyLeakageError(family, Array.from(purposes));
    }
  }
}

/**
 * 결정론적 canonical JSON 직렬화 (BOM 없음, LF) -> planSHA 산출
 */
export function computeStudyPlanSha(input: StudyFreezeInput): {
  planSHA: string;
  canonicalPlanJson: string;
} {
  const canonicalPayload = {
    workspaceId: input.workspaceId,
    studyId: input.studyId,
    vertical: input.vertical,
    audience: input.audience,
    origin: input.origin,
    region: input.region,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    markets: [...input.markets].sort(),
    services: [...input.services].sort((a, b) =>
      `${a.surface}:${a.model}`.localeCompare(`${b.surface}:${b.model}`)
    ),
    searchPolicy: input.searchPolicy,
    budgetLimitUsd: input.budgetLimitUsd,
    currency: input.currency,
    pricingVersion: input.pricingVersion,
    targetDifferencePp: input.targetDifferencePp,
    judgingPolicyVersion: input.judgingPolicyVersion,
    preregHash: input.preregHash,
    policyHash: input.policyHash,
    slots: [...input.slots]
      .map((s) => ({
        slotId: s.slotId,
        family: s.family,
        scene: s.scene,
        stratum: s.stratum,
        purpose: s.purpose,
        language: s.language,
        market: s.market,
        surface: s.surface,
        searchPolicy: s.searchPolicy,
        requestedModel: s.requestedModel,
        window: s.window,
        variant: s.variant,
        repeat: s.repeat,
        questionHash: s.questionHash,
      }))
      .sort((a, b) => a.slotId.localeCompare(b.slotId)),
  };
  const canonicalPlanJson = JSON.stringify(canonicalPayload);
  return {
    planSHA: sha256Utf8(canonicalPlanJson),
    canonicalPlanJson,
  };
}

/**
 * P02 연구 동결기:
 * - 동일 계획 재등록(planSHA 일치) -> 멱등 반환 (idempotentReplay = true, 동일 revision)
 * - 변경된 계획 재동결 -> 새 판본(revision + 1, 새 planSHA) 발행
 */
export function freezeStudyPlan(
  input: StudyFreezeInput,
  existingVersions: readonly FrozenStudyVersion[] = []
): FrozenStudyVersion {
  validateStudyPlanBeforeFreeze(input);
  const { planSHA, canonicalPlanJson } = computeStudyPlanSha(input);

  const matching = existingVersions.find(
    (v) => v.workspaceId === input.workspaceId && v.studyId === input.studyId && v.planSHA === planSHA
  );
  if (matching) {
    return {
      ...matching,
      idempotentReplay: true,
    };
  }

  const maxRev = existingVersions
    .filter((v) => v.workspaceId === input.workspaceId && v.studyId === input.studyId)
    .reduce((acc, v) => Math.max(acc, v.revision), 0);

  return {
    workspaceId: input.workspaceId,
    studyId: input.studyId,
    revision: maxRev + 1,
    state: 'FROZEN',
    planSHA,
    canonicalPlanJson,
    idempotentReplay: false,
    frozenAt: new Date().toISOString(),
    input,
  };
}
