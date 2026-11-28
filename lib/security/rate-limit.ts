// lib/security/rate-limit.ts
// FR-115 · ADR-0038: 서버리스 무상태 원자적 레이트리밋 (Postgres consume_rate_limit RPC + 신뢰 IP 해시)

import crypto from 'crypto';
import type { NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/server';

export interface RateLimitResult {
  allowed: boolean;
  currentHits: number;
  retryAfterSec: number;
}

const fallbackBuckets = new Map<string, { count: number; resetAtMs: number }>();

/**
 * 스푸핑 가능한 좌측 x-forwarded-for 대신 플랫폼 주입 헤더(x-vercel-forwarded-for 우측 끝 또는 x-real-ip)를 우선 사용한다.
 */
export function extractTrustedClientIp(req: NextRequest | Request): string {
  const vercelFwd = req.headers.get('x-vercel-forwarded-for');
  if (vercelFwd) {
    const parts = vercelFwd
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  const realIp = req.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const xff = req.headers.get('x-forwarded-for');
  if (xff) {
    const parts = xff
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length > 0) {
      return parts[parts.length - 1];
    }
  }
  return 'unknown-ip';
}

export function hashRateLimitSubject(scope: string, rawSubject: string): string {
  return crypto
    .createHash('sha256')
    .update(`jeongdap-rl:${scope}:${rawSubject}`, 'utf8')
    .digest('hex');
}

export async function consumeRateLimit(params: {
  scope: string;
  subject: string;
  maxHits: number;
  windowSec: number;
}): Promise<RateLimitResult> {
  const subjectHash = hashRateLimitSubject(params.scope, params.subject);
  const maxHits = Math.max(1, Math.floor(params.maxHits));
  const windowSec = Math.max(1, Math.floor(params.windowSec));

  try {
    const admin = createAdminClient();
    const { data, error } = await admin.rpc('consume_rate_limit', {
      p_scope: params.scope,
      p_subject_hash: subjectHash,
      p_max_hits: maxHits,
      p_window_sec: windowSec,
    });

    if (!error && Array.isArray(data) && data.length > 0) {
      const row = data[0] as {
        allowed: boolean;
        current_hits: number;
        retry_after_sec: number;
      };
      return {
        allowed: Boolean(row.allowed),
        currentHits: Number(row.current_hits ?? 1),
        retryAfterSec: Number(row.retry_after_sec ?? windowSec),
      };
    }
  } catch {
    // 로컬 오프라인 테스트 환경 등에서 DB 미연결 시 프로세스 내 윈도우 폴백
  }

  const key = `${params.scope}:${subjectHash}`;
  const now = Date.now();
  const winMs = windowSec * 1000;
  const existing = fallbackBuckets.get(key);
  if (!existing || existing.resetAtMs <= now) {
    fallbackBuckets.set(key, { count: 1, resetAtMs: now + winMs });
    return { allowed: true, currentHits: 1, retryAfterSec: windowSec };
  }
  existing.count += 1;
  return {
    allowed: existing.count <= maxHits,
    currentHits: existing.count,
    retryAfterSec: Math.max(1, Math.ceil((existing.resetAtMs - now) / 1000)),
  };
}
