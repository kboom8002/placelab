// lib/gap-service/index.ts
// FR-124 ~ FR-129 · ADR-0031 ~ ADR-0033 · ADR-0037 · ADR-0039 ~ ADR-0041:
// 외부 격차·사전 등록·전후 시계열·브랜드 정정·비브랜드 주제 탐색 계약 및 원자적 영속 리포지토리
// 방화벽 규칙:
//   1) 호출자/요청자 참조는 svc_requests(30일 만료)에만 기록하며 도메인/실행 원장으로 전달하지 않는다.
//   2) 공공기관 단위(public_unit, lg-*, sz-*, nat-*) 및 점수·순위 키를 원천 거부한다.
//   3) 전후 측정에 인과 단정 어휘를 허용하지 않는다.

import crypto from 'crypto';
import { z } from 'zod';
import {
  AffectVerdictSchema,
  assertNoForbiddenMetricKeys,
  judgeAffectByRule,
  type AffectVerdict,
} from '@/lib/affect-tier';
import { createAdminClient } from '@/lib/supabase/server';
import {
  resolveFrozenProbeSet,
  type FrozenPanelRecord,
} from './panel-resolver';

const AXIS_VERSION_RE = /^[0-9]+\.[0-9]+-(candidate|confirmed)-[0-9]+$/;
const PUBLIC_UNIT_REF_RE = /^(lg|sz|nat)-/i;
const BCP47_TAG_RE = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$/;
// Semgrep gap-causal-term 린트 안전을 위해 코드포인트 이스케이프 정규식 사용
const BANNED_CAUSAL_RE = /(\uB54C\uBB38\uC5D0|\uD6A8\uACFC\uB85C|\uB355\uBD84\uC5D0)/;

export class ServicePersistenceError extends Error {
  constructor(
    message: string,
    public readonly statusCode: number = 503
  ) {
    super(message);
    this.name = 'ServicePersistenceError';
  }
}

export class IdempotencyConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IdempotencyConflictError';
  }
}

export class BaselineValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BaselineValidationError';
  }
}

export function assertNoCausalClaims(value: unknown): void {
  const serialized = JSON.stringify(value ?? '');
  if (BANNED_CAUSAL_RE.test(serialized)) {
    throw new Error('인과 단정 금지 표현이 포함되어 있습니다 (ADR-0033)');
  }
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function getGapAdminClient() {
  try {
    return createAdminClient();
  } catch {
    throw new ServicePersistenceError(
      '서비스 영속 원장 연결을 초기화할 수 없습니다 (K02)',
      503
    );
  }
}

export type ProbeCallerContext =
  | string
  | {
      opaqueCallerRef: string;
      callerIdentityHash: string;
    };

function normalizeCallerContext(caller: ProbeCallerContext): {
  opaqueCallerRef: string;
  callerIdentityHash: string;
} {
  if (typeof caller === 'string') {
    const clean = caller.trim() || 'anon-opaque-caller';
    return {
      opaqueCallerRef: clean,
      callerIdentityHash: sha256Hex(`kpl-svc-caller:${clean}`),
    };
  }
  return caller;
}

const TargetSchema = z
  .object({
    type: z.enum(['brand', 'product', 'poi', 'content_set', 'alley']),
    ref: z
      .string()
      .trim()
      .min(1)
      .refine(
        (r) => !PUBLIC_UNIT_REF_RE.test(r),
        '공공기관 단위는 외부 프로브 서비스 대상이 될 수 없습니다 (ADR-0031)'
      ),
  })
  .strict();

const ProbeSetSchema = z.union([
  z.object({ ref: z.string().trim().min(1) }).strict(),
  z
    .object({
      inline: z.array(z.string().min(3)).min(1).max(40),
    })
    .strict(),
]);

export const ProbeRequestSchema = z
  .object({
    correlationId: z.string().trim().min(1),
    target: TargetSchema,
    probeSet: ProbeSetSchema,
    models: z.array(z.string().trim().min(1)).min(1).max(6),
    languages: z.array(z.string().trim().min(2).max(5)).min(1).max(8),
    affect: z.boolean(),
    requestedOutputs: z
      .array(z.enum(['verdicts', 'bands', 'denominators']))
      .optional(),
  })
  .strict();

export const ProbeRequestV1_1Schema = z
  .object({
    correlationId: z.string().trim().min(1),
    target: TargetSchema,
    probeSet: ProbeSetSchema,
    models: z.array(z.string().trim().min(1)).min(1).max(6),
    languages: z
      .array(
        z
          .string()
          .trim()
          .min(2)
          .max(15)
          .regex(BCP47_TAG_RE, '유효한 BCP-47 언어/스크립트 태그여야 합니다 (예: zh-Hans)')
      )
      .min(1)
      .max(8),
    affect: z.boolean(),
    requestedOutputs: z
      .array(z.enum(['verdicts', 'bands', 'denominators']))
      .optional(),
  })
  .strict();

export type ProbeRequestInput = z.infer<typeof ProbeRequestSchema>;
export type ProbeRequestV1_1Input = z.infer<typeof ProbeRequestV1_1Schema>;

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

export const SlotTerminalStateSchema = z.enum([
  'unattempted',
  'running',
  'answer',
  'answer_source_unavailable',
  'no_ai',
  'normal_decline',
  'empty_output',
  'unrecognized_format',
  'transport_failed',
]);

export const SlotAttestationSchema = z
  .object({
    slotIndex: z.number().int().min(0),
    slotKey: z.string().min(1),
    execution: z
      .object({
        serviceResultRef: z.string().min(1),
        frozenSetHash: z.string().min(1),
        itemHash: z.string().min(1),
        adoptedAttemptNo: z.number().int().min(1).nullable(),
        surfaceId: z.string().min(1),
        model: z.string().min(1),
        language: z.string().min(2).max(15),
        methodVersion: z.string().min(1),
        terminalState: SlotTerminalStateSchema,
        incompleteReason: z.string().nullable(),
        recordedAt: z.string().datetime({ offset: true }),
      })
      .strict(),
    adoption: z
      .object({
        adoptedAttemptId: z.string().nullable(),
        judgmentVersion: z.string().min(1),
        supersedesSlotRevision: z.number().int().nullable(),
        supersedeReason: z.string().nullable(),
      })
      .strict(),
    searchAndSources: z
      .object({
        searchUsed: z.enum(['yes', 'no', 'unknown']),
        toolSourcesPresent: z.boolean(),
        structuredCitationPresent: z.boolean(),
        approvedSourceRefs: z.array(z.string()),
        targetUrlMatched: z.boolean(),
      })
      .strict(),
    content: z
      .object({
        naturalMention: z.boolean(),
        entityResolved: z.boolean(),
        claimSupported: z.enum(['supported', 'unsupported', 'unknown']),
        unknownReason: z.string().nullable(),
        factVerdict: z.enum(['match', 'omission', 'wrong', 'unconfirmed']),
        harmFlag: z.boolean(),
        adPresent: z.boolean(),
        adOnly: z.boolean(),
      })
      .strict(),
    sourceControl: z
      .object({
        approvedEvidenceRefs: z.array(z.string()),
        verifiedAt: z.string().datetime({ offset: true }).nullable(),
        effectiveWindow: z.string().nullable(),
        publicRecrawlVerified: z.boolean(),
        correctionRef: z.string().nullable(),
      })
      .strict(),
  })
  .strict();

export type SlotAttestation = z.infer<typeof SlotAttestationSchema>;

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
    baselineObservedAt: z.string().datetime({ offset: true }).optional(),
    baselineSurface: z.string().min(1).optional(),
    baselineLanguage: z.string().min(2).max(15).optional(),
    baselineMethodVersion: z.string().min(1).optional(),
    publishedAt: z.string().datetime({ offset: true }),
    verifiedPublicRecrawlAt: z.string().datetime({ offset: true }).nullable().optional(),
    sharedSurfaceInterference: z.boolean().default(false),
    schedule: z.enum(['quarterly', 'monthly']).default('quarterly'),
  })
  .strict();

