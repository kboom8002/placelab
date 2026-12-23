// lib/kbrandlab/adapters/types.ts
// K-Brand Lab 공급자 어댑터 추상화 인터페이스 (§8.2, §8.3, FR-11, P03, P04)

export interface AdapterConfig {
  apiKey?: string;
  model: string;
  systemInstruction?: string | null;
  neutralMode?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
  searchGrounding?: boolean;
  disableInternalRetry?: boolean;
  maxRetries?: number;
}

export interface GroundingChunk {
  uri?: string;
  title?: string;
}

export interface RawAttemptResult {
  modelReturned: string;
  latencyMs: number;
  costUsd: number;
  rawResponse: string;
  rawResponseHash: string;
  sentPromptHash?: string;
  searchUsed?: 'used' | 'not_used' | 'unknown';
  refused?: boolean;
  errorCode?: string;
  errorMessage?: string;
  groundingMetadata?: {
    webSearchQueries?: string[];
    groundingChunks?: GroundingChunk[];
  };
  /** 1단: 검색 도구 반환 목록 (본문·표시 인용과 분리) */
  searchToolSources?: string[];
  /** 본문 텍스트 내 추출 URL */
  bodyUrls?: string[];
  /** 모델이 명시적으로 표시한 인용 URL */
  displayedCitationUrls?: string[];
  citedUrls: string[];
  sentAt: string;
}

export interface ProviderAdapter {
  readonly providerId: string;
  readonly modelId: string;
  readonly isVerified: boolean;
  execute(prompt: string, config?: Partial<AdapterConfig>): Promise<RawAttemptResult>;
}
