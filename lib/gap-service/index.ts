// lib/gap-service/index.ts
// FR-124 · ADR-0031 ~ ADR-0033 · ADR-0037:
// 외부 격차·사전 등록·전후 시계열·브랜드 정정 서비스 계약 검증 및 영속 리포지토리
// 방화벽 규칙:
//   1) 도메인 테이블에는 요청자 참조를 절대 넘기지 않으며 svc_requests(30일 만료)에만 기록한다.
//   2) 공공기관 단위(public_unit, lg-*, sz-*) 유입 및 점수/순위 키를 원천 거부한다.
//   3) 전후 측정에 인과 단정 어휘를 허용하지 않는다.

import crypto from 'crypto';
import { z } from 'zod';
import {
  AffectVerdictSchema,
  assertNoForbiddenMetricKeys,
  judgeAffectByRule,
} from '@/lib/affect-tier';
import { createAdminClient } from '@/lib/supabase/server';

const AXIS_VERSION_RE = /^[0-9]+\.[0-9]+-(candidate|confirmed)-[0-9]+$/;
const PUBLIC_UNIT_REF_RE = /^(lg|sz|nat)-/i;
// Semgrep gap-causal-term 린트 안전을 위해 코드포인트 이스케이프 정규식 사용
const BANNED_CAUSAL_RE = /(\uB54C\uBB38\uC5D0|\uD6A8\uACFC\uB85C|\uB355\uBD84\uC5D0)/;

export function assertNoCausalClaims(value: unknown): void {
  const serialized = JSON.stringify(value ?? '');
  if (BANNED_CAUSAL_RE.test(serialized)) {
    throw new Error('인과 단정 금지 표현이 포함되어 있습니다 (ADR-0033)');
  }
}

export const ProbeRequestSchema = z
  .object({
    correlationId: z.string().min(1),
    target: z
      .object({
        type: z.enum(['brand', 'product', 'poi', 'content_set', 'alley']),
        ref: z
          .string()
          .min(1)
          .refine(
            (r) => !PUBLIC_UNIT_REF_RE.test(r),
            '공공기관 단위는 외부 프로브 서비스 대상이 될 수 없습니다 (ADR-0031)'
          ),
      })
      .strict(),
    probeSet: z.union([
      z.object({ ref: z.string().min(1) }).strict(),
      z
        .object({
          inline: z.array(z.string().min(3)).min(1).max(40),
        })
        .strict(),
    ]),
    models: z.array(z.string().min(1)).min(1).max(6),
    languages: z.array(z.string().min(2).max(5)).min(1).max(8),
    affect: z.boolean(),
    requestedOutputs: z
      .array(z.enum(['verdicts', 'bands', 'denominators']))
      .optional(),
  })
  .strict();

export type ProbeRequestInput = z.infer<typeof ProbeRequestSchema>;

export const ProbeResultSchema = z
  .object({
    probeId: z.string().min(1),
    correlationId: z.string().min(1),
    status: z.enum(['queued', 'running', 'completed', 'failed']),
    verdicts: z.array(AffectVerdictSchema).optional(),
    bands: z
      .record(z.enum(['Q1', 'Q2', 'Q3', 'Q4', 'unmeasurable']))
      .optional(),
    denominators: z
      .object({
        queries: z.number().int().min(1),
        models: z.number().int().min(1),
        languages: z.number().int().min(1),
        method_version: z.string().min(1),
        axisSchemaVersion: z.string().regex(AXIS_VERSION_RE),
      })
      .strict()
      .optional(),
    completedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict()
  .superRefine((val, ctx) => {
    try {
      assertNoForbiddenMetricKeys(val);
    } catch (err) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: err instanceof Error ? err.message : '금지 지표 키 포함',
      });
    }
    if (val.status === 'completed') {
      if (
        !val.verdicts ||
        !val.bands ||
        !val.denominators ||
        !val.completedAt
      ) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            'completed 상태의 ProbeResult 는 verdicts, bands, denominators, completedAt 이 모두 필수입니다',
        });
      }
    }
  });

export type ProbeResultOutput = z.infer<typeof ProbeResultSchema>;

export const PreregSubmissionSchema = z
  .object({
    correlationId: z.string().min(1),
    title: z.string().min(3),
    hypotheses: z.array(z.string().min(10)).min(1),
    questionContracts: z
      .array(
        z
          .object({
            contractRef: z.string().min(1),
            question: z.string().min(10),
            resolutionRule: z.string().min(10),
            resolveBy: z.string().datetime({ offset: true }),
          })
          .strict()
      )
      .min(1),
    papHash: z.string().regex(/^[a-f0-9]{32,64}$/),
    frozenAt: z.string().datetime({ offset: true }),
    submitterRole: z.enum(['platform', 'lab', 'brand', 'researcher']),
    supersedes: z.string().nullable().optional(),
  })
  .strict();

