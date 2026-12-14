// lib/measurement/grid-analyzer.ts
// docs/measurement-spec: 질문과 주체의 격자(Grid) 엔진
// 규율: spec/04_판정_규칙.md §8, schema/grid.schema.json
// 불변식: not_applicable(해당없음)과 blank(공란) 구분, 빈칸 개수 합산 금지,
//        canon_absent(정본 부재) 시 실질 개선 주체(ownership) 및 계층(tier) 귀속.

import type {
  Question,
  Grid,
  GridRow,
  GridCell,
  ActorRole,
  GridCellValue,
  OwnershipTier,
  SupplyGap6Way,
} from '@/lib/types/measurement-spec';

export interface EvaluatedCellInput {
  questionId: string;
  actorRole: ActorRole;
  value: GridCellValue;
  evidenceUrl?: string;
}

export interface GridAnalyzeOptions {
  agencyHandle: string;
  windowStart: string;
  windowEnd: string;
  questions: Question[];
  cellInputs?: EvaluatedCellInput[];
}

const ALL_ROLES: ActorRole[] = [
  'agency_hq',
  'affiliate',
  'upper_tier',
  'institution',
  'private',
];

/**
 * 기본 주체별 소관 여부 휴리스틱 (입력 데이터가 없을 때 규격 기본값 도출용)
 */
function defaultRoleApplicability(question: Question, role: ActorRole): boolean {
  if (question.owner_role === role) return true;
  if (role === 'agency_hq') return true; // 본청은 총괄
  if (role === 'upper_tier' && question.source_basis.includes('광역')) return true;
  return false;
}

export interface SupplyGapClassificationInput {
  investigated: boolean;
  sourceAccessible: boolean;
  applicable: boolean;
  sourcePresentInOrigin: boolean;
  conditionSatisfiedInOrigin: boolean;
  answerAccurate: boolean;
  ownerVerified: boolean;
}

export interface SupplyGapClassificationResult {
  status: SupplyGap6Way;
  canCreateCorrectionRequest: boolean;
  routeTo:
    | 'bsw_investigation_queue'
    | 'source_owner_correction'
    | 'studio_republish'
    | 'model_reobserve'
    | 'closed';
  reasonKo: string;
}

/**
 * K05 §4: 공급 공백 6분류 판별기 (미조사 → 공급 공백 확정 자동 전환 금지).
 */
export function classifySupplyGap6Way(
  input: SupplyGapClassificationInput
): SupplyGapClassificationResult {
  if (!input.investigated) {
    return {
      status: 'uninvestigated',
      canCreateCorrectionRequest: false,
      routeTo: 'bsw_investigation_queue',
      reasonKo: '아직 원천 조사가 완료되지 않아 공급 공백으로 확정하지 않고 조사 대기함으로 보냅니다.',
    };
  }
  if (!input.applicable) {
    return {
      status: 'not_applicable',
      canCreateCorrectionRequest: false,
      routeTo: 'closed',
      reasonKo: '해당 단위에 적용되지 않는 문항입니다.',
    };
  }
  if (!input.sourceAccessible) {
    return {
      status: 'source_inaccessible',
      canCreateCorrectionRequest: false,
      routeTo: 'bsw_investigation_queue',
      reasonKo: '원문 출처 접근 불가 상태로 주장 지지 판정 및 정정 의뢰를 유보합니다.',
    };
  }
  if (!input.sourcePresentInOrigin) {
    return {
      status: 'confirmed_absent',
      canCreateCorrectionRequest: input.ownerVerified,
      routeTo: input.ownerVerified ? 'source_owner_correction' : 'bsw_investigation_queue',
      reasonKo: input.ownerVerified
        ? '확인 범위 내 정본 원천 부재가 확인되어 소유 주체에게 보강 의뢰를 연결합니다.'
        : '원천 부재로 보이나 소유 주체가 미상이어서 조사 대기함으로 보냅니다.',
    };
  }
  if (!input.conditionSatisfiedInOrigin) {
    return {
      status: 'source_present_condition_missing',
      canCreateCorrectionRequest: input.ownerVerified,
      routeTo: input.ownerVerified ? 'studio_republish' : 'bsw_investigation_queue',
      reasonKo: '원문은 존재하나 질문의 핵심 결정 조건(예외·시각·구분)이 누락되어 있습니다.',
    };
  }
  if (!input.answerAccurate) {
    return {
      status: 'source_present_answer_wrong',
      canCreateCorrectionRequest: false,
      routeTo: 'model_reobserve',
      reasonKo: '원문 조건은 충분하나 AI 답변이 오해·혼동하여 재관측 또는 표현 실험 대상으로 분류합니다.',
    };
  }
  return {
    status: 'source_present_answer_wrong',
    canCreateCorrectionRequest: false,
    routeTo: 'closed',
    reasonKo: '원문과 답변 모두 확인되었습니다.',
  };
}

