// app/api/workspace/artifacts/route.ts
// 고객사 워크스페이스 P2·P4 처방 실행물 생성, 개입 기록 및 배포 확인 API
// 출처: spec/05_PRESCRIPTION_ARTIFACTS.md, AWP04
// 불변식: ARAY-INV-06 (정본 밖 숫자 0), ARAY-INV-08 (결제 비참조), WP00 F-3 (구성원 확인)

import { NextRequest, NextResponse } from 'next/server';
import {
  ArtifactValidationError,
  generateP2RobotsArtifact,
  generateP4FactsArtifact,
  type ArtifactLedgerFact,
} from '@/lib/maps/signals/artifacts';
import type { RobotsClassVerdict } from '@/lib/maps/signals/contract';
import {
  assertTenantWriteMember,
  markDeployed,
  recordIntervention,
  SignalForbiddenError,
  verifyDeployment,
} from '@/lib/maps/signals/repository';
import { hasAnyRole, OPS_ROLES, parseAppRoles } from '@/lib/auth/roles';
import { OPS_WRITE_ROLES } from '@/lib/auth/route-policy';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

export async function POST(req: NextRequest) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json(
      { ok: false, error: 'Unauthorized' },
      { status: 401 }
    );
  }

  try {
    const body = (await req.json()) as {
      action?: 'generate_p2' | 'generate_p4' | 'mark_deployed' | 'verify_deployment';
      tenantId?: string;
      gapTaskId?: string;
      entityId?: string;
      entityName?: string;
      targetUrl?: string;
      host?: string;
      currentRobotsTxt?: string | null;
      robotsSearchIndexVerdict?: RobotsClassVerdict;
      sitemapUrl?: string | null;
      hasCapturedOverrideNote?: boolean;
      facts?: ArtifactLedgerFact[];
      interventionId?: string;
      baselineMethodVersion?: string | null;
      targetFactVersionIds?: string[];
    };

    const tenantId = (body.tenantId ?? '').trim();
    if (!tenantId) {
      return NextResponse.json(
        { ok: false, error: 'tenantId 가 필요합니다.' },
        { status: 400 }
      );
    }

    const roles = parseAppRoles(user.app_metadata);
    if (!hasAnyRole(roles, OPS_WRITE_ROLES)) {
      if (hasAnyRole(roles, OPS_ROLES)) {
        return NextResponse.json(
          { ok: false, error: '읽기 전용 역할은 실행물을 생성하거나 배포 상태를 변경할 수 없습니다.' },
          { status: 403 }
        );
      }
      await assertTenantWriteMember(tenantId, user.id);
    }

    if (body.action === 'generate_p2') {
      const artifact = generateP2RobotsArtifact({
        host: body.host ?? 'example.com',
        currentRobotsTxt: body.currentRobotsTxt ?? null,
        robotsSearchIndexVerdict:
          body.robotsSearchIndexVerdict ?? 'blocked_selective',
        sitemapUrl: body.sitemapUrl ?? null,
        hasCapturedOverrideNote: body.hasCapturedOverrideNote,
      });

      const recorded =
        body.gapTaskId && body.targetUrl
          ? await recordIntervention({
              tenantId,
              userId: user.id,
              gapTaskId: body.gapTaskId,
              actionType: artifact.actionType,
              targetUrl: body.targetUrl,
              artifactHash: artifact.artifactHash,
              createdBy: user.email ?? user.id,
            })
          : null;

      return NextResponse.json({
        ok: true,
        artifact,
        interventionId: recorded?.interventionId ?? null,
      });
    }

    if (body.action === 'generate_p4') {
      const artifact = generateP4FactsArtifact({
        entityName: body.entityName ?? '',
        facts: body.facts ?? [],
      });

      const recorded =
        body.gapTaskId && body.targetUrl
          ? await recordIntervention({
              tenantId,
              userId: user.id,
              gapTaskId: body.gapTaskId,
              actionType: artifact.actionType,
              targetUrl: body.targetUrl,
              artifactHash: artifact.artifactHash,
              createdBy: user.email ?? user.id,
            })
          : null;

      return NextResponse.json({
        ok: true,
        artifact,
        interventionId: recorded?.interventionId ?? null,
      });
    }

    if (body.action === 'mark_deployed') {
      if (!body.gapTaskId || !body.entityId || !body.targetUrl) {
        return NextResponse.json(
          { ok: false, error: 'gapTaskId, entityId, targetUrl 이 필요합니다.' },
          { status: 400 }
        );
      }
      const queued = await markDeployed({
        tenantId,
        userId: user.id,
        gapTaskId: body.gapTaskId,
        entityId: body.entityId,
        targetUrl: body.targetUrl,
      });
      return NextResponse.json({
        ok: true,
        status: 'deployed_waiting_remeasure',
        jobId: queued.jobId,
      });
    }

    if (body.action === 'verify_deployment') {
      if (!body.interventionId) {
        return NextResponse.json(
          { ok: false, error: 'interventionId 가 필요합니다.' },
          { status: 400 }
        );
      }
      const result = await verifyDeployment({
        tenantId,
        userId: user.id,
        interventionId: body.interventionId,
        baselineMethodVersion: body.baselineMethodVersion ?? null,
        targetFactVersionIds: body.targetFactVersionIds,
      });
      return NextResponse.json({ ok: true, ...result });
    }

    return NextResponse.json(
      { ok: false, error: '지원하지 않는 action 입니다.' },
      { status: 400 }
    );
  } catch (err) {
    if (err instanceof SignalForbiddenError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: 403 }
      );
    }
    if (err instanceof ArtifactValidationError) {
      return NextResponse.json(
        { ok: false, code: err.code, error: err.message },
        { status: 422 }
      );
    }
    const message = err instanceof Error ? err.message : '실행물 처리 오류';
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