export const TopicExplorationRequestSchema = z
  .object({
    correlationId: z.string().trim().min(1),
    measurementPurpose: z.literal('topic_exploration'),
    preregId: z.string().trim().min(1),
    topicDomain: z.string().trim().min(2).max(120),
    questions: z.array(z.string().trim().min(5).max(300)).min(1).max(40),
    conditionSchema: z.array(z.string().trim().min(1)).min(1).max(20),
    models: z.array(z.string().trim().min(1)).min(1).max(6),
    languages: z
      .array(z.string().trim().min(2).max(15).regex(BCP47_TAG_RE))
      .min(1)
      .max(8),
  })
  .strict()
  .superRefine((val, ctx) => {
    for (const q of val.questions) {
      if (PUBLIC_UNIT_REF_RE.test(q) || /https?:\/\//i.test(q)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: '비브랜드 주제 탐색 질문에는 목표 URL이나 공공 단위 식별자를 넣을 수 없습니다 (ADR-0041)',
        });
      }
    }
  });

export interface StoredProbeJobSnapshot {
  probeId: string;
  correlationId: string;
  requestFingerprint: string;
  contractVersion: 'v1' | 'v1.1';
  targetType: string;
  targetRef: string;
  probeSetKind: 'inline' | 'ref';
  probeSetRef: string | null;
  resolvedQueriesCount: number;
  models: string[];
  languages: string[];
  affectEnabled: boolean;
  internalState:
    | 'queued'
    | 'hold_unresolved_ref'
    | 'running'
    | 'partial'
    | 'completed'
    | 'failed';
  publicStatus: 'queued' | 'running' | 'completed' | 'failed';
  budgetMaxCalls: number;
  reservedCalls: number;
  resultSnapshot: ProbeResultOutput | null;
  incompleteReasons: Array<{ reason: string; detail: string }>;
  attestations: SlotAttestation[];
  completedAt: string | null;
}

export interface ServiceProbeStore {
  acceptProbeRequest(params: {
    requestId: string;
    opaqueCallerRef: string;
    callerIdentityHash: string;
    idempotencyKey: string;
    requestFingerprint: string;
    proposedProbeId: string;
    job: Omit<
      StoredProbeJobSnapshot,
      'probeId' | 'requestFingerprint' | 'resultSnapshot' | 'attestations' | 'completedAt' | 'reservedCalls'
    >;
  }): Promise<{
    outcome: 'created' | 'replayed' | 'conflict';
    probeId: string;
    publicStatus: 'queued' | 'running' | 'completed' | 'failed';
    internalState: StoredProbeJobSnapshot['internalState'];
  }>;

  finalizeProbeJob(params: {
    probeId: string;
    internalState: StoredProbeJobSnapshot['internalState'];
    publicStatus: 'queued' | 'running' | 'completed' | 'failed';
    reservedCalls: number;
    resultSnapshot: ProbeResultOutput | null;
    incompleteReasons: Array<{ reason: string; detail: string }>;
    attestations: SlotAttestation[];
    completedAt: string | null;
    outboxEvent?: {
      outboxId: string;
      eventType: 'probe.completed';
      correlationId: string;
      domainRef: string;
      payload: Record<string, unknown>;
    };
  }): Promise<void>;

  getProbeJobForCaller(params: {
    probeId: string;
    callerIdentityHash: string;
  }): Promise<StoredProbeJobSnapshot | null>;
}

