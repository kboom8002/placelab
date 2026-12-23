// lib/kplacelab2/provider-registry.ts
// P04 · FR-133 · ADR-0042: 실존 제공자 레지스트리, 복제 방지, 검색 여부 3분류 및 모델 판본 이탈 격리

import crypto from 'node:crypto';
import { lintPromptBeforeDispatch, PromptPreflightError } from './language-registry';

export type ProviderId = 'openai' | 'gemini';
export type SearchUsedState = 'used' | 'not_used' | 'unknown';

export interface ProviderEndpointSpec {
  providerId: ProviderId;
  endpointKey: string;
  modelId: string;
  supportsWebSearch: boolean;
  supportsNeutralNoInstructions: boolean;
  approvedForLive: boolean;
}

export class ProviderRegistryError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.code = code;
    this.name = 'ProviderRegistryError';
  }
}

export class DuplicateProviderError extends ProviderRegistryError {
  constructor(detail: string) {
    super('DUPLICATE_PROVIDER_CLONE', detail);
    this.name = 'DuplicateProviderError';
  }
}

export const VERIFIED_PROVIDER_REGISTRY: readonly ProviderEndpointSpec[] = [
  {
    providerId: 'openai',
    endpointKey: 'openai:responses:web_search',
    modelId: 'gpt-4o',
    supportsWebSearch: true,
    supportsNeutralNoInstructions: true,
    approvedForLive: true,
  },
  {
    providerId: 'gemini',
    endpointKey: 'gemini:generateContent:googleSearch',
    modelId: 'gemini-2.5-flash',
    supportsWebSearch: true,
    supportsNeutralNoInstructions: true,
    approvedForLive: true,
  },
];

/**
 * P04: 두 개 제공자를 세 개 이상으로 복제 등록하는 시도를 차단한다.
 * 동일한 (providerId, endpointKey, modelId) 를 별칭으로 복제해 표본을 부풀릴 수 없다.
 */
export function validateDistinctProviderPanel(
  requestedServices: ReadonlyArray<{
    surface: string;
    providerId: string;
    modelId: string;
    endpointKey?: string;
  }>
): void {
  const seen = new Set<string>();
  const verifiedProviders = new Set(VERIFIED_PROVIDER_REGISTRY.map((p) => p.providerId));

  for (const svc of requestedServices) {
    if (!verifiedProviders.has(svc.providerId as ProviderId)) {
      throw new ProviderRegistryError(
        'UNAPPROVED_PROVIDER',
        `승인되지 않은 제3 제공자(${svc.providerId})는 연결할 수 없습니다 (P04)`
      );
    }
    const canonicalKey = `${svc.providerId}::${svc.endpointKey ?? svc.surface}::${svc.modelId}`;
    if (seen.has(canonicalKey)) {
      throw new DuplicateProviderError(
        `동일 제공자/모델(${canonicalKey})을 복제해 서비스 수를 늘릴 수 없습니다 (P04)`
      );
    }
    seen.add(canonicalKey);
  }
}

/**
 * P04 무유도 페이로드 생성기:
 * - 한국어/영어/일본어 잔존·타깃 별칭 노출 검사 통과 전 자동 전송 차단(QA-09)
 * - system/instructions, user_location, 지자체 지시, 텀블러 경쟁사 주입 없음
 * - sentHash === sha256(utf8(promptText)) 보장
 */
export function buildNeutralDispatchEnvelope(params: {
  slotId: string;
  language: string;
  promptText: string;
  expectedQuestionHash: string;
  track: 'natural' | 'named' | 'branded' | 'h2h' | 'fact_check' | 'diagnostic';
  forbiddenAliases?: readonly string[];
  providerId: ProviderId;
  model: string;
  searchPolicy: 'default' | 'web_search_on' | 'web_search_off';
}): {
  slotId: string;
  providerId: ProviderId;
  model: string;
  language: string;
  input: string;
  instructions: null;
  userLocation: null;
  sentHash: string;
  searchPolicy: string;
} {
  const lint = lintPromptBeforeDispatch({
    language: params.language,
    promptText: params.promptText,
    track: params.track,
    forbiddenAliases: params.forbiddenAliases,
  });
  if (!lint.approved) {
    throw new PromptPreflightError(
      'PROMPT_PENDING_REVIEW',
      `사전 검수 미통과(${lint.violations.join(', ')}): 검토 대기로 격리되어 자동 전송이 차단됩니다 (QA-09)`,
      lint.violations
    );
  }

  const sentHash = crypto.createHash('sha256').update(params.promptText, 'utf8').digest('hex');
  if (sentHash !== params.expectedQuestionHash) {
    throw new ProviderRegistryError(
      'SENT_HASH_MISMATCH',
      `전송 본문 해시(${sentHash})가 동결 질문 해시(${params.expectedQuestionHash})와 불일치합니다 (P04)`
    );
  }

  return {
    slotId: params.slotId,
    providerId: params.providerId,
    model: params.model,
    language: params.language,
    input: params.promptText,
    instructions: null,
    userLocation: null,
    sentHash,
    searchPolicy: params.searchPolicy,
  };
}

/**
 * QA-10:
 * - 검색 여부가 불명일 때 'used'나 'not_used'로 추정하지 않고 'unknown'을 그대로 유지한다.
 * - 요청 모델(requestedModel)과 반환 모델(returnedModel)이 다르면 modelDrifted=true 및 격리 층(stratum)으로 분리한다.
 */
export function evaluateProviderResponseMeta(params: {
  requestedModel: string;
  returnedModel: string | null | undefined;
  rawSearchTriggered: boolean | null | undefined;
  toolCallsCount?: number;
}): {
  searchUsed: SearchUsedState;
  modelDrifted: boolean;
  driftStratum: string | null;
} {
  let searchUsed: SearchUsedState = 'unknown';
  if (params.rawSearchTriggered === true || (params.toolCallsCount ?? 0) > 0) {
    searchUsed = 'used';
  } else if (params.rawSearchTriggered === false) {
    searchUsed = 'not_used';
  }

  const cleanReq = params.requestedModel.trim();
  const cleanRet = (params.returnedModel ?? '').trim();
  const modelDrifted = Boolean(cleanRet && cleanRet !== cleanReq);

  return {
    searchUsed,
    modelDrifted,
    driftStratum: modelDrifted ? `model_drift:${cleanReq}->${cleanRet}` : null,
  };
}
