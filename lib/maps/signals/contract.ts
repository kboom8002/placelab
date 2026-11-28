// lib/maps/signals/contract.ts
// 출처: docs/answerray/spec/02_PAGE_SIGNAL_CONTRACT.md §7, spec/schema/*.schema.json
// 불변식: INV-2, INV-3, INV-5, INV-7, INV-14, INV-17, ARAY-INV-01 ~ 05, ARAY-INV-09

import { z } from 'zod';
import { SCANNER_UA } from '@/lib/constants/scanner';

export const ARAY_LENS1_METHOD_VERSION = 'aray-lens1-v0.1.0' as const;

export const Tri = z.enum(['yes', 'no', 'unknown']);
export type Tri = z.infer<typeof Tri>;

export const RobotsClassVerdict = z.enum([
  'open',
  'blocked_all',
  'blocked_selective',
  'no_file',
  'undetermined',
]);
export type RobotsClassVerdict = z.infer<typeof RobotsClassVerdict>;

export const RobotsUndeterminedReason = z.enum([
  'robots_timeout',
  'robots_5xx',
  'robots_unexpected_status',
]);
export type RobotsUndeterminedReason = z.infer<typeof RobotsUndeterminedReason>;

export const FetchErrorCode = z.enum([
  'robots_disallowed_self',
  'robots_undetermined',
  'timeout',
  'dns',
  'tls',
  'too_many_redirects',
  'blocked_address',
  'too_large',
  'unsupported_content_type',
]);
export type FetchErrorCode = z.infer<typeof FetchErrorCode>;

export const PageSignalMetrics = z
  .object({
    body_text_chars: z.number().int().nonnegative(),
    title_chars: z.number().int().nonnegative(),
    img_count: z.number().int().nonnegative(),
    img_without_alt_count: z.number().int().nonnegative(),
    script_count: z.number().int().nonnegative(),
    table_count: z.number().int().nonnegative(),
    dl_count: z.number().int().nonnegative(),
    pdf_link_count: z.number().int().nonnegative(),
    noscript_present: z.boolean(),
    root_container_empty: z.boolean(),
    canonical_present: z.boolean(),
  })
  .strict();
export type PageSignalMetrics = z.infer<typeof PageSignalMetrics>;

export const PageSignal = z
  .object({
    method_version: z.string().regex(/^aray-lens1-v\d+\.\d+\.\d+$/),
    collector_ua: z.literal(SCANNER_UA),
    target_url: z.string().regex(/^https?:\/\//),
    host: z.string().refine((h) => !/(\.go\.kr|\.gov|\.korea\.kr)$/i.test(h), {
      message: '정부·지자체 도메인은 상용 트랙에서 수집하지 않는다 (INV-17)',
    }),
    collected_at: z.string().datetime({ offset: true }),
    robots_self_allowed: z.boolean().nullable(),
    robots_search_index: RobotsClassVerdict,
    robots_user_fetch: RobotsClassVerdict,
    robots_training: RobotsClassVerdict,
    robots_undetermined_reason: RobotsUndeterminedReason.nullable(),
    sitemap_declared: z.boolean(),
    http_status: z.number().int().min(100).max(599).nullable(),
    fetch_error: FetchErrorCode.nullable(),
    body_sha256: z
      .string()
      .regex(/^[0-9a-f]{64}$/)
      .nullable(),
    body_bytes: z.number().int().nonnegative().nullable(),
    metrics: PageSignalMetrics.nullable(),
    noindex: z.boolean().nullable(),
    jsonld_present: z.boolean().nullable(),
    jsonld_valid: z.boolean().nullable(),
    jsonld_types: z.array(z.string()),
    spa_shell_suspected: Tri,
    image_dominant_suspected: Tri,
    jsonld_only_numbers: z.array(z.string().regex(/^\d+$/)),
  })
  .strict()
  .superRefine((s, ctx) => {
    const undetermined = [
      s.robots_search_index,
      s.robots_user_fetch,
      s.robots_training,
    ].includes('undetermined');
    if (undetermined !== (s.robots_undetermined_reason !== null)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['robots_undetermined_reason'],
        message: '판정 불가와 사유는 함께 있어야 한다 (INV-2)',
      });
    }
    if (
      s.robots_self_allowed === false &&
      (s.http_status !== null ||
        s.body_sha256 !== null ||
        s.fetch_error !== 'robots_disallowed_self')
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['fetch_error'],
        message: '우리 수집기를 거부했으면 본문을 받지 않았어야 한다 (INV-5)',
      });
    }
  });
