// lib/maps/signals/artifacts/index.ts
// 처방 실행물 통합 생성·검증·해시 파이프라인 및 재수집 배포 확인 판정기
// 순서 (AWP04): 생성 -> 정본 밖 숫자 검사 -> 화면·JSON-LD 일치 검사 -> lintMapsCopy -> SHA-256 해시
// 하나라도 실패하면 실행물을 절대 내보내지 않는다 (ARAY-INV-06, ARAY-INV-07).

import crypto from 'crypto';
import { lintMapsCopy, type LintMapsCopyOptions } from '@/lib/maps/core/copy-lint';
import type { MapsIntervention } from '@/lib/maps/core/types';
import type { FactResult, PageSignal } from '../contract';
import {
  artifactNumbersOutsideLedger,
  collectAllowedLedgerStrings,
  verifyP4HtmlAndJsonLdConsistency,
  type ArtifactLedgerFact,
} from './ledger-guard';
import {
  buildRawP2RobotsDraft,
  type BuildP2RobotsInput,
} from './p2-robots';
import {
  ARTIFACT_MAX_RISK_WEIGHT_EXCLUSIVE,
  buildRawP4FactsDraft,
  type BuildP4FactsInput,
} from './p4-facts';

export {
  ARTIFACT_MAX_RISK_WEIGHT_EXCLUSIVE,
  artifactNumbersOutsideLedger,
  collectAllowedLedgerStrings,
  verifyP4HtmlAndJsonLdConsistency,
  type ArtifactLedgerFact,
  type BuildP2RobotsInput,
  type BuildP4FactsInput,
};

export class ArtifactValidationError extends Error {
  readonly code:
    | 'NUMBERS_OUTSIDE_LEDGER'
    | 'HTML_JSONLD_MISMATCH'
    | 'COPY_LINT_FAILED';

  constructor(code: ArtifactValidationError['code'], message: string) {
    super(message);
    this.name = 'ArtifactValidationError';
    this.code = code;
  }
}

export interface VerifiedPrescriptionArtifact {
  prescriptionCode: 'P2_open_robots_sitemap' | 'P4_html_table_jsonld';
  actionType: MapsIntervention['actionType'];
  content: string;
  artifactHash: string;
  isAuxiliary: boolean;
  includedFactVersionIds: string[];
  excludedHighRiskProps: string[];
}

function sha256Hex(content: string): string {
  return crypto.createHash('sha256').update(content, 'utf8').digest('hex');
}

/**
 * 외부 또는 내부에서 조립된 P4 HTML 조각이 정본 대장 무창작·화면/JSON-LD 일치·문구 규칙을 모두 통과하는지 검사한다.
 */
export function validateAndHashP4Html(params: {
  html: string;
  ledgerFacts: readonly ArtifactLedgerFact[];
  copyLintOptions?: LintMapsCopyOptions;
}): { artifactHash: string } {
  const allowedStrings = collectAllowedLedgerStrings(params.ledgerFacts);
  const extraNums = artifactNumbersOutsideLedger(params.html, allowedStrings);
  if (extraNums.length > 0) {
    throw new ArtifactValidationError(
      'NUMBERS_OUTSIDE_LEDGER',
      `확인된 정본 대장에 없는 숫자 토큰이 발견되었습니다: ${extraNums.join(', ')}`
    );
  }

  const verifiedOnly = params.ledgerFacts.filter(
    (f) =>
      (f.confirm_level === 'doc_verified' ||
        f.confirm_level === 'owner_signed') &&
      (f.risk_weight ?? 1) < ARTIFACT_MAX_RISK_WEIGHT_EXCLUSIVE
  );

  const syncCheck = verifyP4HtmlAndJsonLdConsistency(params.html, verifiedOnly);
  if (!syncCheck.ok) {
    throw new ArtifactValidationError(
      'HTML_JSONLD_MISMATCH',
      syncCheck.reason ?? '화면 글과 JSON-LD 값이 일치하지 않습니다'
    );
  }

  const lint = lintMapsCopy(params.html, params.copyLintOptions);
  if (!lint.passed) {
    throw new ArtifactValidationError(
      'COPY_LINT_FAILED',
      `문구 검사 실패: ${lint.violations.map((v) => v.messageKo).join('; ')}`
    );
  }

  return { artifactHash: sha256Hex(params.html) };
}

