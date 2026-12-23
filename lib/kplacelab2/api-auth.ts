// lib/kplacelab2/api-auth.ts
// KPlaceLab 2.0 API 인증·권한·워크스페이스 테넌트 추출기 (Fail-Closed)

import type { NextRequest } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { parseAppRoles, hasAnyRole, type AppRole, OPS_ROLES } from '@/lib/auth/roles';

export interface Kpl2ActorContext {
  userId: string;
  workspaceId: string;
  roles: AppRole[];
  isOps: boolean;
}

export class ApiAuthError extends Error {
  readonly statusCode: 401 | 403 | 503;

  constructor(statusCode: 401 | 403 | 503, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.name = 'ApiAuthError';
  }
}

/**
 * 프로덕션에서는 Supabase 세션(app_metadata)에서만 역할·워크스페이스를 읽는다.
 * 테스트 하네스에서만 testContext 주입을 허용한다.
 */
export async function resolveKpl2Actor(
  req: NextRequest,
  requiredRoles: readonly AppRole[],
  testContext?: Kpl2ActorContext | null
): Promise<Kpl2ActorContext> {
  if (testContext && process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'production') {
    if (!hasAnyRole(testContext.roles, requiredRoles)) {
      throw new ApiAuthError(403, '요청한 작업에 필요한 역할 권한이 없습니다');
    }
    return testContext;
  }

  // 개발 환경에서 로컬 오프라인 워크벤치 검증용 컨텍스트 헤더는 NODE_ENV !== 'production' + VERCEL !== '1' 일 때만 비활성/명시적 테스트 모드 처리
  let user: { id: string; app_metadata?: Record<string, unknown> } | null = null;
  try {
    const supabase = createClient();
    const { data } = await supabase.auth.getUser();
    user = data.user ? { id: data.user.id, app_metadata: data.user.app_metadata } : null;
  } catch {
    throw new ApiAuthError(503, '인증 원장에 연결할 수 없습니다 (fail-closed)');
  }

  if (!user) {
    throw new ApiAuthError(401, '로그인이 필요합니다 (세션 없음 또는 만료)');
  }

  const roles = parseAppRoles(user.app_metadata);
  if (!hasAnyRole(roles, requiredRoles)) {
    throw new ApiAuthError(403, '요청한 작업에 필요한 역할 권한이 없습니다');
  }

  const workspaceId =
    typeof user.app_metadata?.workspace_id === 'string' && user.app_metadata.workspace_id.trim()
      ? user.app_metadata.workspace_id.trim()
      : 'ws-default';

  return {
    userId: user.id,
    workspaceId,
    roles,
    isOps: hasAnyRole(roles, OPS_ROLES),
  };
}