/**
 * 질문과 주체의 격자 생성 및 정본 부재/미조사 분리 판정 (K05 §4)
 */
export function buildGrid(options: GridAnalyzeOptions): Grid {
  const gridId = `GRD-${new Date().toISOString().slice(0, 10).replace(/-/g, '')}-${options.agencyHandle}-${Math.random().toString(36).slice(2, 8)}`;
  const inputMap = new Map<string, EvaluatedCellInput>();
  const inspectedQuestions = new Set<string>();

  if (options.cellInputs) {
    for (const inp of options.cellInputs) {
      inputMap.set(`${inp.questionId}:${inp.actorRole}`, inp);
      inspectedQuestions.add(inp.questionId);
    }
  }

  const rows: GridRow[] = options.questions.map((q) => {
    const hasInspectionData = inspectedQuestions.has(q.id);
    const cells: GridCell[] = ALL_ROLES.map((role) => {
      const key = `${q.id}:${role}`;
      const found = inputMap.get(key);

      if (found) {
        return {
          actor_role: role,
          value: found.value,
          evidence_url: found.evidenceUrl,
        };
      }

      const isApplicable = defaultRoleApplicability(q, role);
      return {
        actor_role: role,
        value: isApplicable ? 'blank' : 'not_applicable',
      };
    });

    // K05 §4: 조사칸(cellInputs)이 전혀 없거나 소유 주체가 'none' 인 경우
    // 자동으로 확정 공급 공백(canon_absent + agency_hq)으로 귀속하지 않고 미조사로 보존한다.
    if (!hasInspectionData || q.owner_role === 'none') {
      return {
        question_id: q.id,
        cells,
        row_verdict: 'uninvestigated',
        inspection_status: 'uninvestigated',
        investigation_queue: true,
      };
    }

    const hasPublished = cells.some((c) => c.value === 'published');
    const rowVerdict: 'canon_absent' | 'canon_present' = hasPublished
      ? 'canon_present'
      : 'canon_absent';

    if (rowVerdict === 'canon_absent') {
      const ownerRole = q.owner_role as Exclude<ActorRole, 'none'>;
      let tier: OwnershipTier = 'direct';

      if (ownerRole === 'affiliate') tier = 'affiliate';
      else if (ownerRole === 'upper_tier' || ownerRole === 'institution') tier = 'partner';
      else if (ownerRole === 'private') tier = 'out_of_reach';

      return {
        question_id: q.id,
        cells,
        row_verdict: 'canon_absent',
        inspection_status: 'confirmed_absent',
        investigation_queue: false,
        ownership: {
          owner_role: ownerRole,
          tier,
          rationale: `질문 필지 요건상 정본 관리 주체 (${ownerRole})`,
        },
      };
    }

    return {
      question_id: q.id,
      cells,
      row_verdict: 'canon_present',
    };
  });

  return {
    grid_id: gridId,
    agency_handle: options.agencyHandle,
    observed_window: {
      start: options.windowStart,
      end: options.windowEnd,
    },
    rows,
  };
}
