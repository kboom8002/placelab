// lib/affect-tier/index.ts
// FR-123 · ADR-0028 · ADR-0029 · ADR-0030:
// 정동 프로브 Tier, 공개 어휘표(v0.1) 로더, 규칙 판정기(judged_by='rule'), L2/L3 vibespec 정본 및 공유 사전 등록 검증기
// 공익 방화벽: 공공기관 단위(public_unit, lg-*, sz-*, units, probe_*) 유입을 원천 거부한다.

import fs from 'fs';
import path from 'path';
import { z } from 'zod';

export const AFFECT_AXIS_KEYS = [
  'v1', 'v2', 'v3',
  's1', 's2', 's3',
  'd1', 'd2', 'd3',
  'c1', 'c2', 'c3',
] as const;

export type AffectAxisKey = (typeof AFFECT_AXIS_KEYS)[number];

export const FORBIDDEN_METRIC_KEYS = new Set([
  'total',
  'total_score',
  'score',
  'weight',
  'weights',
  'rank',
  'ranking',
  'top_n',
  'grade',
  'composite',
  'target_value',
  'summary',
]);

const AXIS_VERSION_RE = /^[0-9]+\.[0-9]+-(candidate|confirmed)-[0-9]+$/;
const URI_RE = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\/[^\s]+$/;
const PUBLIC_UNIT_REF_RE = /^(lg|sz|nat)-/i;

export function assertNoForbiddenMetricKeys(
  value: unknown,
  currentPath = ''
): void {
  if (Array.isArray(value)) {
    value.forEach((item, i) =>
      assertNoForbiddenMetricKeys(item, `${currentPath}[${i}]`)
    );
    return;
  }
  if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (FORBIDDEN_METRIC_KEYS.has(k)) {
        throw new Error(
          `금지 키("${k}")가 감지되었습니다 (${currentPath}/${k}) — ADR-0017 · ADR-0028`
        );
      }
      assertNoForbiddenMetricKeys(v, `${currentPath}/${k}`);
    }
  }
}

export const AffectProbeSchema = z
  .object({
    probe_id: z.string().min(1),
    language: z.enum([
      'ko', 'en', 'ja', 'zh-TW', 'zh-CN', 'es', 'pt', 'id', 'ar', 'mn',
    ]),
    domain: z.enum([
      'space', 'product', 'content', 'alley', 'clinic_experience',
    ]),
    // ADR-0028: public_unit 은 스키마에서 원천 제외
    target_type: z.enum(['brand', 'product', 'poi', 'alley', 'content']),
    text: z.string().min(5).max(300),
    variants: z.array(z.string()).max(3).optional(),
    expected_axes: z
      .array(
        z
          .object({
            axis_key: z.enum(AFFECT_AXIS_KEYS),
            sign: z.enum(['+', '-']),
          })
          .strict()
      )
      .min(1)
      .max(3),
    axis_schema_version: z.string().regex(AXIS_VERSION_RE),
    linked_vibespec_refs: z
      .array(z.string().regex(URI_RE, '유효한 URI 형식이어야 합니다'))
      .min(1),
    robustness_passed: z.boolean().optional(),
  })
  .strict();

export type AffectProbe = z.infer<typeof AffectProbeSchema>;

export const AffectVerdictSchema = z
  .object({
    verdict_id: z.string().min(1),
    attempt_id: z.string().min(1),
    probe_id: z.string().min(1),
    entity_ref: z
      .string()
      .min(1)
      .refine(
        (ref) => !PUBLIC_UNIT_REF_RE.test(ref),
        '공공기관 단위(lg-*, sz-*)는 정동 판정 대상이 될 수 없습니다 (ADR-0028)'
      ),
    vibespec_ref: z.string().min(1).nullable().optional(),
    result: z.enum(['match', 'mismatch', 'unspecified', 'unmeasurable']),
    extracted_terms: z
      .array(
        z
          .object({
            term: z.string(),
            negated: z.boolean(),
            span: z.string().optional(),
          })
          .strict()
      )
      .optional(),
    axis_results: z.array(
      z
        .object({
          axis_key: z.enum(AFFECT_AXIS_KEYS),
          lexicon_sign: z.enum(['+', '-']),
          axis_result: z.enum([
            'agree',
            'disagree',
            'neutral_zone',
            'excluded_high_sd',
          ]),
        })
        .strict()
    ),
    excluded_axes: z.array(z.enum(AFFECT_AXIS_KEYS)).optional(),
    judged_by: z.literal('rule'),
    judged_at: z.string().datetime({ offset: true }),
    lexicon_version: z.string().min(1),
    axis_schema_version: z.string().regex(AXIS_VERSION_RE),
    method_version: z.string().min(1),
    sealed_rule_version: z.string().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    const refIsNull = val.vibespec_ref === null || val.vibespec_ref === undefined;
    const isUnmeasurable = val.result === 'unmeasurable';
    if (refIsNull !== isUnmeasurable) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message:
          'vibespec_ref 유무와 result=unmeasurable 여부는 양방향 동치여야 합니다 (ADR-0028)',
      });
    }
  });

