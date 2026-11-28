// lib/jeongdap/cited-page-fetcher.ts
// 출처:
// - docs/IMPLEMENTATION-PLAN-jeongdap-note.md §11.1 (인용 페이지 확인 수집기)
// - AGENTS.md v2.0 INV-5 (차단 우회 금지, SCANNER_UA, 최소 간격 1.5초), INV-6 (본문 해시만 공개 기록)
// - ADR-0038 · FR-116: lib/shared/safe-http 단일 안전 수집 코어 경유

import { CITED_PAGE_MIN_INTERVAL_MS } from '../constants/scanner';
import {
  enforceSafeHostInterval,
  isAllowed,
  isPathAllowedForScanner,
  parseRobots,
  safeFetchPageWithRobots,
} from '../shared/safe-http';

export interface CitedPageCheckResult {
  url: string;
  host: string;
  checkedAt: string;
  robotsAllowed: boolean;
  httpStatus: number | null;
  contentHashSha256: string | null;
  contentType: string | null;
  error: string | null;
}

/**
 * 동일 호스트에 대해 최소 CITED_PAGE_MIN_INTERVAL_MS(1.5초) 간격을 보장한다 (INV-5).
 */
export async function enforceHostRateLimit(
  host: string,
  minIntervalMs: number = CITED_PAGE_MIN_INTERVAL_MS
): Promise<number> {
  return enforceSafeHostInterval(host, minIntervalMs);
}

/**
 * RFC 9309 호환 robots.txt 경로별 최장 일치 판정 (하위 경로 Disallow 및 Allow 우선순위 지원).
 */
export function isAllowedByRobotsTxt(
  robotsTxt: string,
  userAgentToken: string = 'JeongdapNoteBot',
  urlPath: string = '/'
): boolean {
  if (!robotsTxt || !robotsTxt.trim()) return true;
  if (userAgentToken.toLowerCase() === 'jeongdapnotebot') {
    return isPathAllowedForScanner(robotsTxt, urlPath);
  }
  const parsed = parseRobots(robotsTxt);
  return isAllowed(parsed.groups, userAgentToken.toLowerCase(), urlPath);
}

/**
 * 인용 URL 단건 확인:
 * 1) 사설 IP · 비표준 포트 차단 및 robots.txt 확인 (거부 또는 조회 실패 시 본문 미요청 · INV-5)
 * 2) 호스트별 1.5초 간격 준수 및 SCANNER_UA 헤더 고정
 * 3) 본문 전체를 공개 테이블에 남기지 않고 SHA-256 해시만 산출 (INV-6)
 */
export async function verifyCitedPageUrl(
  targetUrl: string,
  fetchImpl: typeof fetch = fetch
): Promise<CitedPageCheckResult> {
  const res = await safeFetchPageWithRobots({
    targetUrl,
    fetchImpl,
    minIntervalMs: CITED_PAGE_MIN_INTERVAL_MS,
  });

  return {
    url: res.url,
    host: res.host,
    checkedAt: res.checkedAt,
    robotsAllowed: res.robotsAllowed,
    httpStatus: res.httpStatus,
    contentHashSha256: res.contentHashSha256,
    contentType: res.contentType,
    error: res.error,
  };
}