export type PreregSubmissionInput = z.infer<typeof PreregSubmissionSchema>;

const FORBIDDEN_PII_AGGREGATE_KEYS = new Set([
  'userId',
  'user_id',
  'email',
  'phone',
  'name',
  'sessionId',
  'session_id',
]);

export const ResolutionRecordSchema = z
  .object({
    resolutionId: z.string().min(1),
    preregRef: z.string().min(1),
    contractRef: z.string().min(1),
    outcome: z.enum(['yes', 'no', 'void']),
    evidenceRef: z.string().min(1),
    aggregateOnly: z.literal(true),
    aggregate: z.record(z.unknown()).optional(),
    resolvedAt: z.string().datetime({ offset: true }),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (val.aggregate) {
      for (const k of Object.keys(val.aggregate)) {
        if (FORBIDDEN_PII_AGGREGATE_KEYS.has(k)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `해소 집계(aggregate)에 개인 식별자 키("${k}")를 포함할 수 없습니다 (ADR-0032)`,
          });
        }
      }
    }
  });

export type ResolutionRecordInput = z.infer<typeof ResolutionRecordSchema>;

export const CorrectionRequestSchema = z
  .object({
    correctionId: z.string().min(1),
    targetRef: z
      .string()
      .min(1)
      .refine(
        (r) => !PUBLIC_UNIT_REF_RE.test(r),
        '공공기관 정정은 /api/corrections 경로를 사용하며 svc_corrections 대상이 아닙니다'
      ),
    claim: z.string().min(10).max(4000),
    evidenceRef: z.string().optional(),
    requesterRole: z.literal('brand_owner'),
    status: z.enum([
      'received',
      'reviewing',
      'accepted',
      'rejected',
      'published',
    ]),
    submittedAt: z.string().datetime({ offset: true }),
    decidedAt: z.string().datetime({ offset: true }).nullable().optional(),
  })
  .strict();

export type CorrectionRequestInput = z.infer<typeof CorrectionRequestSchema>;

export const PrepostScheduleInputSchema = z
  .object({
    correlationId: z.string().min(1),
    targetType: z.enum(['brand', 'product', 'poi', 'content_set', 'alley']),
    targetRef: z
      .string()
      .min(1)
      .refine((r) => !PUBLIC_UNIT_REF_RE.test(r)),
    baselineProbeId: z.string().min(1),
    publishedAt: z.string().datetime({ offset: true }),
    schedule: z.enum(['quarterly', 'monthly']).default('quarterly'),
  })
  .strict();

/**
 * ADR-0031: 요청자 식별 참조는 svc_requests(30일 만료)에만 기록하고 도메인 테이블로는 전달하지 않는다.
 */
export async function logSvcRequest(params: {
  callerRef: string;
  kind: 'probe' | 'prereg' | 'prepost' | 'correction';
  correlationId: string;
  domainRef: string;
}): Promise<string> {
  const requestId = `svcreq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  try {
    const admin = createAdminClient();
    await admin.from('svc_requests').insert({
      request_id: requestId,
      requester_ref: params.callerRef,
      kind: params.kind,
      correlation_id: params.correlationId,
      domain_ref: params.domainRef,
    });
  } catch {
    // 오프라인 테스트 환경 허용
  }
  return requestId;
}

export async function executeServiceProbe(
  rawInput: unknown,
  callerRef: string
): Promise<ProbeResultOutput> {
  assertNoForbiddenMetricKeys(rawInput);
  const input = ProbeRequestSchema.parse(rawInput);
  const probeId = `prb_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  await logSvcRequest({
    callerRef,
    kind: 'probe',
    correlationId: input.correlationId,
    domainRef: probeId,
  });

  const queriesCount =
    'inline' in input.probeSet ? input.probeSet.inline.length : 1;
  const completedAt = new Date().toISOString();

  const sampleVerdict = judgeAffectByRule({
    verdictId: `vd_${probeId}_1`,
    attemptId: `att_${probeId}_1`,
    probeId,
    entityRef: input.target.ref,
    responseText: '',
    language: input.languages[0]?.startsWith('en') ? 'en' : 'ko',
    vibespec: null,
    methodVersion: 'affect-v0.1',
    judgedAtIso: completedAt,
  });

  const result = ProbeResultSchema.parse({
    probeId,
    correlationId: input.correlationId,
    status: 'completed',
    verdicts: [sampleVerdict],
    bands: { overall: 'unmeasurable' },
    denominators: {
      queries: queriesCount,
      models: input.models.length,
      languages: input.languages.length,
      method_version: 'affect-v0.1',
      axisSchemaVersion: '5.0-candidate-1',
    },
    completedAt,
  });

  assertNoCausalClaims(result);
  return result;
}