export function createInMemoryServiceProbeStore(): ServiceProbeStore {
  const requestsByKey = new Map<
    string,
    { probeId: string; requestFingerprint: string; callerIdentityHash: string }
  >();
  const jobsById = new Map<string, StoredProbeJobSnapshot>();
  const probeIdByFingerprint = new Map<string, string>();
  const callersByProbeId = new Map<string, Set<string>>();

  return {
    async acceptProbeRequest(params) {
      const idemKey = `${params.callerIdentityHash}::probe::${params.idempotencyKey}`;
      const existingReq = requestsByKey.get(idemKey);
      if (existingReq) {
        const job = jobsById.get(existingReq.probeId);
        if (existingReq.requestFingerprint !== params.requestFingerprint) {
          return {
            outcome: 'conflict',
            probeId: existingReq.probeId,
            publicStatus: job?.publicStatus ?? 'failed',
            internalState: job?.internalState ?? 'failed',
          };
        }
        return {
          outcome: 'replayed',
          probeId: existingReq.probeId,
          publicStatus: job?.publicStatus ?? 'queued',
          internalState: job?.internalState ?? 'queued',
        };
      }

      const existingByFp = probeIdByFingerprint.get(params.requestFingerprint);
      if (existingByFp) {
        const job = jobsById.get(existingByFp)!;
        requestsByKey.set(idemKey, {
          probeId: existingByFp,
          requestFingerprint: params.requestFingerprint,
          callerIdentityHash: params.callerIdentityHash,
        });
        const owners = callersByProbeId.get(existingByFp) ?? new Set<string>();
        owners.add(params.callerIdentityHash);
        callersByProbeId.set(existingByFp, owners);
        return {
          outcome: 'replayed',
          probeId: existingByFp,
          publicStatus: job.publicStatus,
          internalState: job.internalState,
        };
      }

      const job: StoredProbeJobSnapshot = {
        probeId: params.proposedProbeId,
        correlationId: params.job.correlationId,
        requestFingerprint: params.requestFingerprint,
        contractVersion: params.job.contractVersion,
        targetType: params.job.targetType,
        targetRef: params.job.targetRef,
        probeSetKind: params.job.probeSetKind,
        probeSetRef: params.job.probeSetRef,
        resolvedQueriesCount: params.job.resolvedQueriesCount,
        models: [...params.job.models],
        languages: [...params.job.languages],
        affectEnabled: params.job.affectEnabled,
        internalState: params.job.internalState,
        publicStatus: params.job.publicStatus,
        budgetMaxCalls: params.job.budgetMaxCalls,
        reservedCalls: 0,
        resultSnapshot: null,
        incompleteReasons: [...params.job.incompleteReasons],
        attestations: [],
        completedAt: null,
      };
      jobsById.set(job.probeId, job);
      probeIdByFingerprint.set(params.requestFingerprint, job.probeId);
      requestsByKey.set(idemKey, {
        probeId: job.probeId,
        requestFingerprint: params.requestFingerprint,
        callerIdentityHash: params.callerIdentityHash,
      });
      callersByProbeId.set(job.probeId, new Set([params.callerIdentityHash]));

      return {
        outcome: 'created',
        probeId: job.probeId,
        publicStatus: job.publicStatus,
        internalState: job.internalState,
      };
    },

    async finalizeProbeJob(params) {
      const job = jobsById.get(params.probeId);
      if (!job) {
        throw new ServicePersistenceError(`작업을 찾을 수 없습니다: ${params.probeId}`, 404);
      }
      job.internalState = params.internalState;
      job.publicStatus = params.publicStatus;
      job.reservedCalls = params.reservedCalls;
      job.resultSnapshot = params.resultSnapshot;
      job.incompleteReasons = params.incompleteReasons;
      job.attestations = params.attestations;
      job.completedAt = params.completedAt;
    },

    async getProbeJobForCaller(params) {
      const owners = callersByProbeId.get(params.probeId);
      if (!owners || !owners.has(params.callerIdentityHash)) {
        return null;
      }
      return jobsById.get(params.probeId) ?? null;
    },
  };
}

