// lib/maps/signals/proof-link.ts
// 재수집 배포 확인된 속성(처리군)과 미배포 속성(대조군)을 estimateMapsEffect 입력으로 조립하고
// 신호 변화 문단과 AI 답변 변화 문단을 엄격히 분리해 산출한다 (spec/06 §3, ARAY-INV-07, AWP05).

import { lintMapsCopy } from '@/lib/maps/core/copy-lint';
import {
  estimateMapsEffect,
  type CohortRateWindow,
  type EstimateMapsEffectInput,
  type MapsEffectEstimateResult,
} from '@/lib/maps/core/effect';
import type { CanaryDriftResult } from '@/lib/maps/core/fingerprint';
import type { MapsGapTask, MapsIntervention, MapsJudgment } from '@/lib/maps/core/types';
import { getActiveJudgments } from '@/lib/maps/core/verdict';
import { ANSWERRAY_UI_COPY } from './copy';

export interface AssembleProofFromSignalsInput {
  entityId: string;
  allPropKeys: readonly string[];
  gapTasks: readonly Pick<MapsGapTask, 'gapTaskId' | 'propKey'>[];
  interventions: readonly MapsIntervention[];
  preJudgments: readonly MapsJudgment[];
  postJudgments: readonly MapsJudgment[];
  methodVersion: string;
  canaryChecksDuringWindow?: readonly CanaryDriftResult[];
}

export interface ProofLinkOutput {
  treatedPropKeys: string[];
  controlPropKeys: string[];
  effectInput: EstimateMapsEffectInput;
  effectResult: MapsEffectEstimateResult;
  /** 문단 1: 페이지 신호(글자 반영) 확인 사실만 기술 */
  signalChangeParagraphKo: string;
  /** 문단 2: 대조군 기반 AI 답변 측정 결과만 별도 문단으로 기술 (C-14 미검증 명시) */
  answerChangeParagraphKo: string;
}

function summarizeFactualWindow(
  entityId: string,
  propKeys: ReadonlySet<string>,
  preActive: readonly MapsJudgment[],
  postActive: readonly MapsJudgment[]
): CohortRateWindow {
  const preMatched = preActive.filter(
    (j) => j.targetEntityId === entityId && propKeys.has(j.propKey)
  );
  const postMatched = postActive.filter(
    (j) => j.targetEntityId === entityId && propKeys.has(j.propKey)
  );

  return {
    preNumerator: preMatched.filter((j) => j.verdict === 'correct').length,
    preDenominator: preMatched.length,
    postNumerator: postMatched.filter((j) => j.verdict === 'correct').length,
    postDenominator: postMatched.length,
  };
}

export function buildProofLinkFromVerifiedSignals(
  input: AssembleProofFromSignalsInput
): ProofLinkOutput {
  const gapPropById = new Map(
    input.gapTasks.map((g) => [g.gapTaskId, g.propKey])
  );

  const treatedSet = new Set<string>();
  for (const inv of input.interventions) {
    if (inv.verifiedCrawlAt !== null) {
      const pk = gapPropById.get(inv.gapTaskId);
      if (pk) treatedSet.add(pk);
    }
  }

  const treatedPropKeys = input.allPropKeys.filter((pk) => treatedSet.has(pk));
  const controlPropKeys = input.allPropKeys.filter((pk) => !treatedSet.has(pk));

  const preActive = getActiveJudgments(input.preJudgments);
  const postActive = getActiveJudgments(input.postJudgments);

  const treatedWindow = summarizeFactualWindow(
    input.entityId,
    new Set(treatedPropKeys),
    preActive,
    postActive
  );

  const controlWindow =
    controlPropKeys.length > 0
      ? summarizeFactualWindow(
          input.entityId,
          new Set(controlPropKeys),
          preActive,
          postActive
        )
      : null;

  const hasUsableControl =
    controlWindow !== null &&
    controlWindow.preDenominator > 0 &&
    controlWindow.postDenominator > 0;

  const effectInput: EstimateMapsEffectInput = {
    treated: treatedWindow,
    control: hasUsableControl ? controlWindow : null,
    canaryChecksDuringWindow: input.canaryChecksDuringWindow,
  };

  const effectResult = estimateMapsEffect(effectInput);

  const signalChangeParagraphKo =
    treatedPropKeys.length > 0
      ? `[페이지 신호 확인 · ${input.methodVersion}] 전체 ${input.allPropKeys.length}개 속성 중 ${treatedPropKeys.length}개 속성에서 ${ANSWERRAY_UI_COPY['artifact.verified']}. ${ANSWERRAY_UI_COPY['limit.no_promise']}`
      : `[페이지 신호 확인 · ${input.methodVersion}] 재수집에서 배포 반영이 확인된 속성이 아직 없습니다.`;

  const answerChangeParagraphKo = `[AI 답변 재측정 · 증거 대장 C-14 미검증] ${effectResult.interpretationKo} (페이지 신호와 AI 답변 사이의 관련성 가설 C-14 는 현재 미검증 상태이며 두 사실은 별개로 보고합니다.)`;

  const hasValidControl = effectResult.status === 'valid_did';
  const lintSignal = lintMapsCopy(signalChangeParagraphKo, {
    hasValidControlGroup: hasValidControl,
  });
  const lintAnswer = lintMapsCopy(answerChangeParagraphKo, {
    hasValidControlGroup: hasValidControl,
  });

  if (!lintSignal.passed || !lintAnswer.passed) {
    const violations = [...lintSignal.violations, ...lintAnswer.violations]
      .map((v) => v.messageKo)
      .join('; ');
    throw new Error(`Proof 연결 문구 검사 실패: ${violations}`);
  }

  return {
    treatedPropKeys,
    controlPropKeys,
    effectInput,
    effectResult,
    signalChangeParagraphKo,
    answerChangeParagraphKo,
  };
}
