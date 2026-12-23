// lib/kbrandlab/adapters/gemini-sg.ts
// Google Gemini + Search Grounding 공급자 어댑터 (FR-11 · P03 · P04 · P05)
// - neutralMode 에서는 시스템 프롬프트를 주입하지 않는다.
// - searchToolSources(groundingChunks) / bodyUrls / displayedCitationUrls 를 혼용·합산하지 않고 분리 반환한다.

import { GoogleGenAI } from '@google/genai';
import * as crypto from 'crypto';
import { ProviderAdapter, AdapterConfig, RawAttemptResult } from './types';

function uniq(xs: string[]): string[] {
  return Array.from(new Set(xs));
}

export class GeminiSearchGroundingAdapter implements ProviderAdapter {
  readonly providerId = 'gemini';
  readonly modelId: string;
  readonly isVerified = true;
  private client: GoogleGenAI;

  constructor(apiKey?: string, modelId: string = 'gemini-2.5-flash') {
    const key = apiKey || process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    if (!key) {
      throw new Error('GEMINI_API_KEY가 설정되지 않았습니다.');
    }
    this.client = new GoogleGenAI({ apiKey: key });
    this.modelId = modelId;
  }

  async execute(prompt: string, config?: Partial<AdapterConfig>): Promise<RawAttemptResult> {
    const start = Date.now();
    const model = config?.model || this.modelId;
    const searchGrounding = config?.searchGrounding ?? true;
    const neutralMode = config?.neutralMode ?? true;
    const systemInstruction = neutralMode ? undefined : (config?.systemInstruction ?? undefined);
    const maxOutputTokens = config?.maxOutputTokens || 1000;
    const sentPromptHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');

    try {
      const response = await this.client.models.generateContent({
        model,
        contents: prompt,
        config: {
          ...(systemInstruction ? { systemInstruction } : {}),
          maxOutputTokens,
          ...(searchGrounding ? { tools: [{ googleSearch: {} }] } : {}),
        },
      });

      const elapsed = Date.now() - start;
      const text = response.text || '';
      const bodyUrls = uniq(text.match(/https?:\/\/[^\s)\],>"'<>]+/g) || []);

      const candidate = (response as any).candidates?.[0];
      const gm = candidate?.groundingMetadata || null;
      const chunks = (gm?.groundingChunks || []).map((c: any) => ({
        uri: c.web?.uri,
        title: c.web?.title,
      }));
      const searchToolSources = uniq(
        chunks.filter((c: any) => c.uri).map((c: any) => String(c.uri))
      );

      // Gemini groundingSupports 에서 실제로 본문 스팬을 지지·인용 연결한 chunk 인덱스만 표시 인용으로 분리
      const supports: any[] = Array.isArray(gm?.groundingSupports) ? gm.groundingSupports : [];
      const displayedCitationUrls: string[] = [];
      for (const sup of supports) {
        const indices: number[] = Array.isArray(sup?.groundingChunkIndices)
          ? sup.groundingChunkIndices
          : [];
        for (const idx of indices) {
          const uri = chunks[idx]?.uri;
          if (uri) displayedCitationUrls.push(String(uri));
        }
      }

      const searchQueries = gm?.webSearchQueries || [];
      const searchUsed =
        searchQueries.length > 0 || searchToolSources.length > 0
          ? 'used'
          : searchGrounding
            ? 'unknown'
            : 'not_used';

      const rawResponseHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
      const returnedModel = String((response as any).modelVersion || model);
      const costUsd = 0.00015 + (searchUsed === 'used' ? 0.035 : 0);

      return {
        modelReturned: returnedModel,
        latencyMs: elapsed,
        costUsd,
        rawResponse: text,
        rawResponseHash,
        sentPromptHash,
        searchUsed,
        groundingMetadata: {
          webSearchQueries: searchQueries,
          groundingChunks: chunks,
        },
        searchToolSources,
        bodyUrls,
        displayedCitationUrls: uniq(displayedCitationUrls),
        citedUrls: uniq(displayedCitationUrls),
        sentAt: new Date().toISOString(),
      };
    } catch (err: any) {
      const elapsed = Date.now() - start;
      return {
        modelReturned: model,
        latencyMs: elapsed,
        costUsd: 0,
        rawResponse: '',
        rawResponseHash: '',
        sentPromptHash,
        searchUsed: 'unknown',
        errorCode: err.status ? String(err.status) : 'UNKNOWN_ERROR',
        errorMessage: err.message,
        searchToolSources: [],
        bodyUrls: [],
        displayedCitationUrls: [],
        citedUrls: [],
        sentAt: new Date().toISOString(),
      };
    }
  }
}