export type AffectVerdict = z.infer<typeof AffectVerdictSchema>;

const VibeAxisStatsSchema = z
  .object({
    mean: z.number().min(-1).max(1),
    sd: z.number().min(0),
    n: z.number().int().min(1),
  })
  .passthrough();

export const CanonicalFactVibespecSchema = z
  .object({
    fact_id: z.string().min(1),
    entity_ref: z
      .string()
      .min(1)
      .refine(
        (ref) => !PUBLIC_UNIT_REF_RE.test(ref),
        '공공기관 단위는 vibespec 정본 대상이 될 수 없습니다 (ADR-0028)'
      ),
    fact_type: z.literal('vibespec'),
    vector: z
      .object({
        axisSchemaVersion: z.string().regex(AXIS_VERSION_RE),
        conformanceLevel: z.enum(['L2', 'L3']),
        axes: z.record(VibeAxisStatsSchema),
      })
      .passthrough(),
    measurement_ref: z.string().regex(URI_RE),
    rights: z
      .object({
        public: z.boolean(),
        owner_consent_ref: z.string().optional(),
      })
      .strict(),
    revision: z.number().int().min(1),
    valid_from: z.string().optional(),
  })
  .strict();

export type CanonicalFactVibespec = z.infer<typeof CanonicalFactVibespecSchema>;

export const PreregRecordExtSchema = z
  .object({
    prereg_id: z.string().min(1),
    hypothesis_id: z.string().regex(/^H[-A-Za-z0-9]+$/),
    owner_system: z.enum([
      'jeongdap',
      'kbrandlab',
      'localradar',
      'aem-b2l',
      'aem-vbti',
      'aem-vf',
      'aem-core',
    ]),
    axis_schema_version: z.string().regex(AXIS_VERSION_RE).nullable().optional(),
    pap_uri: z.string().regex(URI_RE).optional(),
    pap_hash: z.string().regex(/^[a-f0-9]{16,64}$/).nullable().optional(),
    frozen_at: z.string().datetime({ offset: true }).nullable().optional(),
    primary_outcome: z.string().min(5),
    status: z.enum(['draft', 'frozen', 'collecting', 'reported']),
    report_uri: z.string().regex(URI_RE).nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (['frozen', 'collecting', 'reported'].includes(val.status)) {
      if (!val.pap_hash || !val.frozen_at) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'frozen/collecting/reported 상태는 pap_hash 와 frozen_at 이 모두 필수입니다 (ADR-0030)',
        });
      }
    }
  });

export interface AffectLexiconEntry {
  term: string;
  mappings: Array<{
    axis_key: AffectAxisKey;
    sign: '+' | '-';
    strength: 'strong' | 'weak';
  }>;
}

export interface AffectLexiconFile {
  lexicon_version: string;
  language: 'ko' | 'en';
  axis_schema_version: string;
  status: string;
  entries: AffectLexiconEntry[];
}

const lexiconCache = new Map<string, AffectLexiconFile>();

export function loadAffectLexicon(lang: 'ko' | 'en' = 'ko'): AffectLexiconFile {
  if (lexiconCache.has(lang)) {
    return lexiconCache.get(lang)!;
  }
  const filePath = path.resolve(
    process.cwd(),
    'docs',
    'affect-tier',
    'spec',
    'data',
    'codes',
    `affect_lexicon.${lang}.v0.1.json`
  );
  const parsed = JSON.parse(fs.readFileSync(filePath, 'utf-8')) as AffectLexiconFile;
  lexiconCache.set(lang, parsed);
  return parsed;
}

const KO_NEGATION_RE = /(않|아니|없|못|전혀\s*아닌)/;
const EN_NEGATION_RE = /\b(not|never|hardly|neither|nor)\b/i;

