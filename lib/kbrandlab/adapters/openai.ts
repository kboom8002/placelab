// lib/kbrandlab/adapters/openai.ts
// OpenAI 공급자 어댑터 (FR-11 · P03 · P04)
// - neutralMode(기본 또는 systemInstruction: null)에서는 시스템 프롬프트를 주입하지 않는다 (INV-13).
// - searchGrounding=true 시 Responses API(web_search + include sources)를 사용한다.
// - disableInternalRetry=true 시 SDK maxRetries=0 으로 설정해 SlotManager 단일 재시도를 보장한다.
// - 본문 URL(bodyUrls), 표시 인용(displayedCitationUrls), 검색 목록(searchToolSources)을 분리한다 (P05).

import OpenAI from 'openai';
import * as crypto from 'crypto';
import { ProviderAdapter, AdapterConfig, RawAttemptResult } from './types';

function uniq(xs: string[]): string[] {
  return Array.from(new Set(xs));
}

export class OpenAIAdapter implements ProviderAdapter {
  readonly providerId = 'openai';
  readonly modelId: string;
  readonly isVerified = true;
  private readonly apiKey: string;

  constructor(apiKey?: string, modelId: string = 'gpt-4o') {
    const key = apiKey || process.env.OPENAI_API_KEY;
    if (!key) {
      throw new Error('OPENAI_API_KEY가 설정되지 않았습니다.');
    }
    this.apiKey = key;
    this.modelId = modelId;
  }

  async execute(prompt: string, config?: Partial<AdapterConfig>): Promise<RawAttemptResult> {
    const start = Date.now();
    const model = config?.model || this.modelId;
    const maxTokens = config?.maxOutputTokens || 800;
    const neutralMode = config?.neutralMode ?? true;
    const systemInstruction = neutralMode ? null : (config?.systemInstruction ?? null);
    const searchGrounding = config?.searchGrounding ?? true;
    const maxRetries = config?.disableInternalRetry ? 0 : (config?.maxRetries ?? 0);
    const sentPromptHash = crypto.createHash('sha256').update(prompt, 'utf8').digest('hex');

    const client = new OpenAI({ apiKey: this.apiKey, maxRetries });

    try {
      if (searchGrounding) {
        const params: Record<string, unknown> = {
          model,
          input: prompt,
          max_output_tokens: maxTokens,
          tool_choice: 'auto',
          tools: [{ type: 'web_search' }],
          include: ['web_search_call.action.sources'],
        };
        if (systemInstruction) {
          params.instructions = systemInstruction;
        }
        const resp = await (client as any).responses.create(params);
        const elapsed = Date.now() - start;
        const output: any[] = Array.isArray(resp?.output) ? resp.output : [];
        const searchToolSources: string[] = [];
        const displayedCitationUrls: string[] = [];
        const textParts: string[] = [];
        let searchCallCount = 0;
        let refused = false;

        for (const item of output) {
          if (item?.type === 'web_search_call') {
            searchCallCount += 1;
            const sources = item?.action?.sources;
            if (Array.isArray(sources)) {
              for (const s of sources) {
                const u = typeof s === 'string' ? s : s?.url;
                if (u) searchToolSources.push(String(u));
              }
            }
          } else if (item?.type === 'message') {
            for (const c of item?.content ?? []) {
              if (c?.type === 'output_text') {
                textParts.push(c.text ?? '');
                for (const an of c?.annotations ?? []) {
                  if (an?.type === 'url_citation' && an?.url) {
                    displayedCitationUrls.push(String(an.url));
                  }
                }
              } else if (c?.type === 'refusal') {
                refused = true;
                textParts.push(c.refusal ?? '');
              }
            }
          }
        }

        const text =
          textParts.join('') || (typeof resp?.output_text === 'string' ? resp.output_text : '');
        const bodyUrls = uniq(text.match(/https?:\/\/[^\s)\],>"'<>]+/g) || []);
        const rawResponseHash = crypto.createHash('sha256').update(text, 'utf8').digest('hex');
        const inputTok = resp?.usage?.input_tokens || 0;
        const outputTok = resp?.usage?.output_tokens || 0;
        const costUsd = inputTok * 0.0000025 + outputTok * 0.00001 + searchCallCount * 0.025;

        return {
          modelReturned: String(resp?.model || model),
          latencyMs: elapsed,
          costUsd,
          rawResponse: text,
          rawResponseHash,
          sentPromptHash,
          searchUsed: searchCallCount > 0 ? 'used' : 'not_used',
          refused,
          searchToolSources: uniq(searchToolSources),
          bodyUrls,
          displayedCitationUrls: uniq(displayedCitationUrls),
          citedUrls: uniq(displayedCitationUrls),
          sentAt: new Date().toISOString(),
        };
      }

      const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
      if (systemInstruction) {
        messages.push({ role: 'system', content: systemInstruction });
      }
      messages.push({ role: 'user', content: prompt });

      const response = await client.chat.completions.create({
        model,
        messages,
        max_completion_tokens: maxTokens,
      });

      const elapsed = Date.now() - start;
      const text = response.choices[0]?.message?.content || '';
      const refusalText = response.choices[0]?.message?.refusal || '';
      const finalRaw = text || refusalText;
      const bodyUrls = uniq(finalRaw.match(/https?:\/\/[^\s)\],>"'<>]+/g) || []);
      const rawResponseHash = crypto.createHash('sha256').update(finalRaw, 'utf8').digest('hex');

      const usage = response.usage;
      const promptTokens = usage?.prompt_tokens || 0;
      const completionTokens = usage?.completion_tokens || 0;
      const costUsd = promptTokens * 0.0000025 + completionTokens * 0.00001;

      return {
        modelReturned: response.model || model,
        latencyMs: elapsed,
        costUsd,
        rawResponse: finalRaw,
        rawResponseHash,
        sentPromptHash,
        searchUsed: 'not_used',
        refused: Boolean(refusalText),
        searchToolSources: [],
        bodyUrls,
        displayedCitationUrls: [],
        citedUrls: [],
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