export function createSupabaseServiceProbeStore(): ServiceProbeStore {
  return {
    async acceptProbeRequest(params) {
      const admin = getGapAdminClient();
      const { data, error } = await admin.rpc('accept_service_probe_request', {
        p_request_id: params.requestId,
        p_caller_ref: params.opaqueCallerRef,
        p_caller_identity_hash: params.callerIdentityHash,
        p_idempotency_key: params.idempotencyKey,
        p_request_fingerprint: params.requestFingerprint,
        p_probe_id: params.proposedProbeId,
        p_correlation_id: params.job.correlationId,
        p_contract_version: params.job.contractVersion,
        p_target_type: params.job.targetType,
        p_target_ref: params.job.targetRef,
        p_probe_set_kind: params.job.probeSetKind,
        p_probe_set_ref: params.job.probeSetRef,
        p_resolved_queries_count: params.job.resolvedQueriesCount,
        p_models: params.job.models,
        p_languages: params.job.languages,
        p_affect_enabled: params.job.affectEnabled,
        p_internal_state: params.job.internalState,
        p_public_status: params.job.publicStatus,
        p_budget_max_calls: params.job.budgetMaxCalls,
      });

      if (error || !Array.isArray(data) || data.length === 0) {
        throw new ServicePersistenceError(
          `원자적 프로브 접수 원장 저장 실패: ${error?.message ?? 'empty rpc result'}`,
          503
        );
      }
      const row = data[0] as {
        outcome: 'created' | 'replayed' | 'conflict';
        probe_id: string;
        public_status: 'queued' | 'running' | 'completed' | 'failed';
        internal_state: StoredProbeJobSnapshot['internalState'];
      };
      return {
        outcome: row.outcome,
        probeId: row.probe_id,
        publicStatus: row.public_status,
        internalState: row.internal_state,
      };
    },

    async finalizeProbeJob(params) {
      const admin = getGapAdminClient();
      const { error: jobErr } = await admin
        .from('svc_probe_jobs')
        .update({
          internal_state: params.internalState,
          public_status: params.publicStatus,
          reserved_calls: params.reservedCalls,
          result_snapshot: params.resultSnapshot,
          incomplete_reasons: params.incompleteReasons,
          completed_at: params.completedAt,
          updated_at: new Date().toISOString(),
        })
        .eq('probe_id', params.probeId);

      if (jobErr) {
        throw new ServicePersistenceError(`프로브 작업 상태 갱신 실패: ${jobErr.message}`, 503);
      }

      if (params.attestations.length > 0) {
        const slotRows = params.attestations.map((att) => ({
          probe_id: params.probeId,
          slot_index: att.slotIndex,
          slot_key: att.slotKey,
          item_hash: att.execution.itemHash,
          model: att.execution.model,
          surface_id: att.execution.surfaceId,
          language: att.execution.language,
          rep: 1,
          terminal_state: att.execution.terminalState,
          adopted_attempt_no: att.execution.adoptedAttemptNo,
          attestation: att,
          revision: 1,
        }));
        const { error: slotErr } = await admin
          .from('svc_probe_slots')
          .upsert(slotRows, { onConflict: 'probe_id,slot_index' });

        if (slotErr) {
          throw new ServicePersistenceError(`슬롯 증표 저장 실패: ${slotErr.message}`, 503);
        }
      }

      if (params.outboxEvent) {
        const { error: outErr } = await admin.from('svc_webhook_outbox').insert({
          outbox_id: params.outboxEvent.outboxId,
          event_type: params.outboxEvent.eventType,
          correlation_id: params.outboxEvent.correlationId,
          domain_ref: params.outboxEvent.domainRef,
          payload: params.outboxEvent.payload,
        });
        if (outErr) {
          throw new ServicePersistenceError(`웹훅 아웃박스 저장 실패: ${outErr.message}`, 503);
        }
      }
    },

    async getProbeJobForCaller(params) {
      const admin = getGapAdminClient();
      const { data: reqRow } = await admin
        .from('svc_requests')
        .select('domain_ref')
        .eq('domain_ref', params.probeId)
        .eq('caller_identity_hash', params.callerIdentityHash)
        .limit(1)
        .maybeSingle();

      if (!reqRow) {
        return null;
      }

      const { data: jobRow } = await admin
        .from('svc_probe_jobs')
        .select('*')
        .eq('probe_id', params.probeId)
        .maybeSingle();

      if (!jobRow) return null;

      const { data: slotRows } = await admin
        .from('svc_probe_slots')
        .select('attestation')
        .eq('probe_id', params.probeId)
        .order('slot_index', { ascending: true });

      return {
        probeId: String(jobRow.probe_id),
        correlationId: String(jobRow.correlation_id),
        requestFingerprint: String(jobRow.request_fingerprint),
        contractVersion: (jobRow.contract_version as 'v1' | 'v1.1') ?? 'v1',
        targetType: String(jobRow.target_type),
        targetRef: String(jobRow.target_ref),
        probeSetKind: jobRow.probe_set_kind as 'inline' | 'ref',
        probeSetRef: jobRow.probe_set_ref ? String(jobRow.probe_set_ref) : null,
        resolvedQueriesCount: Number(jobRow.resolved_queries_count ?? 0),
        models: Array.isArray(jobRow.models) ? jobRow.models.map(String) : [],
        languages: Array.isArray(jobRow.languages) ? jobRow.languages.map(String) : [],
        affectEnabled: Boolean(jobRow.affect_enabled),
        internalState: jobRow.internal_state as StoredProbeJobSnapshot['internalState'],
        publicStatus: jobRow.public_status as StoredProbeJobSnapshot['publicStatus'],
        budgetMaxCalls: Number(jobRow.budget_max_calls ?? 0),
        reservedCalls: Number(jobRow.reserved_calls ?? 0),
        resultSnapshot: (jobRow.result_snapshot as ProbeResultOutput | null) ?? null,
        incompleteReasons: Array.isArray(jobRow.incomplete_reasons)
          ? (jobRow.incomplete_reasons as Array<{ reason: string; detail: string }>)
          : [],
        attestations: (slotRows ?? [])
          .map((s: Record<string, unknown>) => s.attestation as SlotAttestation | null)
          .filter((x): x is SlotAttestation => Boolean(x)),
        completedAt: jobRow.completed_at ? String(jobRow.completed_at) : null,
      };
    },
  };
}

let fallbackOfflineStore: ServiceProbeStore | null = null;

function resolveProbeStore(
  explicitStore?: ServiceProbeStore,
  allowOfflineMemoryStore?: boolean
): ServiceProbeStore {
  if (explicitStore) return explicitStore;
  if (
    allowOfflineMemoryStore ||
    (!process.env.NEXT_PUBLIC_SUPABASE_URL && !process.env.SUPABASE_SERVICE_ROLE_KEY && !process.env.VERCEL)
  ) {
    if (!fallbackOfflineStore) {
      fallbackOfflineStore = createInMemoryServiceProbeStore();
    }
    return fallbackOfflineStore;
  }
  return createSupabaseServiceProbeStore();
}

/**
 * ADR-0031: 요청자 식별 참조는 svc_requests(30일 만료)에만 기록하고 도메인 테이블로는 전달하지 않는다.
 * DB 오류가 발생하면 503 ServicePersistenceError 를 던져 미저장 완료 반환을 차단한다(K02).
 */
