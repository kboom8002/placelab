// lib/fan-prior/route-handlers.ts
// FPWP01 운영 전용 HTTP API 핸들러 (OPS_WRITE_ROLES + 기능 플래그 기본 OFF + Fail-Closed)
// - Next.js route.ts는 HTTP 메서드만 export해야 하므로 핸들러를 lib/fan-prior/에 분리한다.
// - 공공 측정 층(public.*)과 완전히 분리된다.

import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, parseAppRoles, type AppRole } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import { OriginIsolationError } from '@/lib/kplacelab2/origin-guard';
import { createClient } from '@/lib/supabase/server';
import {
  assertLegacyQuestionPathWritable,
  getQuestionBankCutoverConfig,
  listLegacyReadOnlyQuestions,
} from '@/lib/kplacelab2/rankings/question-bank-cutover';
import { LegacyQuestionPathReadOnlyError } from '@/lib/kplacelab2/rankings/types';
import {
  buildPerceptionProfilesFromKStar,
  buildQuestionAiPerceptionBundle,
  createSupabaseQuestionBankStore,
  exportQuestionBankForBundle,
  FanPriorFeatureDisabledError,
  FanPriorFirewallError,
  FanPriorValidationError,
  isFanPriorDmomentIngestEnabled,
  isFanPriorExportEnabled,
  validateAndIngestDmomentQuestions,
  type FanQuestionBankStore,
  type KStarObservationInput,
  type MeasurementConditionV01,
  type StarEntityGovernanceMeta,
} from './index';

export interface FanPriorHandlerDeps {
  rolesOverride?: readonly AppRole[];
  store?: FanQuestionBankStore;
  ingestEnabled?: boolean;
  exportEnabled?: boolean;
  legacyReadOnlyOverride?: boolean;
  cutoverDateOverride?: string | null;
  nowIsoOverride?: string;
}

async function resolveOpsWriteRoles(deps?: FanPriorHandlerDeps): Promise<
  { ok: true } | { ok: false; response: NextResponse }
> {
  if (deps?.rolesOverride && process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production') {
    if (!hasAnyRole([...deps.rolesOverride], OPS_WRITE_ROLES)) {
      return {
        ok: false,
        response: NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 }),
      };
    }
    return { ok: true };
  }

  try {
    const supabase = createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return {
        ok: false,
        response: NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      };
    }
    const roles = parseAppRoles(user.app_metadata);
    if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
      return {
        ok: false,
        response: NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 }),
      };
    }
    return { ok: true };
  } catch {
    return {
      ok: false,
      response: NextResponse.json({ ok: false, error: 'Auth unavailable (fail-closed)' }, { status: 503 }),
    };
  }
}

function mapFanPriorError(err: unknown): NextResponse {
  if (err instanceof LegacyQuestionPathReadOnlyError) {
    return NextResponse.json(
      { ok: false, code: err.code, reason: err.reason, error: err.message },
      { status: err.statusCode }
    );
  }
  if (err instanceof FanPriorFeatureDisabledError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: 503 });
  }
  if (err instanceof FanPriorFirewallError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof FanPriorValidationError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: err.statusCode });
  }
  if (err instanceof OriginIsolationError) {
    return NextResponse.json({ ok: false, code: err.code, error: err.message }, { status: 403 });
  }
  const msg = err instanceof Error ? err.message : 'fan-prior request failed';
  return NextResponse.json({ ok: false, error: msg }, { status: 422 });
}

export async function handleFanPriorQuestionsIngestGet(
  _req: NextRequest,
  deps?: FanPriorHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsWriteRoles(deps);
  if (!auth.ok) return auth.response;

  try {
    const store = deps?.store ?? createSupabaseQuestionBankStore();
    const rows = await store.listAll();
    const cutoverConfig = getQuestionBankCutoverConfig({
      legacyReadOnly: deps?.legacyReadOnlyOverride ?? true,
      cutoverDate: deps?.cutoverDateOverride,
    });
    return NextResponse.json(
      {
        ok: true,
        readOnly: true,
        cutoverConfig,
        items: listLegacyReadOnlyQuestions(rows),
      },
      { status: 200 }
    );
  } catch (err) {
    return mapFanPriorError(err);
  }
}

