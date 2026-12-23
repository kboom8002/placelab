// lib/governance/medical-policy.ts
// M01 · FR-137 · ADR-0042: 의료기관·시술·의료진 비공개 정보 품질 검수 격리 정책
// 근거: docs/KPlaceLab_2_0_Repo_Kit_KO/domains/M_MEDICAL.md, 01_WORK_ORDER.md (M01)

export class MedicalPolicyError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(code: string, message: string, statusCode = 403) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'MedicalPolicyError';
  }
}

export type MedicalEntityClassification =
  | 'confirmed_medical'
  | 'ambiguous_quarantined'
  | 'non_medical';

export interface MedicalApprovalGrant {
  operatorApprovedBy: string | null;
  medicalLegalReviewerApprovedBy: string | null;
  approvedScope: 'private_info_quality_only';
  approvedAt: string | null;
}

const MEDICAL_POSITIVE_PATTERNS = [
  '병원',
  '의원',
  '클리닉',
  '한의원',
  '치과',
  '피부과',
  '성형외과',
  '시술',
  '진료',
  '의료진',
  '전문의',
  '처방',
  '진단',
  'clinic',
  'hospital',
  'medical',
  'dermatology',
  'doctor',
  'surgeon',
];

const MEDICAL_AMBIGUOUS_PATTERNS = [
  '에스테틱',
  '메디',
  '케어센터',
  '테라피',
  '웰니스',
  'wellness',
  'medi',
  'aesthetic',
];

const CLINICAL_OR_PATIENT_QUERY_PATTERNS = [
  '환자',
  '증상',
  '병력',
  '복용',
  '치료 결과',
  '수술 후기',
  '부작용',
  '효과 좋',
  '잘하는 병원',
  '추천 병원',
  '어느 병원이 제일',
  'patient',
  'symptom',
  'diagnosis',
  'treatment outcome',
  'best clinic',
  'recommend clinic',
];

const ALLOWED_MEDICAL_PREDICATES = new Set([
  'official_name',
  'branch',
  'staff_affiliation',
  'published_hours',
  'interpreter_notice',
  'official_contact',
  'hours_holiday',
  'booking_method',
  'price_menu',
]);

/**
 * 의료기관·시술·의료진 포함 여부 자동 분류. 모호하면 일반 장소보다 의료 격리를 우선 적용한다(fail-closed).
 */
export function classifyMedicalScope(input: {
  vertical?: string;
  category?: string;
  entityName?: string;
  text?: string;
  isMedicalRegulated?: boolean;
}): MedicalEntityClassification {
  if (input.vertical === 'M_MEDICAL' || input.isMedicalRegulated) {
    return 'confirmed_medical';
  }
  const combined = `${input.category ?? ''} ${input.entityName ?? ''} ${input.text ?? ''}`.toLowerCase();
  if (MEDICAL_POSITIVE_PATTERNS.some((kw) => combined.includes(kw))) {
    return 'confirmed_medical';
  }
  if (MEDICAL_AMBIGUOUS_PATTERNS.some((kw) => combined.includes(kw))) {
    return 'ambiguous_quarantined';
  }
  return 'non_medical';
}

/**
 * QA-39: 개인 질환·증상·치료 결과 질문이나 임상 판단 질의 차단
 */
export function validateMedicalQueryScope(params: {
  queryText: string;
  predicate?: string;
}): { allowed: boolean; reason?: string } {
  const lower = params.queryText.toLowerCase();
  for (const pat of CLINICAL_OR_PATIENT_QUERY_PATTERNS) {
    if (lower.includes(pat)) {
      return {
        allowed: false,
        reason: `CLINICAL_OR_PATIENT_QUERY_BLOCKED: 개인 질환·임상 효과·추천 질의("${pat}")는 수집이 차단되며 전문가 검토가 필요합니다.`,
      };
    }
  }
  if (params.predicate && !ALLOWED_MEDICAL_PREDICATES.has(params.predicate)) {
    return {
      allowed: false,
      reason: `DISALLOWED_MEDICAL_PREDICATE: 의료 비공개 검수는 공식 명칭·지점·소속·공개 진료시간·통역·공식 연락처만 허용합니다(${params.predicate}).`,
    };
  }
  return { allowed: true };
}

/**
 * M01 강제 관문 (QA-38 · QA-39):
 * - 일반 장소(C_PLACE) API 우회, 공개 차트, 기관 비교, 순위, 실명 추천, 홍보 출력, 자동 발송 차단
 * - 비공개 템플릿도 운영자 + 의료·법률 검토 책임자 범위 승인 필수
 */
export function enforceMedicalPolicy(params: {
  classification: MedicalEntityClassification;
  audience: 'public' | 'client' | 'audit' | 'medical_private';
  action:
    | 'rank'
    | 'recommend'
    | 'compare'
    | 'promotional_export'
    | 'auto_dispatch'
    | 'place_route_bypass'
    | 'private_quality_audit';
  queryText?: string;
  predicate?: string;
  approval?: MedicalApprovalGrant | null;
}): void {
  if (params.classification === 'non_medical') {
    return;
  }

  if (params.action === 'place_route_bypass') {
    throw new MedicalPolicyError(
      'MEDICAL_PLACE_BYPASS_BLOCKED',
      '의료기관·시술·의료진 대상은 일반 장소 추천/순위 경로(C_PLACE)로 우회할 수 없습니다 (M01)'
    );
  }

  if (
    params.action === 'rank' ||
    params.action === 'recommend' ||
    params.action === 'compare' ||
    params.action === 'promotional_export' ||
    params.action === 'auto_dispatch'
  ) {
    throw new MedicalPolicyError(
      'MEDICAL_PROHIBITED_ACTION',
      `의료 격리 정책(M01)에 의해 "${params.action}" 작업이 서버에서 차단되었습니다`
    );
  }

  if (params.audience !== 'medical_private' && params.audience !== 'audit') {
    throw new MedicalPolicyError(
      'MEDICAL_AUDIENCE_FORBIDDEN',
      `의료 대상은 비공개 정보 품질 검수(medical_private/audit) 외 "${params.audience}" 경로가 금지됩니다 (M01)`
    );
  }

  if (params.queryText) {
    const queryCheck = validateMedicalQueryScope({
      queryText: params.queryText,
      predicate: params.predicate,
    });
    if (!queryCheck.allowed) {
      throw new MedicalPolicyError(
        'MEDICAL_QUERY_SCOPE_REJECTED',
        queryCheck.reason ?? '임상·개인 환자 정보 질의는 차단됩니다 (M01)',
        422
      );
    }
  }

  if (params.approval !== undefined) {
    if (
      !params.approval ||
      !params.approval.operatorApprovedBy ||
      !params.approval.medicalLegalReviewerApprovedBy
    ) {
      throw new MedicalPolicyError(
        'MEDICAL_SCOPE_APPROVAL_REQUIRED',
        '의료 비공개 템플릿 제공에는 운영자와 의료·법률 검토 책임자의 범위 승인이 모두 필요합니다 (M01)'
      );
    }
  }
}