export function generateP4FactsArtifact(
  input: BuildP4FactsInput & { copyLintOptions?: LintMapsCopyOptions }
): VerifiedPrescriptionArtifact {
  const draft = buildRawP4FactsDraft(input);

  const allowedStrings = collectAllowedLedgerStrings(
    draft.includedVerifiedFacts
  );
  const extraNums = artifactNumbersOutsideLedger(draft.html, allowedStrings);
  if (extraNums.length > 0) {
    throw new ArtifactValidationError(
      'NUMBERS_OUTSIDE_LEDGER',
      `확인된 정본 대장에 없는 숫자 토큰이 발견되었습니다: ${extraNums.join(', ')}`
    );
  }

  const syncCheck = verifyP4HtmlAndJsonLdConsistency(
    draft.html,
    draft.includedVerifiedFacts
  );
  if (!syncCheck.ok) {
    throw new ArtifactValidationError(
      'HTML_JSONLD_MISMATCH',
      syncCheck.reason ?? '화면 글과 JSON-LD 값이 일치하지 않습니다'
    );
  }

  const lint = lintMapsCopy(draft.html, input.copyLintOptions);
  if (!lint.passed) {
    throw new ArtifactValidationError(
      'COPY_LINT_FAILED',
      `문구 검사 실패: ${lint.violations.map((v) => v.messageKo).join('; ')}`
    );
  }

  return {
    prescriptionCode: 'P4_html_table_jsonld',
    actionType: 'html_table_refactor',
    content: draft.html,
    artifactHash: sha256Hex(draft.html),
    isAuxiliary: false,
    includedFactVersionIds: draft.includedVerifiedFacts.map(
      (f) => f.fact_version_id
    ),
    excludedHighRiskProps: draft.excludedHighRiskProps,
  };
}

export function generateP2RobotsArtifact(
  input: BuildP2RobotsInput & { copyLintOptions?: LintMapsCopyOptions }
): VerifiedPrescriptionArtifact {
  const draft = buildRawP2RobotsDraft(input);

  const allowedStrings = input.sitemapUrl ? [input.sitemapUrl] : [];
  const extraNums = artifactNumbersOutsideLedger(draft.content, allowedStrings);
  if (extraNums.length > 0) {
    throw new ArtifactValidationError(
      'NUMBERS_OUTSIDE_LEDGER',
      `P2 실행물에 허용되지 않은 숫자 토큰이 있습니다: ${extraNums.join(', ')}`
    );
  }

  const lint = lintMapsCopy(draft.content, input.copyLintOptions);
  if (!lint.passed) {
    throw new ArtifactValidationError(
      'COPY_LINT_FAILED',
      `문구 검사 실패: ${lint.violations.map((v) => v.messageKo).join('; ')}`
    );
  }

  return {
    prescriptionCode: 'P2_open_robots_sitemap',
    actionType: 'robots_sitemap_update',
    content: draft.content,
    artifactHash: sha256Hex(draft.content),
    isAuxiliary: draft.isAuxiliary,
    includedFactVersionIds: [],
    excludedHighRiskProps: [],
  };
}

export interface DeploymentVerificationInput {
  actionType: MapsIntervention['actionType'];
  baselineMethodVersion?: string | null;
  recollectedSignal: PageSignal;
  recollectedFacts: readonly FactResult[];
  targetFactVersionIds?: readonly string[];
}

export interface DeploymentVerificationOutcome {
  verified: boolean;
  verifiedCrawlAt: string | null;
}

/**
 * spec/05 §4: 재수집 신호로 처방 실행물이 페이지에 실제로 반영되었는지 확인한다.
 * - 전후 비교는 동일한 method_version 끼리만 허용한다 (ARAY-INV-09).
 * - P2 는 robots_search_index === 'open', P4 는 대상 정본의 in_raw_text === 'yes' 일 때만 verified_crawl_at 을 채운다.
 */
export function evaluateDeploymentVerification(
  input: DeploymentVerificationInput
): DeploymentVerificationOutcome {
  if (
    input.baselineMethodVersion &&
    input.baselineMethodVersion !== input.recollectedSignal.method_version
  ) {
    return { verified: false, verifiedCrawlAt: null };
  }

  if (input.actionType === 'robots_sitemap_update') {
    if (input.recollectedSignal.robots_search_index === 'open') {
      return {
        verified: true,
        verifiedCrawlAt: input.recollectedSignal.collected_at,
      };
    }
    return { verified: false, verifiedCrawlAt: null };
  }

  if (
    input.actionType === 'html_table_refactor' ||
    input.actionType === 'jsonld_embed'
  ) {
    const requiredIds =
      input.targetFactVersionIds && input.targetFactVersionIds.length > 0
        ? input.targetFactVersionIds
        : input.recollectedFacts.map((f) => f.fact_version_id);

    if (requiredIds.length === 0) {
      return { verified: false, verifiedCrawlAt: null };
    }

    const factMap = new Map(
      input.recollectedFacts.map((f) => [f.fact_version_id, f])
    );
    const allInRawText = requiredIds.every(
      (id) => factMap.get(id)?.in_raw_text === 'yes'
    );

    if (allInRawText) {
      return {
        verified: true,
        verifiedCrawlAt: input.recollectedSignal.collected_at,
      };
    }
  }

  return { verified: false, verifiedCrawlAt: null };
}
