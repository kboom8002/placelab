// lib/kbrandlab/adapters/adapter-registry.ts
// 공급자 어댑터 등록소 — 실존 상용 API 모델 식별자 정본 사용 (§8.2, FR-123)

import { ProviderAdapter } from './types';
import { GeminiSearchGroundingAdapter } from './gemini-sg';
import { OpenAIAdapter } from './openai';

export const DEFAULT_KBRANDLAB_OPENAI_MODEL = 'gpt-4o' as const;
export const DEFAULT_KBRANDLAB_GEMINI_MODEL = 'gemini-2.5-flash' as const;

export class AdapterRegistry {
  private static adapters: Map<string, ProviderAdapter> = new Map();

  static getAdapter(provider: 'gemini' | 'openai', model?: string): ProviderAdapter {
    const resolvedModel =
      model ||
      (provider === 'gemini'
        ? DEFAULT_KBRANDLAB_GEMINI_MODEL
        : DEFAULT_KBRANDLAB_OPENAI_MODEL);
    const key = `${provider}:${resolvedModel}`;
    if (!this.adapters.has(key)) {
      if (provider === 'gemini') {
        this.adapters.set(
          key,
          new GeminiSearchGroundingAdapter(undefined, resolvedModel)
        );
      } else if (provider === 'openai') {
        this.adapters.set(key, new OpenAIAdapter(undefined, resolvedModel));
      } else {
        throw new Error(`미지원 공급자입니다: ${provider}`);
      }
    }
    return this.adapters.get(key)!;
  }

  static getVerifiedProviders(): string[] {
    return [
      `gemini:${DEFAULT_KBRANDLAB_GEMINI_MODEL}`,
      `openai:${DEFAULT_KBRANDLAB_OPENAI_MODEL}`,
    ];
  }
}
