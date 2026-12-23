// lib/kbrandlab/measurement/slot-manager.ts
// K-Brand Lab 슬롯·시도 분리 및 비용 한도 통제 엔진 (§8.4, §8.9, NFR-05, INV-09, AC-16, AC-28, P03, P04)

import { ProviderAdapter } from '../adapters/types';
import { CaptureStatus } from '../types';
import { isSupportedLanguage } from '../../kplacelab2/language-registry';

export interface SlotPlanConfig {
  runId: string;
  probeIds: string[];
  languages: string[];
  providers: { provider: string; model: string; searchGrounding: boolean }[];
  reps: number;
  timepoint: string;
  budgetLimitUsd: number;
  retryDelayMs?: number;
  pricingCeilingPerCallUsd?: number;
}

export interface SlotExecutionState {
  slotId: string;
  runId: string;
  probeId: string;
  language: string;
  provider: string;
  model: string;
  searchGrounding: boolean;
  rep: number;
  captureStatus: CaptureStatus;
  started: boolean;
  attemptsCount: number;
  unattemptedReason?: string;
  finalAttempt?: {
    attemptNumber: number;
    rawResponse: string;
    rawResponseHash: string;
    latencyMs: number;
    costUsd: number;
    citedUrls: string[];
    errorCode?: string;
  };
}

function isTransientRetryableError(errorCode?: string): boolean {
  if (!errorCode) return false;
  const code = errorCode.trim();
  if (code === '429' || code === 'empty_output' || code === 'ETIMEDOUT') return true;
  const num = Number(code);
  return Number.isFinite(num) && num >= 500 && num < 600;
}

export class SlotManager {
  /**
   * 측정 계획으로부터 모든 논리적 관찰 슬롯 생성 (§8.4, P04 다국어 레지스트리 지원)
   * 계획 슬롯 수 = 질문 수 × 언어 수 × 환경 수 × 반복 수
   */
  static generateSlots(config: SlotPlanConfig): SlotExecutionState[] {
    for (const lang of config.languages) {
      if (!isSupportedLanguage(lang)) {
        throw new Error(`지원하지 않는 언어 코드입니다: ${lang} (P04)`);
      }
    }

    const slots: SlotExecutionState[] = [];
    let seq = 1;

    for (const probeId of config.probeIds) {
      for (const lang of config.languages) {
        for (const env of config.providers) {
          for (let rep = 1; rep <= config.reps; rep++) {
            slots.push({
              slotId: `slot-${config.runId}-${seq++}`,
              runId: config.runId,
              probeId,
              language: lang,
              provider: env.provider,
              model: env.model,
              searchGrounding: env.searchGrounding,
              rep,
              captureStatus: 'unattempted',
              started: false,
              attemptsCount: 0,
            });
          }
        }
      }
    }

    return slots;
  }

  /**
   * 단일 슬롯 실행 (429/5xx 최대 2회 자동 재시도, 거절/미언급은 성공으로 처리하여 재시도 금지, AC-17 · P03)
   */
  static async executeSlot(
    slot: SlotExecutionState,
    prompt: string,
    adapter: ProviderAdapter,
    costTracker: { currentSpendUsd: number; budgetLimitUsd: number; addCost: (c: number) => void },
    options?: { retryDelayMs?: number; estimatedCallCostUsd?: number; neutralMode?: boolean }
  ): Promise<SlotExecutionState> {
    const MAX_RETRIES = 2;
    const retryDelayMs = options?.retryDelayMs ?? 1000;
    const estimatedCost = options?.estimatedCallCostUsd ?? 0.0001;
    slot.started = true;

    for (let attemptNum = 1; attemptNum <= 1 + MAX_RETRIES; attemptNum++) {
      // 비용 한도 도달 확인 (AC-28, NFR-05, P03)
      if (costTracker.currentSpendUsd + estimatedCost > costTracker.budgetLimitUsd) {
        slot.captureStatus = 'cancelled';
        slot.unattemptedReason = 'budget_exhausted';
        return slot;
      }

      slot.attemptsCount++;
      // K04 · P03: 재시도 책임은 SlotManager 단일 주체가 가지며 어댑터 내부 중복 재시도를 비활성화한다
      const result = await adapter.execute(prompt, {
        model: slot.model,
        searchGrounding: slot.searchGrounding,
        disableInternalRetry: true,
        maxRetries: 0,
        neutralMode: options?.neutralMode,
      });

      costTracker.addCost(result.costUsd);

      if (result.errorCode || (!result.refused && result.rawResponse.trim() === '')) {
        const effectiveError = result.errorCode ?? 'empty_output';
        slot.finalAttempt = {
          attemptNumber: attemptNum,
          rawResponse: '',
          rawResponseHash: '',
          latencyMs: result.latencyMs,
          costUsd: result.costUsd,
          citedUrls: [],
          errorCode: effectiveError,
        };

        if (isTransientRetryableError(effectiveError) && attemptNum <= MAX_RETRIES) {
          if (retryDelayMs > 0) {
            await new Promise((r) => setTimeout(r, retryDelayMs * attemptNum));
          }
          continue;
        } else {
          slot.captureStatus = 'technical_failed';
          slot.unattemptedReason = effectiveError;
          return slot;
        }
      }

      // 정상 수집 성공 (정상 거절 또는 브랜드 미언급이라도 재시도 금지! AC-17 · QA-07)
      slot.captureStatus = 'captured';
      slot.unattemptedReason = undefined;
      slot.finalAttempt = {
        attemptNumber: attemptNum,
        rawResponse: result.rawResponse,
        rawResponseHash: result.rawResponseHash,
        latencyMs: result.latencyMs,
        costUsd: result.costUsd,
        citedUrls: result.citedUrls,
      };
      return slot;
    }

    return slot;
  }
}
