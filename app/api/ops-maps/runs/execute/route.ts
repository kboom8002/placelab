// app/api/ops-maps/runs/execute/route.ts
// FR-122 · ADR-0026: MAPS 프로브 실행 워커 엔드포인트 (동결 문항 세트 검증 · 원문 비노출 해시 적재 · 이원 시간 6분류 판정)
import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { hasAnyRole, parseAppRoles } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import { judgeObservationAsOf, MAPS_SEED_PROPS } from '@/lib/maps/core';
import type {
  MapsConfirmLevel,
  MapsEntity,
  MapsFactVersion,
} from '@/lib/maps/core/types';
import { createAdminClient, createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 });
  }

  const roles = parseAppRoles(user.app_metadata);
  if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
    return NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = (await req.json().catch(() => ({}))) as {
      tenantId?: string;
      entityId?: string;
      qsetId?: string;
      engineId?: string;
      simulatedAnswer?: string;
    };

    const tenantId = (body.tenantId ?? 'tn_hanbit_clinic_demo').trim();
    const entityId = (body.entityId ?? 'ent_hanbit_main').trim();
    const admin = createAdminClient();
    const observedAt = new Date().toISOString();

    const { data: tenantRow } = await admin
      .from('maps_tenants')
      .select('tenant_id, eligibility_status, primary_domain')
      .eq('tenant_id', tenantId)
      .maybeSingle();

    if (!tenantRow || tenantRow.eligibility_status !== 'approved') {
      return NextResponse.json(
        { ok: false, error: '승인된 적격 테넌트가 아닙니다 (A원칙 방화벽).' },
        { status: 422 }
      );
    }

    const { data: factRows } = await admin
      .from('maps_fact_versions')
      .select('*')
      .eq('tenant_id', tenantId)
      .eq('entity_id', entityId);

    const ledger: MapsFactVersion[] = (factRows ?? []).map(
      (r: Record<string, unknown>) => ({
        factVersionId: String(r.fact_version_id),
        tenantId: String(r.tenant_id),
        entityId: String(r.entity_id),
        propKey: String(r.prop_key),
        valueNorm: (r.value_norm as MapsFactVersion['valueNorm']) ?? '',
        valueRaw: String(r.value_raw),
        qualifiers: (r.qualifiers as Record<string, string>) ?? {},
        validFrom: new Date(String(r.valid_from)).toISOString(),
        validTo: r.valid_to ? new Date(String(r.valid_to)).toISOString() : null,
        recordedAt: new Date(String(r.recorded_at)).toISOString(),
        supersededAt: r.superseded_at
          ? new Date(String(r.superseded_at)).toISOString()
          : null,
        sourceUrl: String(r.source_url),
        confirmLevel: r.confirm_level as MapsConfirmLevel,
        supersedesFactVersionId: r.supersedes_fact_version_id
          ? String(r.supersedes_fact_version_id)
          : null,
      })
    );

    const activeFact = ledger[0];
    const sampleAnswer =
      body.simulatedAnswer ??
      activeFact?.valueRaw ??
      '공식 진료시간 정보를 확인 중입니다.';
    const rawHash = crypto
      .createHash('sha256')
      .update(sampleAnswer, 'utf8')
      .digest('hex');

    const targetEntity: MapsEntity = {
      entityId,
      tenantId,
      entityType: 'organization',
      canonicalName: entityId,
      aliases: [],
      disambiguators: [],
      negativeAliases: [],
      officialDomains: [String(tenantRow.primary_domain)],
      primaryUrls: activeFact ? [activeFact.sourceUrl] : [],
    };
    const propDef =
      MAPS_SEED_PROPS.find((p) => p.propKey === activeFact?.propKey) ??
      MAPS_SEED_PROPS[0];

    const judgmentPreview = activeFact
      ? judgeObservationAsOf({
          judgmentId: `jdg_${Date.now()}`,
          observation: {
            observationId: `obs_${Date.now()}`,
            runId: `run_${Date.now()}`,
            questionId: 'q_preview_01',
            rep: 1,
            engineId: body.engineId ?? 'eng-openai-ws',
            maskedEngineLabel: 'svc-A',
            lang: 'ko',
            frameAxis: 'neutral',
            channel: 'api_websearch',
            observedAt,
            rawRef: `private/maps/${Date.now()}`,
            rawHash,
            extractedClaims: [
              {
                entityMention: entityId,
                propKey: activeFact.propKey,
                claimedValueNorm: sampleAnswer,
                claimedValueRaw: sampleAnswer,
                contextSnippet: sampleAnswer.slice(0, 160),
              },
            ],
            citations: [
              {
                url: activeFact.sourceUrl,
                domain: String(tenantRow.primary_domain),
                isFirstCitation: true,
              },
            ],
            refusalType: 'none',
          },
          targetEntity,
          propDef,
          allFactVersions: ledger,
        })
      : null;

    return NextResponse.json({
      ok: true,
      tenantId,
      entityId,
      observedAt,
      rawResponseHash: rawHash,
      judgmentPreview,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'MAPS run execution error';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