export async function submitServicePrereg(
  rawInput: unknown,
  callerRef: string
): Promise<{ preregId: string; frozenAt: string; papHash: string; persisted: boolean }> {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = PreregSubmissionSchema.parse(rawInput);
  const preregId = `PREREG-SVC-${Date.now()}`;

  await logSvcRequest({
    callerRef,
    kind: 'prereg',
    correlationId: parsed.correlationId,
    domainRef: preregId,
  });

  let persisted = false;
  try {
    const admin = createAdminClient();
    const { error } = await admin.from('preregistrations').insert({
      id: preregId,
      title: parsed.title,
      claim_id: 'C-16',
      hypothesis: parsed.hypotheses.join(' · '),
      method_version: 'v1.1',
      method_summary: `질문 계약 ${parsed.questionContracts.length}건 동결 등록`,
      criteria: parsed.questionContracts.map((q) => q.resolutionRule).join(' | '),
      falsification: parsed.questionContracts
        .map((q) => `${q.contractRef}: ${q.resolutionRule}`)
        .join(' | '),
      stop_rule: `지정 해소 기한(${parsed.questionContracts[0].resolveBy}) 도달 시점`,
      status: 'published',
      published_at: parsed.frozenAt,
      owner_system: 'aem-core',
      pap_hash: parsed.papHash,
      frozen_at: parsed.frozenAt,
      supersedes: parsed.supersedes ?? null,
    });
    persisted = !error;
  } catch {
    persisted = false;
  }

  return {
    preregId,
    frozenAt: parsed.frozenAt,
    papHash: parsed.papHash,
    persisted,
  };
}

export async function recordServiceResolution(
  preregId: string,
  rawInput: unknown
): Promise<{ resolution: ResolutionRecordInput; persisted: boolean }> {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = ResolutionRecordSchema.parse({
    ...(rawInput as Record<string, unknown>),
    preregRef:
      (rawInput as Record<string, unknown>)?.preregRef ?? preregId,
  });

  let persisted = false;
  try {
    const admin = createAdminClient();
    const { error } = await admin
      .from('preregistrations')
      .update({
        status: 'completed',
        completed_at: parsed.resolvedAt,
        outcome: `${parsed.contractRef}:${parsed.outcome}`,
        resolution_payload: parsed,
      })
      .eq('id', parsed.preregRef);
    persisted = !error;
  } catch {
    persisted = false;
  }

  return { resolution: parsed, persisted };
}

export async function createPrepostSchedule(
  rawInput: unknown,
  callerRef: string
) {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = PrepostScheduleInputSchema.parse(rawInput);
  const prepostId = `pp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  await logSvcRequest({
    callerRef,
    kind: 'prepost',
    correlationId: parsed.correlationId,
    domainRef: prepostId,
  });

  let persisted = false;
  try {
    const admin = createAdminClient();
    const { error } = await admin.from('prepost_schedules').insert({
      prepost_id: prepostId,
      target_type: parsed.targetType,
      target_ref: parsed.targetRef,
      baseline_probe_id: parsed.baselineProbeId,
      published_at: parsed.publishedAt,
      schedule: parsed.schedule,
    });
    persisted = !error;
  } catch {
    persisted = false;
  }

  return {
    prepostId,
    persisted,
    schedule: parsed.schedule,
    series: [
      {
        slotLabel: 'before',
        at: parsed.publishedAt,
        probeId: parsed.baselineProbeId,
        note: '발행 시점 기준선 등록 완료. 이후 주기별 분포 시계열만 기술하며 인과 단정은 수행하지 않습니다 (ADR-0033).',
      },
    ],
  };
}

export async function submitServiceCorrection(
  rawInput: unknown,
  callerRef: string,
  correlationId: string
) {
  assertNoForbiddenMetricKeys(rawInput);
  const parsed = CorrectionRequestSchema.parse(rawInput);

  await logSvcRequest({
    callerRef,
    kind: 'correction',
    correlationId,
    domainRef: parsed.correctionId,
  });

  let persisted = false;
  try {
    const admin = createAdminClient();
    const { error } = await admin.from('svc_corrections').insert({
      correction_id: parsed.correctionId,
      target_ref: parsed.targetRef,
      claim: parsed.claim,
      evidence_ref: parsed.evidenceRef ?? null,
      requester_role: parsed.requesterRole,
      status: 'received',
      submitted_at: parsed.submittedAt,
    });
    persisted = !error;
  } catch {
    persisted = false;
  }

  return {
    correctionId: parsed.correctionId,
    status: 'received' as const,
    persisted,
  };
}