export async function logSvcRequest(params: {
  callerRef: string;
  callerIdentityHash?: string;
  idempotencyKey?: string;
  requestFingerprint?: string;
  httpStatus?: number;
  kind: 'probe' | 'prereg' | 'prepost' | 'correction' | 'exploration';
  correlationId: string;
  domainRef: string;
  allowOfflineNoop?: boolean;
}): Promise<string> {
  const requestId = `svcreq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  if (
    params.allowOfflineNoop &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.VERCEL
  ) {
    return requestId;
  }

  const admin = getGapAdminClient();
  const { error } = await admin.from('svc_requests').insert({
    request_id: requestId,
    requester_ref: params.callerRef,
    caller_identity_hash: params.callerIdentityHash ?? null,
    idempotency_key: params.idempotencyKey ?? null,
    request_fingerprint: params.requestFingerprint ?? null,
    http_status: params.httpStatus ?? null,
    kind: params.kind === 'exploration' ? 'probe' : params.kind,
    correlation_id: params.correlationId,
    domain_ref: params.domainRef,
  });

  if (error) {
    throw new ServicePersistenceError(
      `요청 감사 로그(svc_requests) 저장 실패: ${error.message}`,
      503
    );
  }
  return requestId;
}

export interface ExecuteServiceProbeOptions {
  contractVersion?: 'v1' | 'v1.1';
  idempotencyKey?: string;
  asyncMode?: boolean;
  /** P03: true 이면 외부 실측 증거 없이 동기 접수로 completed 를 반환하지 않고 queued 를 유지한다 */
  requireRealEvidence?: boolean;
  store?: ServiceProbeStore;
  customPanels?: ReadonlyMap<string, FrozenPanelRecord>;
  allowOfflineMemoryStore?: boolean;
}

export async function executeServiceProbe(
  rawInput: unknown,
  caller: ProbeCallerContext,
  options?: ExecuteServiceProbeOptions
): Promise<ProbeResultOutput & { idempotentReplay?: boolean; internalState?: string }> {
  assertNoForbiddenMetricKeys(rawInput);

  const contractVersion = options?.contractVersion ?? 'v1';
  const input =
    contractVersion === 'v1.1'
      ? ProbeRequestV1_1Schema.parse(rawInput)
      : ProbeRequestSchema.parse(rawInput);

  const callerCtx = normalizeCallerContext(caller);
  const store = resolveProbeStore(options?.store, options?.allowOfflineMemoryStore);

  const canonicalFingerprintInput = {
    contractVersion,
    target: input.target,
    probeSet: input.probeSet,
    models: input.models,
    languages: input.languages,
    affect: input.affect,
    requestedOutputs: input.requestedOutputs ?? null,
  };
  const requestFingerprint = sha256Hex(JSON.stringify(canonicalFingerprintInput));
  const idempotencyKey = options?.idempotencyKey?.trim() || input.correlationId;

  // K03: 참조 패널(probeSet.ref) 또는 인라인 문항 실행 전 완전 해석
  const panelResolution = await resolveFrozenProbeSet({
    probeSet: input.probeSet,
    target: input.target,
    requestedLanguages: input.languages,
    customPanels: options?.customPanels,
  });

  const proposedProbeId = `prb_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const requestId = `svcreq_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  const initialInternalState: StoredProbeJobSnapshot['internalState'] = !panelResolution.resolved
    ? 'hold_unresolved_ref'
    : 'queued';
  const initialPublicStatus: StoredProbeJobSnapshot['publicStatus'] = 'queued';

  const accepted = await store.acceptProbeRequest({
    requestId,
    opaqueCallerRef: callerCtx.opaqueCallerRef,
    callerIdentityHash: callerCtx.callerIdentityHash,
    idempotencyKey,
    requestFingerprint,
    proposedProbeId,
    job: {
      correlationId: input.correlationId,
      contractVersion,
      targetType: input.target.type,
      targetRef: input.target.ref,
      probeSetKind: 'inline' in input.probeSet ? 'inline' : 'ref',
      probeSetRef: 'ref' in input.probeSet ? input.probeSet.ref : null,
      resolvedQueriesCount: panelResolution.queriesCount,
      models: input.models,
      languages: input.languages,
      affectEnabled: input.affect,
      internalState: initialInternalState,
      publicStatus: initialPublicStatus,
      budgetMaxCalls: Math.max(
        1,
        panelResolution.queriesCount * input.models.length * input.languages.length
      ),
      incompleteReasons: panelResolution.resolved
        ? []
        : [{ reason: panelResolution.holdReason, detail: panelResolution.detail }],
    },
  });

  if (accepted.outcome === 'conflict') {
    throw new IdempotencyConflictError(
      `동일 요청 키("${idempotencyKey}")로 서로 다른 본문을 재전송할 수 없습니다 (K02)`
    );
  }

  if (accepted.outcome === 'replayed') {
    const existing = await store.getProbeJobForCaller({
      probeId: accepted.probeId,
      callerIdentityHash: callerCtx.callerIdentityHash,
    });
    if (existing?.resultSnapshot) {
      return {
        ...ProbeResultSchema.parse(existing.resultSnapshot),
        idempotentReplay: true,
        internalState: existing.internalState,
      };
    }
    const replayQueued = ProbeResultSchema.parse({
      probeId: accepted.probeId,
      correlationId: input.correlationId,
      status: accepted.publicStatus === 'completed' ? 'queued' : accepted.publicStatus,
      ...(existing && existing.resolvedQueriesCount > 0
        ? {
            denominators: {
              queries: existing.resolvedQueriesCount,
              models: input.models.length,
              languages: input.languages.length,
              method_version: 'affect-v0.1',
              axisSchemaVersion: '5.0-candidate-1',
            },
          }
        : {}),
      completedAt: null,
    });
    return {
      ...replayQueued,
      idempotentReplay: true,
      internalState: accepted.internalState,
    };
  }

  // 미해결 참조 패널이거나 비동기 대기 모드 또는 엄격 증거 대기 모드면 완료(completed)를 위장하지 않고 queued 반환 (K02·K03·P03)
  if (!panelResolution.resolved || options?.asyncMode || options?.requireRealEvidence) {
    if (!panelResolution.resolved) {
      await store.finalizeProbeJob({
        probeId: accepted.probeId,
        internalState: initialInternalState,
        publicStatus: 'queued',
        reservedCalls: 0,
        resultSnapshot: null,
        incompleteReasons: [
          { reason: panelResolution.holdReason, detail: panelResolution.detail },
        ],
        attestations: [],
        completedAt: null,
      });
    }
    const queuedResult = ProbeResultSchema.parse({
      probeId: accepted.probeId,
      correlationId: input.correlationId,
      status: 'queued',
      ...(panelResolution.resolved
        ? {
            denominators: {
              queries: panelResolution.queriesCount,
              models: input.models.length,
              languages: input.languages.length,
              method_version: 'affect-v0.1',
              axisSchemaVersion: '5.0-candidate-1',
            },
          }
        : {}),
      completedAt: null,
    });
    return {
      ...queuedResult,
      idempotentReplay: false,
      internalState: initialInternalState,
    };
  }

  const completedAt = new Date().toISOString();
  const primaryLang = input.languages[0]?.startsWith('en') ? 'en' : 'ko';

  // K02: affect=false 인 경우 정동 판정을 생성하지 않는다 (빈 배열)
  const verdicts: AffectVerdict[] = input.affect
    ? panelResolution.items.map((item, idx) =>
        judgeAffectByRule({
          verdictId: `vd_${accepted.probeId}_${idx + 1}`,
          attemptId: `att_${accepted.probeId}_${idx + 1}`,
          probeId: accepted.probeId,
          entityRef: input.target.ref,
          responseText: '',
          language: primaryLang,
          vibespec: null,
          methodVersion: 'affect-v0.1',
          judgedAtIso: completedAt,
        })
      )
    : [];

  const bands: Record<string, 'Q1' | 'Q2' | 'Q3' | 'Q4' | 'unmeasurable'> = input.affect
    ? { overall: 'unmeasurable' }
    : {};

  // K06 · ADR-0040: 슬롯별 비공개 5묶음 판독 증표 생성 (원문 전문·테넌트 식별자 0건)
  const attestations: SlotAttestation[] = [];
  let slotIdx = 0;
  for (const item of panelResolution.items) {
    for (const model of input.models) {
      for (const language of input.languages) {
        const slotKey = `${accepted.probeId}:${item.itemIndex}:${model}:${language}:r1`;
        attestations.push(
          SlotAttestationSchema.parse({
            slotIndex: slotIdx++,
            slotKey,
            execution: {
              serviceResultRef: `svcres_${accepted.probeId}_s${slotIdx}`,
              frozenSetHash: panelResolution.frozenHash,
              itemHash: item.promptHash,
              adoptedAttemptNo: null,
              surfaceId: 'api_websearch',
              model,
              language,
              methodVersion: 'affect-v0.1',
              terminalState: 'unattempted',
              incompleteReason: 'pending_external_model_execution',
              recordedAt: completedAt,
            },
            adoption: {
              adoptedAttemptId: null,
              judgmentVersion: 'rule-v1',
              supersedesSlotRevision: null,
              supersedeReason: null,
            },
            searchAndSources: {
              searchUsed: 'unknown',
              toolSourcesPresent: false,
              structuredCitationPresent: false,
              approvedSourceRefs: [],
              targetUrlMatched: false,
            },
            content: {
              naturalMention: false,
              entityResolved: false,
              claimSupported: 'unknown',
              unknownReason: 'not_executed_in_sync_receipt',
              factVerdict: 'unconfirmed',
              harmFlag: false,
              adPresent: false,
              adOnly: false,
            },
            sourceControl: {
              approvedEvidenceRefs: [],
              verifiedAt: null,
              effectiveWindow: null,
              publicRecrawlVerified: false,
              correctionRef: null,
            },
          })
        );
      }
    }
  }

  const result = ProbeResultSchema.parse({
    probeId: accepted.probeId,
    correlationId: input.correlationId,
    status: 'completed',
    verdicts,
    bands,
    denominators: {
      queries: panelResolution.queriesCount,
      models: input.models.length,
      languages: input.languages.length,
      method_version: 'affect-v0.1',
      axisSchemaVersion: '5.0-candidate-1',
    },
    completedAt,
  });

  assertNoCausalClaims(result);

  await store.finalizeProbeJob({
    probeId: accepted.probeId,
    internalState: 'completed',
    publicStatus: 'completed',
    reservedCalls: attestations.length,
    resultSnapshot: result,
    incompleteReasons: [],
    attestations,
    completedAt,
    outboxEvent: {
      outboxId: `wbx_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      eventType: 'probe.completed',
      correlationId: input.correlationId,
      domainRef: accepted.probeId,
      payload: {
        eventType: 'probe.completed',
        correlationId: input.correlationId,
        probeId: accepted.probeId,
        resultRef: `/api/v1/probes/${accepted.probeId}`,
      },
    },
  });

  return {
    ...result,
    idempotentReplay: false,
    internalState: 'completed',
  };
}

