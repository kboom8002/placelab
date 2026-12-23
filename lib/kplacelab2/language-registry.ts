// lib/kplacelab2/language-registry.ts
// P04 · FR-133 · ADR-0042: 다국어 레지스트리(ko/en/ja/zh-Hans) 및 번역/유도어 사전 검사

export type SupportedLanguageCode = 'ko' | 'en' | 'ja' | 'zh-Hans';

export interface LanguageSpec {
  code: SupportedLanguageCode;
  label: string;
  nativeLabel: string;
  requiresNoHangul: boolean;
}

export const LANGUAGE_REGISTRY: Readonly<Record<SupportedLanguageCode, LanguageSpec>> = {
  ko: {
    code: 'ko',
    label: 'Korean',
    nativeLabel: '한국어',
    requiresNoHangul: false,
  },
  en: {
    code: 'en',
    label: 'English',
    nativeLabel: 'English',
    requiresNoHangul: true,
  },
  ja: {
    code: 'ja',
    label: 'Japanese',
    nativeLabel: '日本語',
    requiresNoHangul: true,
  },
  'zh-Hans': {
    code: 'zh-Hans',
    label: 'Chinese (Simplified)',
    nativeLabel: '简体中文',
    requiresNoHangul: true,
  },
};

export class PromptPreflightError extends Error {
  readonly code: string;
  readonly violations: string[];

  constructor(code: string, message: string, violations: string[]) {
    super(message);
    this.code = code;
    this.violations = violations;
    this.name = 'PromptPreflightError';
  }
}

export function isSupportedLanguage(lang: string): lang is SupportedLanguageCode {
  return lang in LANGUAGE_REGISTRY;
}

export function getSupportedLanguageList(): SupportedLanguageCode[] {
  return Object.keys(LANGUAGE_REGISTRY) as SupportedLanguageCode[];
}

const HANGUL_REGEX = /[\u1100-\u11FF\u3130-\u318F\uAC00-\uD7AF]/;

export interface PromptLintResult {
  approved: boolean;
  approvalStatus: 'approved' | 'pending_review';
  violations: string[];
}

/**
 * QA-09:
 * - 일본어(ja)·영어(en)·중국어(zh-Hans) 문항에 한국어(한글)가 남아 있으면 검토 대기로 격리하고 자동 전송을 차단한다.
 * - 자연(natural) 발견 문항에 타깃 브랜드·별칭·지정 경쟁사가 노출되면 검토 대기로 격리한다.
 */
export function lintPromptBeforeDispatch(params: {
  language: string;
  promptText: string;
  track: 'natural' | 'named' | 'branded' | 'h2h' | 'fact_check' | 'diagnostic';
  forbiddenAliases?: readonly string[];
}): PromptLintResult {
  const violations: string[] = [];
  if (!isSupportedLanguage(params.language)) {
    violations.push(`UNSUPPORTED_LANGUAGE:${params.language}`);
  } else {
    const spec = LANGUAGE_REGISTRY[params.language];
    if (spec.requiresNoHangul && HANGUL_REGEX.test(params.promptText)) {
      violations.push(`KOREAN_RESIDUE_IN_${params.language.toUpperCase()}`);
    }
  }

  if (!params.promptText || params.promptText.trim().length < 3) {
    violations.push('EMPTY_PROMPT');
  }

  if (params.track === 'natural' && params.forbiddenAliases) {
    const lower = params.promptText.toLowerCase();
    for (const alias of params.forbiddenAliases) {
      const clean = alias.trim();
      if (clean.length >= 2 && lower.includes(clean.toLowerCase())) {
        violations.push(`TARGET_ALIAS_LEAKAGE:${clean}`);
      }
    }
  }

  return {
    approved: violations.length === 0,
    approvalStatus: violations.length === 0 ? 'approved' : 'pending_review',
    violations,
  };
}