export async function handleFanPriorQuestionsIngestPost(
  req: NextRequest,
  deps?: FanPriorHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsWriteRoles(deps);
  if (!auth.ok) return auth.response;

  try {
    const ingestEnabled = isFanPriorDmomentIngestEnabled(deps?.ingestEnabled);
    if (!ingestEnabled) {
      throw new FanPriorFeatureDisabledError('fan_prior_dmoment_ingest_enabled');
    }

    // KRWP06: 읽기 전용 모드 또는 설정된 전환일 도달 시 쓰기 차단 (410)
    const cutoverConfig = getQuestionBankCutoverConfig({
      legacyReadOnly: deps?.legacyReadOnlyOverride,
      cutoverDate: deps?.cutoverDateOverride,
    });
    assertLegacyQuestionPathWritable({
      config: cutoverConfig,
      nowIso: deps?.nowIsoOverride ?? new Date().toISOString(),
    });

    const body = await req.json();
    const store = deps?.store ?? createSupabaseQuestionBankStore();
    const result = await validateAndIngestDmomentQuestions(body, store, {
      featureEnabled: true,
    });
    return NextResponse.json(
      { ok: true, ...result },
      { status: result.idempotentReplay ? 200 : 201 }
    );
  } catch (err) {
    return mapFanPriorError(err);
  }
}

export async function handleFanPriorBundlePost(
  req: NextRequest,
  deps?: FanPriorHandlerDeps
): Promise<NextResponse> {
  const auth = await resolveOpsWriteRoles(deps);
  if (!auth.ok) return auth.response;

  try {
    const exportEnabled = isFanPriorExportEnabled(deps?.exportEnabled);
    if (!exportEnabled) {
      throw new FanPriorFeatureDisabledError('fan_prior_export_enabled');
    }

    const body = (await req.json()) as {
      bundleId?: string;
      projectId?: string;
      objectVersion?: number;
      occurredFrom?: string;
      occurredTo?: string;
      availableAt?: string;
      observations?: KStarObservationInput[];
      entityGovernance?: Record<string, StarEntityGovernanceMeta>;
      measurementCondition?: MeasurementConditionV01 | null;
    };

    const observations = Array.isArray(body.observations) ? body.observations : [];
    const { profiles, excluded } = buildPerceptionProfilesFromKStar(
      observations,
      body.entityGovernance ?? {}
    );

    const store = deps?.store ?? createSupabaseQuestionBankStore();
    const bankRows = await store.listAll();
    const questions = exportQuestionBankForBundle(bankRows);

    const firstObsCond = observations[0]?.measurementCondition;
    const measurementCondition: MeasurementConditionV01 | null =
      body.measurementCondition !== undefined
        ? body.measurementCondition
        : firstObsCond
          ? {
              model: firstObsCond.model,
              model_family: firstObsCond.modelFamily,
              language: firstObsCond.language,
              prompt_version: firstObsCond.promptVersion,
              search_enabled: firstObsCond.searchEnabled,
              observed_at: firstObsCond.observedAt,
            }
          : null;

    const bundle = buildQuestionAiPerceptionBundle({
      bundleId: String(body.bundleId ?? ''),
      projectId: String(body.projectId ?? 'dmoment-persona-loop'),
      objectVersion: Number(body.objectVersion ?? 1),
      occurredFrom: String(body.occurredFrom ?? ''),
      occurredTo: String(body.occurredTo ?? ''),
      availableAt: String(body.availableAt ?? ''),
      measurementCondition,
      questions,
      perceptionProfiles: profiles,
      featureEnabled: true,
    });

    return NextResponse.json(
      {
        ok: true,
        bundle,
        payloadSha256: bundle.header.payload_sha256,
        excludedProfilesCount: excluded.length,
      },
      { status: 200 }
    );
  } catch (err) {
    return mapFanPriorError(err);
  }
}