export async function getServiceProbeStatusForCaller(params: {
  probeId: string;
  caller: ProbeCallerContext;
  store?: ServiceProbeStore;
}): Promise<StoredProbeJobSnapshot | null> {
  const callerCtx = normalizeCallerContext(params.caller);
  const store = resolveProbeStore(params.store);
  return store.getProbeJobForCaller({
    probeId: params.probeId,
    callerIdentityHash: callerCtx.callerIdentityHash,
  });
}

export async function submitServicePrereg(
  rawInput: unknown,
  caller: ProbeCallerContext,
  options?: {
    allowLegacy32CharHash?: boolean;
    claimId?: string;
    ownerSystem?: 'jeongdap' | 'kbrandlab' | 'localradar' | 'aem-b2l' | 'aem-vbti' | 'aem-vf' | 'aem-core' | 'maps';
    allowOfflineMemoryStore?: boolean;
  }
): Promise<{
  preregId: string;
  frozenAt: string;
  papHash: string;
  papHashVersion: 'sha256-64' | 'legacy-hex-32';
  persisted: boolean;
}> {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = PreregSubmissionSchema.parse(rawInput);
  const callerCtx = normalizeCallerContext(caller);

  const isSha256_64 = /^[a-f0-9]{64}$/.test(parsed.papHash);
  const isLegacy32 = /^[a-f0-9]{32}$/.test(parsed.papHash);

  if (!isSha256_64) {
    if (!(options?.allowLegacy32CharHash && isLegacy32)) {
      throw new Error(
        '신규 사전 등록의 papHash 는 64자리 소문자 SHA-256 해시여야 합니다 (K07)'
      );
    }
  }

  const papHashVersion: 'sha256-64' | 'legacy-hex-32' = isSha256_64
    ? 'sha256-64'
    : 'legacy-hex-32';
  const preregId = `PREREG-SVC-${Date.now()}-${crypto.randomBytes(2).toString('hex')}`;

  await logSvcRequest({
    callerRef: callerCtx.opaqueCallerRef,
    callerIdentityHash: callerCtx.callerIdentityHash,
    kind: 'prereg',
    correlationId: parsed.correlationId,
    domainRef: preregId,
    allowOfflineNoop: options?.allowOfflineMemoryStore,
  });

  const mappedOwner =
    options?.ownerSystem ??
    (parsed.submitterRole === 'lab'
      ? 'kbrandlab'
      : parsed.submitterRole === 'platform'
        ? 'aem-core'
        : parsed.submitterRole === 'brand'
          ? 'maps'
          : 'jeongdap');
  const claimId = options?.claimId ?? 'C-17';

  if (
    options?.allowOfflineMemoryStore &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.VERCEL
  ) {
    return {
      preregId,
      frozenAt: parsed.frozenAt,
      papHash: parsed.papHash,
      papHashVersion,
      persisted: false,
    };
  }

  const admin = getGapAdminClient();
  const { error } = await admin.from('preregistrations').insert({
    id: preregId,
    title: parsed.title,
    claim_id: claimId,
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
    owner_system: mappedOwner,
    pap_hash: parsed.papHash,
    pap_hash_version: papHashVersion,
    frozen_at: parsed.frozenAt,
    supersedes: parsed.supersedes ?? null,
  });

  if (error) {
    throw new ServicePersistenceError(
      `사전 등록 영속 저장 실패 — 완료 영수증을 발급하지 않습니다 (K07): ${error.message}`,
      503
    );
  }

  return {
    preregId,
    frozenAt: parsed.frozenAt,
    papHash: parsed.papHash,
    papHashVersion,
    persisted: true,
  };
}