/**
 * ADR-0028: 언어 모형 개입 없는 결정론적 규칙 기반 정동 4값 판정기 (judged_by = 'rule').
 */
export function judgeAffectByRule(params: {
  verdictId: string;
  attemptId: string;
  probeId: string;
  entityRef: string;
  responseText: string;
  language: 'ko' | 'en';
  vibespec: CanonicalFactVibespec | null;
  methodVersion?: string;
  judgedAtIso?: string;
}): AffectVerdict {
  const lexicon = loadAffectLexicon(params.language);
  const judgedAt = params.judgedAtIso ?? new Date().toISOString();
  const methodVersion = params.methodVersion ?? 'affect-v0.1';

  if (!params.vibespec) {
    return AffectVerdictSchema.parse({
      verdict_id: params.verdictId,
      attempt_id: params.attemptId,
      probe_id: params.probeId,
      entity_ref: params.entityRef,
      vibespec_ref: null,
      result: 'unmeasurable',
      extracted_terms: [],
      axis_results: [],
      judged_by: 'rule',
      judged_at: judgedAt,
      lexicon_version: lexicon.lexicon_version,
      axis_schema_version: lexicon.axis_schema_version,
      method_version: methodVersion,
      sealed_rule_version: 'sealed-default-v0.1',
    });
  }

  const validSpec = CanonicalFactVibespecSchema.parse(params.vibespec);
  const text = params.responseText;
  const extractedTerms: Array<{ term: string; negated: boolean; span?: string }> = [];
  const axisResults: Array<{
    axis_key: AffectAxisKey;
    lexicon_sign: '+' | '-';
    axis_result: 'agree' | 'disagree' | 'neutral_zone' | 'excluded_high_sd';
  }> = [];
  const excludedAxes = new Set<AffectAxisKey>();

  for (const entry of lexicon.entries) {
    const idx = text.toLowerCase().indexOf(entry.term.toLowerCase());
    if (idx === -1) continue;

    const windowSlice = text.slice(
      Math.max(0, idx - 12),
      Math.min(text.length, idx + entry.term.length + 12)
    );
    const negated =
      params.language === 'ko'
        ? KO_NEGATION_RE.test(windowSlice)
        : EN_NEGATION_RE.test(windowSlice);

    extractedTerms.push({
      term: entry.term,
      negated,
      span: windowSlice.trim(),
    });

    for (const mp of entry.mappings) {
      const effectiveSign: '+' | '-' = negated
        ? mp.sign === '+'
          ? '-'
          : '+'
        : mp.sign;
      const axisStat = validSpec.vector.axes[mp.axis_key];
      if (!axisStat) continue;

      if (axisStat.sd > 0.65) {
        excludedAxes.add(mp.axis_key);
        axisResults.push({
          axis_key: mp.axis_key,
          lexicon_sign: effectiveSign,
          axis_result: 'excluded_high_sd',
        });
      } else if (Math.abs(axisStat.mean) < 0.15) {
        axisResults.push({
          axis_key: mp.axis_key,
          lexicon_sign: effectiveSign,
          axis_result: 'neutral_zone',
        });
      } else {
        const canonSign: '+' | '-' = axisStat.mean >= 0 ? '+' : '-';
        axisResults.push({
          axis_key: mp.axis_key,
          lexicon_sign: effectiveSign,
          axis_result: canonSign === effectiveSign ? 'agree' : 'disagree',
        });
      }
    }
  }

  let overall: 'match' | 'mismatch' | 'unspecified' = 'unspecified';
  if (axisResults.some((a) => a.axis_result === 'disagree')) {
    overall = 'mismatch';
  } else if (axisResults.some((a) => a.axis_result === 'agree')) {
    overall = 'match';
  }

  return AffectVerdictSchema.parse({
    verdict_id: params.verdictId,
    attempt_id: params.attemptId,
    probe_id: params.probeId,
    entity_ref: params.entityRef,
    vibespec_ref: validSpec.measurement_ref,
    result: overall,
    extracted_terms: extractedTerms,
    axis_results: axisResults,
    excluded_axes: Array.from(excludedAxes),
    judged_by: 'rule',
    judged_at: judgedAt,
    lexicon_version: lexicon.lexicon_version,
    axis_schema_version: lexicon.axis_schema_version,
    method_version: methodVersion,
    sealed_rule_version: 'sealed-default-v0.1',
  });
}
