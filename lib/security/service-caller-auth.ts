// lib/security/service-caller-auth.ts
// FR-125 · ADR-0039 · K01:
// 외부 gap-service (/api/v1/*) 서비스 신원 인증(Authorization)과 비식별 요청자 참조(x-caller-ref) 분리
// - 인증 비밀키와 업무 로그용 callerRef 를 엄격히 분리한다.
// - x-caller-ref 에 비밀키 패턴이나 테넌트/상품 내부 식별자가 실리면 즉시 거절한다.

import crypto from 'crypto';
import type { NextRequest } from 'next/server';

export class ServiceAuthError extends Error {
  constructor(
    message: string,
    public readonly statusCode: 400 | 401 | 403 | 503,
    public readonly code: string
  ) {
    super(message);
    this.name = 'ServiceAuthError';
  }
}

export interface AuthenticatedServiceCaller {
  principalId: string;
  callerIdentityHash: string;
  opaqueCallerRef: string;
  authMode: 'bearer_verified' | 'local_dev_fallback';
}

const SECRET_LIKE_REF_PATTERNS: readonly RegExp[] = [
  /^bearer\s+/i,
  /^sk-[A-Za-z0-9_-]{12,}/,
  /^sbp_[A-Za-z0-9_-]{12,}/,
  /^eyJ[A-Za-z0-9_-]{10,}\./,
  /(api_?key|secret|token|password|supabase_service_role)\s*[:=]/i,
  /^[A-Za-z0-9+/_=-]{48,}$/,
];

const FORBIDDEN_EXTERNAL_ID_IN_REF = /(tenant_id|product_id|customer_id)\s*[:=]/i;

export function hashServiceIdentity(principalId: string): string {
  return crypto
    .createHash('sha256')
    .update(`kpl-svc-caller:${principalId}`, 'utf8')
    .digest('hex');
}

export function validateOpaqueCallerRef(
  rawCallerRef: string | null | undefined,
  bearerToken?: string | null
): string {
  const trimmed = (rawCallerRef ?? '').trim();
  if (!trimmed) {
    return 'anon-opaque-caller';
  }
  if (bearerToken && trimmed === bearerToken.trim()) {
    throw new ServiceAuthError(
      'x-caller-ref 헤더에 인증 비밀 토큰을 전달할 수 없습니다 (K01)',
      400,
      'SECRET_IN_CALLER_REF_FORBIDDEN'
    );
  }
  if (SECRET_LIKE_REF_PATTERNS.some((re) => re.test(trimmed))) {
    throw new ServiceAuthError(
      'x-caller-ref 헤더에 비밀키 형식을 포함할 수 없습니다 (K01)',
      400,
      'SECRET_IN_CALLER_REF_FORBIDDEN'
    );
  }
  if (FORBIDDEN_EXTERNAL_ID_IN_REF.test(trimmed)) {
    throw new ServiceAuthError(
      'x-caller-ref 헤더에 외부 테넌트·상품 식별자를 직접 전달할 수 없습니다',
      400,
      'FORBIDDEN_IDENTIFIER_IN_CALLER_REF'
    );
  }
  if (trimmed.length > 128) {
    throw new ServiceAuthError(
      'x-caller-ref 는 128자 이하의 불투명 참조여야 합니다',
      400,
      'CALLER_REF_TOO_LONG'
    );
  }
  return trimmed;
}

function configuredServiceKeys(): Array<{ principalId: string; key: string }> {
  const raw = process.env.KPL_SERVICE_API_KEYS ?? '';
  const entries = raw
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  return entries.map((entry, idx) => {
    const colon = entry.indexOf(':');
    if (colon > 0) {
      return {
        principalId: entry.slice(0, colon).trim(),
        key: entry.slice(colon + 1).trim(),
      };
    }
    return {
      principalId: `svc-principal-${idx + 1}`,
      key: entry,
    };
  });
}

function timingSafeEquals(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * 서비스 호출자를 인증하고, x-caller-ref 와 완전히 분리된callerIdentityHash 를 반환한다.
 * - KPL_SERVICE_API_KEYS 가 설정된 환경(운영/스테이징)에서는 Authorization: Bearer 토큰이 필수다.
 * - 설정되지 않은 로컬 개발/테스트 환경에서도 x-caller-ref 내 비밀값 혼입은 무조건 400 차단한다.
 */
export function authenticateServiceCaller(
  req: NextRequest,
  fallbackSubject: string
): AuthenticatedServiceCaller {
  const authHeader = req.headers.get('authorization') ?? '';
  const bearerMatch = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
  const bearerToken = bearerMatch?.[1]?.trim() ?? null;
  const rawCallerRef = req.headers.get('x-caller-ref');

  const opaqueCallerRef = validateOpaqueCallerRef(rawCallerRef, bearerToken);
  const configured = configuredServiceKeys();

  if (configured.length > 0) {
    if (!bearerToken) {
      throw new ServiceAuthError(
        'Authorization Bearer 서비스 인증 토큰이 필요합니다',
        401,
        'MISSING_SERVICE_AUTH'
      );
    }
    const matched = configured.find((entry) =>
      timingSafeEquals(bearerToken, entry.key)
    );
    if (!matched) {
      throw new ServiceAuthError(
        '유효하지 않은 서비스 인증 토큰입니다',
        401,
        'INVALID_SERVICE_AUTH'
      );
    }
    return {
      principalId: matched.principalId,
      callerIdentityHash: hashServiceIdentity(matched.principalId),
      opaqueCallerRef,
      authMode: 'bearer_verified',
    };
  }

  if (process.env.VERCEL_ENV === 'production') {
    throw new ServiceAuthError(
      '운영 서비스 인증 키가 구성되지 않았습니다 (K01)',
      503,
      'SERVICE_AUTH_NOT_CONFIGURED'
    );
  }

  // 로컬 비인증 개발/오프라인 환경: x-caller-ref 로 권한을 부여하지 않고 고정/별도 헤더 또는 IP 해시만 사용
  const declaredPrincipal =
    req.headers.get('x-service-principal')?.trim() ||
    (bearerToken ? `bearer:${hashServiceIdentity(bearerToken).slice(0, 16)}` : `local:${fallbackSubject}`);

  return {
    principalId: declaredPrincipal,
    callerIdentityHash: hashServiceIdentity(declaredPrincipal),
    opaqueCallerRef,
    authMode: 'local_dev_fallback',
  };
}