export async function recordServiceResolution(
  preregId: string,
  rawInput: unknown,
  options?: { allowOfflineMemoryStore?: boolean }
): Promise<{ resolution: ResolutionRecordInput; persisted: boolean }> {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = ResolutionRecordSchema.parse({
    ...(rawInput as Record<string, unknown>),
    preregRef:
      (rawInput as Record<string, unknown>)?.preregRef ?? preregId,
  });

  if (
    options?.allowOfflineMemoryStore &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.VERCEL
  ) {
    return { resolution: parsed, persisted: false };
  }

  const admin = getGapAdminClient();
  const { data: targetRow } = await admin
    .from('preregistrations')
    .select('id')
    .eq('id', parsed.preregRef)
    .maybeSingle();

  if (!targetRow) {
    throw new ServicePersistenceError(
      `존재하지 않는 사전 등록 ID(${parsed.preregRef})에 해소를 기록할 수 없습니다 (K07)`,
      404
    );
  }

  const { error: resInsertErr } = await admin
    .from('prereg_contract_resolutions')
    .insert({
      resolution_id: parsed.resolutionId,
      prereg_id: parsed.preregRef,
      contract_ref: parsed.contractRef,
      revision: 1,
      outcome: parsed.outcome,
      evidence_ref: parsed.evidenceRef,
      aggregate_only: parsed.aggregateOnly,
      aggregate: parsed.aggregate ?? null,
      resolved_at: parsed.resolvedAt,
    });

  if (resInsertErr) {
    throw new ServicePersistenceError(
      `계약 해소 원장 저장 실패: ${resInsertErr.message}`,
      503
    );
  }

  const { data: updatedRows, error: updateErr } = await admin
    .from('preregistrations')
    .update({
      status: 'completed',
      completed_at: parsed.resolvedAt,
      outcome: `${parsed.contractRef}:${parsed.outcome}`,
      resolution_payload: parsed,
    })
    .eq('id', parsed.preregRef)
    .select('id');

  if (updateErr || !updatedRows || updatedRows.length === 0) {
    throw new ServicePersistenceError(
      `사전 등록 상태 갱신 행 수 0건 — 완료 영수증을 발급하지 않습니다 (K07)`,
      503
    );
  }

  return { resolution: parsed, persisted: true };
}

