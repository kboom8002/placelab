// lib/maps/core/cause-diagnosis.ts
// 6단계 원인 소거 진단 트리(Stage 1~6) · 3값 입력 및 관측 우선 엔진
// 근거: ADR-0026, ADR-0036, FR-100, FR-109, docs/answerray/spec/04_DIAGNOSIS_INTEGRATION.md
// 불변식: INV-2 (미확인을 통과로 합치지 않음), ARAY-INV-05, 방화벽(signals/billing 미참조)

import { MAPS_STAGE_PRESCRIPTION_META } from './constants';
import type {
  MapsCauseTri,
  MapsCrawlBlockReason,
  MapsDiagnosisBasis,
  MapsDiagnosisNote,
  MapsDiagnosisStage,
  MapsPrescriptionCode,
  MapsVerdict6Way,
} from './types';

export type CauseTri = MapsCauseTri;
export type CrawlBlockReason = MapsCrawlBlockReason;

export interface CauseSignalInput {
  /** Stage 1: 공식 도메인 내에 해당 속성이 적힌 웹페이지가 존재하는가 */
  hasCanonicalWebPage: boolean | CauseTri;
  /** Stage 2: 수집기(robots.txt 및 HTTP 200 SSR) 접근이 열려 있는가 */
  isCrawlAccessible: boolean | CauseTri;
  /** Stage 3: 검색 도구/관측 인용에 공식 도메인이 포착되는가 */
  isCapturedInSearchCandidates: boolean | CauseTri;
  /** Stage 4: 문서가 통이미지/스캔 PDF가 아닌 기계 가독 HTML/JSON-LD 구조인가 */
  isMachineParseableHtmlOrJsonLd: boolean | CauseTri;
  /** Stage 5: 웹상에 구버전 공지나 외부 요약본과의 날짜/내용 충돌이 없는가 */
  isFreeOfOutdatedConflict: boolean | CauseTri;
  /** Stage 2 차단 사유 목록 */
  crawlBlockReasons?: readonly CrawlBlockReason[];
  /** 관측된 대표 판정 */
  sampleVerdict?: MapsVerdict6Way;
}

export interface CauseDiagnosisResult {
  diagnosisStage: MapsDiagnosisStage;
  stageOrder: number;
  stageLabelKo: string;
  prescriptionCode: MapsPrescriptionCode;
  prescriptionTitleKo: string;
  prescriptionSteps: string[];
  feasibility: number;
  costEfficiency: number;
  diagnosisBasis: Exclude<MapsDiagnosisBasis, 'seed'>;
  unknownStages: MapsDiagnosisStage[];
  notes: MapsDiagnosisNote[];
  crawlBlockReasons: CrawlBlockReason[];
}

const STAGE_ORDER_ALL: readonly MapsDiagnosisStage[] = [
  'S1_existence',
  'S2_crawl_access',
  'S3_indexing_discoverability',
  'S4_parseability',
  'S5_conflict_recency',
  'S6_model_internal',
];

const STAGE_CHECKS: ReadonlyArray<
  readonly [
    Exclude<MapsDiagnosisStage, 'S6_model_internal'>,
    keyof Pick<
      CauseSignalInput,
      | 'hasCanonicalWebPage'
      | 'isCrawlAccessible'
      | 'isCapturedInSearchCandidates'
      | 'isMachineParseableHtmlOrJsonLd'
      | 'isFreeOfOutdatedConflict'
    >,
  ]
> = [
  ['S1_existence', 'hasCanonicalWebPage'],
  ['S2_crawl_access', 'isCrawlAccessible'],
  ['S3_indexing_discoverability', 'isCapturedInSearchCandidates'],
  ['S4_parseability', 'isMachineParseableHtmlOrJsonLd'],
  ['S5_conflict_recency', 'isFreeOfOutdatedConflict'],
];

function normalizeTri(value: boolean | CauseTri): CauseTri {
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }
  return value;
}

function finalizeResult(
  stage: MapsDiagnosisStage,
  seenUnknown: readonly MapsDiagnosisStage[],
  notes: readonly MapsDiagnosisNote[],
  crawlBlockReasons?: readonly CrawlBlockReason[]
): CauseDiagnosisResult {
  const stageIdx = STAGE_ORDER_ALL.indexOf(stage);
  const earlierUnknown = seenUnknown.filter(
    (u) => STAGE_ORDER_ALL.indexOf(u) < stageIdx
  );

  let diagnosisBasis: Exclude<MapsDiagnosisBasis, 'seed'>;
  if (earlierUnknown.length === 0) {
    diagnosisBasis = 'observed';
  } else if (stage === 'S6_model_internal') {
    diagnosisBasis = 'undetermined';
  } else {
    diagnosisBasis = 'partly_assumed';
  }

  const meta = MAPS_STAGE_PRESCRIPTION_META[stage];

  return {
    diagnosisStage: stage,
    stageOrder: meta.stageOrder,
    stageLabelKo: meta.stageLabelKo,
    prescriptionCode: meta.prescriptionCode,
    prescriptionTitleKo: meta.prescriptionTitleKo,
    prescriptionSteps: [...meta.defaultSteps],
    feasibility: meta.defaultFeasibility,
    costEfficiency: meta.defaultCostEfficiency,
    diagnosisBasis,
    unknownStages: earlierUnknown,
    notes: [...notes],
    crawlBlockReasons: crawlBlockReasons ? [...crawlBlockReasons] : [],
  };
}

/**
 * ADR-0036: 3값 입력('yes' | 'no' | 'unknown') 및 관측 우선 규칙으로 병목 단계를 산출한다.
 * - 불리언 입력은 true -> 'yes', false -> 'no' 로 받아 기존 호출부와 하위 호환한다.
 * - 'unknown' 은 통과로 치지 않고 unknownStages 에 기록한다.
 * - 2단계가 'no' 여도 3단계(검색 후보 포착)가 'yes' 로 관측됐으면 2단계를 병목으로 단정하지 않고
 *   notes 에 's2_declared_block_but_captured' 를 남긴 뒤 다음 단계로 진행한다.
 */
export function diagnoseCause6Stage(
  signal: CauseSignalInput
): CauseDiagnosisResult {
  const notes: MapsDiagnosisNote[] = [];
  const unknown: MapsDiagnosisStage[] = [];
  const captured =
    normalizeTri(signal.isCapturedInSearchCandidates) === 'yes';

  for (const [stage, key] of STAGE_CHECKS) {
    let value = normalizeTri(signal[key]);

    if (
      stage === 'S5_conflict_recency' &&
      signal.sampleVerdict === 'outdated'
    ) {
      value = 'no';
    }

    if (value === 'unknown') {
      unknown.push(stage);
      continue;
    }

    if (value === 'no') {
      if (stage === 'S2_crawl_access' && captured) {
        notes.push('s2_declared_block_but_captured');
        continue;
      }
      return finalizeResult(
        stage,
        unknown,
        notes,
        signal.crawlBlockReasons
      );
    }
  }

  return finalizeResult(
    'S6_model_internal',
    unknown,
    notes,
    signal.crawlBlockReasons
  );
}