export type PageSignal = z.infer<typeof PageSignal>;

export const FactResult = z
  .object({
    fact_version_id: z.string().min(1),
    prop_key: z.string().min(1),
    in_raw_text: Tri,
    in_jsonld: Tri,
    stale_prev_value_present: Tri,
    readable_as_text: Tri,
  })
  .strict();
export type FactResult = z.infer<typeof FactResult>;

export const CrawlBlockReasonSchema = z.enum([
  'robots_search_blocked',
  'noindex',
  'http_error',
  'js_only_shell',
]);
export type CrawlBlockReasonCode = z.infer<typeof CrawlBlockReasonSchema>;

export const CauseSignalTri = z
  .object({
    hasCanonicalWebPage: Tri,
    isCrawlAccessible: Tri,
    crawlBlockReasons: z.array(CrawlBlockReasonSchema),
    isCapturedInSearchCandidates: Tri,
    isMachineParseableHtmlOrJsonLd: Tri,
    isFreeOfOutdatedConflict: Tri,
    fetchError: z.string().nullable(),
  })
  .strict()
  .superRefine((c, ctx) => {
    if (new Set(c.crawlBlockReasons).size !== c.crawlBlockReasons.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['crawlBlockReasons'],
        message: 'crawlBlockReasons 는 중복을 허용하지 않는다',
      });
    }
    if (c.crawlBlockReasons.length > 0 && c.isCrawlAccessible !== 'no') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['isCrawlAccessible'],
        message: '막는 사유가 있으면 isCrawlAccessible 은 no 여야 한다',
      });
    }
  });
export type CauseSignalTri = z.infer<typeof CauseSignalTri>;

export const DiagnosisStageSchema = z.enum([
  'S1_existence',
  'S2_crawl_access',
  'S3_indexing_discoverability',
  'S4_parseability',
  'S5_conflict_recency',
  'S6_model_internal',
]);

export const UnknownStageSchema = z.enum([
  'S1_existence',
  'S2_crawl_access',
  'S3_indexing_discoverability',
  'S4_parseability',
  'S5_conflict_recency',
]);

export const DiagnosisBasisSchema = z.enum([
  'observed',
  'partly_assumed',
  'undetermined',
]);

export const DiagnosisNoteSchema = z.enum(['s2_declared_block_but_captured']);

export const Diagnosis = z
  .object({
    diagnosisStage: DiagnosisStageSchema,
    diagnosisBasis: DiagnosisBasisSchema,
    unknownStages: z.array(UnknownStageSchema),
    notes: z.array(DiagnosisNoteSchema),
  })
  .strict()
  .superRefine((d, ctx) => {
    if (new Set(d.unknownStages).size !== d.unknownStages.length) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['unknownStages'],
        message: 'unknownStages 는 중복을 허용하지 않는다',
      });
    }
    if (d.unknownStages.length > 0) {
      if (
        d.diagnosisBasis !== 'partly_assumed' &&
        d.diagnosisBasis !== 'undetermined'
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['diagnosisBasis'],
          message: 'unknownStages 가 있으면 observed 가 될 수 없다 (ARAY-INV-05)',
        });
      }
      if (
        d.diagnosisStage === 'S6_model_internal' &&
        d.diagnosisBasis !== 'undetermined'
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['diagnosisBasis'],
          message:
            '미확인 단계가 있는 상태에서 S6 에 도달하면 diagnosisBasis 는 undetermined 여야 한다',
        });
      }
    } else if (d.diagnosisBasis !== 'observed') {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['diagnosisBasis'],
        message: 'unknownStages 가 비어 있으면 diagnosisBasis 는 observed 여야 한다',
      });
    }
  });
export type Diagnosis = z.infer<typeof Diagnosis>;