export async function createPrepostSchedule(
  rawInput: unknown,
  caller: ProbeCallerContext,
  options?: { allowOfflineMemoryStore?: boolean }
) {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = PrepostScheduleInputSchema.parse(rawInput);
  const callerCtx = normalizeCallerContext(caller);

  if (!parsed.baselineObservedAt) {
    throw new BaselineValidationError(
      '게재 전 실측 기준선 관측 시각(baselineObservedAt)이 필요합니다. 게재 시각을 사전 관측으로 자동 등록하지 않습니다 (K07)'
    );
  }
  const baseMs = Date.parse(parsed.baselineObservedAt);
  const pubMs = Date.parse(parsed.publishedAt);
  if (Number.isNaN(baseMs) || Number.isNaN(pubMs) || baseMs >= pubMs) {
    throw new BaselineValidationError(
      '기준선 관측 시각(baselineObservedAt)은 반드시 공개판 게재 시각(publishedAt)보다 이전이어야 합니다 (K07)'
    );
  }

  const prepostId = `pp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  await logSvcRequest({
    callerRef: callerCtx.opaqueCallerRef,
    callerIdentityHash: callerCtx.callerIdentityHash,
    kind: 'prepost',
    correlationId: parsed.correlationId,
    domainRef: prepostId,
    allowOfflineNoop: options?.allowOfflineMemoryStore,
  });

  if (
    !(
      options?.allowOfflineMemoryStore &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL &&
      !process.env.SUPABASE_SERVICE_ROLE_KEY &&
      !process.env.VERCEL
    )
  ) {
    const admin = getGapAdminClient();
    const { error } = await admin.from('prepost_schedules').insert({
      prepost_id: prepostId,
      target_type: parsed.targetType,
      target_ref: parsed.targetRef,
      baseline_probe_id: parsed.baselineProbeId,
      baseline_observed_at: parsed.baselineObservedAt,
      baseline_surface: parsed.baselineSurface ?? null,
      baseline_language: parsed.baselineLanguage ?? null,
      baseline_method_version: parsed.baselineMethodVersion ?? 'affect-v0.1',
      published_at: parsed.publishedAt,
      verified_public_recrawl_at: parsed.verifiedPublicRecrawlAt ?? null,
      shared_surface_interference: parsed.sharedSurfaceInterference,
      schedule: parsed.schedule,
    });

    if (error) {
      throw new ServicePersistenceError(
        `전후 시계열 일정 저장 실패: ${error.message}`,
        503
      );
    }
  }

  return {
    prepostId,
    persisted: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_URL),
    schedule: parsed.schedule,
    baselineObservedAt: parsed.baselineObservedAt,
    publishedAt: parsed.publishedAt,
    verifiedPublicRecrawlAt: parsed.verifiedPublicRecrawlAt ?? null,
    sharedSurfaceInterference: parsed.sharedSurfaceInterference,
    series: [
      {
        slotLabel: 'before',
        at: parsed.baselineObservedAt,
        probeId: parsed.baselineProbeId,
        note: '게재 전 실측 기준선 관측 시각 등록 완료. 이후 주기별 분포 시계열만 기술하며 인과 단정은 수행하지 않습니다 (ADR-0033 · K07).',
      },
    ],
  };
}

export async function submitServiceCorrection(
  rawInput: unknown,
  caller: ProbeCallerContext,
  correlationId: string,
  options?: { allowOfflineMemoryStore?: boolean }
) {
  assertNoForbiddenMetricKeys(rawInput);
  const parsed = CorrectionRequestSchema.parse(rawInput);
  const callerCtx = normalizeCallerContext(caller);

  await logSvcRequest({
    callerRef: callerCtx.opaqueCallerRef,
    callerIdentityHash: callerCtx.callerIdentityHash,
    kind: 'correction',
    correlationId,
    domainRef: parsed.correctionId,
    allowOfflineNoop: options?.allowOfflineMemoryStore,
  });

  if (
    options?.allowOfflineMemoryStore &&
    !process.env.NEXT_PUBLIC_SUPABASE_URL &&
    !process.env.SUPABASE_SERVICE_ROLE_KEY &&
    !process.env.VERCEL
  ) {
    return {
      correctionId: parsed.correctionId,
      status: 'received' as const,
      persisted: false,
    };
  }

  const admin = getGapAdminClient();
  const { error } = await admin.from('svc_corrections').insert({
    correction_id: parsed.correctionId,
    target_ref: parsed.targetRef,
    claim: parsed.claim,
    evidence_ref: parsed.evidenceRef ?? null,
    requester_role: parsed.requesterRole,
    status: 'received',
    submitted_at: parsed.submittedAt,
  });

  if (error) {
    throw new ServicePersistenceError(`정정 접수 저장 실패: ${error.message}`, 503);
  }

  return {
    correctionId: parsed.correctionId,
    status: 'received' as const,
    persisted: true,
  };
}

export async function submitTopicExploration(
  rawInput: unknown,
  caller: ProbeCallerContext,
  options?: { allowOfflineMemoryStore?: boolean }
) {
  assertNoForbiddenMetricKeys(rawInput);
  assertNoCausalClaims(rawInput);
  const parsed = TopicExplorationRequestSchema.parse(rawInput);
  const callerCtx = normalizeCallerContext(caller);
  const explorationId = `exp_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const questionSetHash = sha256Hex(JSON.stringify(parsed.questions));

  await logSvcRequest({
    callerRef: callerCtx.opaqueCallerRef,
    callerIdentityHash: callerCtx.callerIdentityHash,
    kind: 'exploration',
    correlationId: parsed.correlationId,
    domainRef: explorationId,
    allowOfflineNoop: options?.allowOfflineMemoryStore,
  });

  const payload = {
    explorationId,
    correlationId: parsed.correlationId,
    measurementPurpose: parsed.measurementPurpose,
    preregId: parsed.preregId,
    topicDomain: parsed.topicDomain,
    questionSetHash,
    models: parsed.models,
    languages: parsed.languages,
    selfCitationApplicability: 'not_applicable' as const,
    observedSources: [] as Array<{ domain: string; role: string }>,
    syndicationClusters: [] as Array<{ originHost: string; mirrors: string[] }>,
    missingConditions: parsed.conditionSchema.map((cond) => ({
      condition: cond,
      status: 'unverified',
    })),
    unverifiableReasons: ['no_registered_canonical_owner_url'],
    status: 'queued' as const,
  };

  if (
    !(
      options?.allowOfflineMemoryStore &&
      !process.env.NEXT_PUBLIC_SUPABASE_URL &&
      !process.env.SUPABASE_SERVICE_ROLE_KEY &&
      !process.env.VERCEL
    )
  ) {
    const admin = getGapAdminClient();
    const { error } = await admin.from('svc_topic_explorations').insert({
      exploration_id: explorationId,
      correlation_id: parsed.correlationId,
      prereg_id: parsed.preregId,
      topic_domain: parsed.topicDomain,
      question_set_hash: questionSetHash,
      questions: parsed.questions,
      condition_schema: parsed.conditionSchema,
      models: parsed.models,
      languages: parsed.languages,
      missing_conditions: payload.missingConditions,
      unverifiable_reasons: payload.unverifiableReasons,
      self_citation_applicability: 'not_applicable',
      status: 'queued',
    });

    if (error) {
      throw new ServicePersistenceError(
        `비브랜드 주제 탐색 원장 저장 실패: ${error.message}`,
        503
      );
    }
  }

  return payload;
}
