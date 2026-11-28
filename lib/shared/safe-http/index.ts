// lib/shared/safe-http/index.ts
// FR-116 · ADR-0038 · INV-5: 전 트랙 공통 안전 HTTP 수집 코어
// - RFC 9309 호환 robots.txt 경로별 최장 일치 판정 (parseRobots, isAllowed)
// - 사설·루프백·메타데이터·예약 대역 IP 및 DNS Rebinding 차단 (isBlockedIpAddress, defaultDnsLookupAll)
// - 호스트별 최소 요청 간격 보장 및 단일 SCANNER_UA(JeongdapNoteBot/1.0) 강제
// - robots.txt 거부 또는 조회 실패(undetermined) 시 본문 요청 원천 차단 (INV-5)

import {
  CITED_PAGE_MIN_INTERVAL_MS,
  SCANNER_UA,
  SCAN_TIMEOUT_MS,
} from '@/lib/constants/scanner';
import {
  defaultDnsLookupAll,
  detectIpFamily,
  isBlockedIpAddress,
  type DnsLookupAllFn,
} from '@/lib/maps/signals/address-guard';
import {
  isAllowed,
  parseRobots,
  robotsVerdicts,
  type ParsedRobots,
  type RobotsGroup,
  type RobotsVerdictBundle,
} from '@/lib/maps/signals/robots';

export {
  SCANNER_UA,
  parseRobots,
  isAllowed,
  robotsVerdicts,
  isBlockedIpAddress,
  defaultDnsLookupAll,
  type ParsedRobots,
  type RobotsGroup,
  type RobotsVerdictBundle,
  type DnsLookupAllFn,
};

const SELF_BOT_TOKENS = ['jeongdapnotebot', 'kplacelabbot'] as const;
const hostLastTouchMs = new Map<string, number>();

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function enforceSafeHostInterval(
  host: string,
  minIntervalMs: number = CITED_PAGE_MIN_INTERVAL_MS
): Promise<number> {
  const normHost = host.trim().toLowerCase();
  const now = Date.now();
  const prev = hostLastTouchMs.get(normHost) ?? 0;
  const elapsed = now - prev;
  let waited = 0;
  if (prev > 0 && elapsed < minIntervalMs) {
    waited = minIntervalMs - elapsed;
    await sleep(waited);
  }
  hostLastTouchMs.set(normHost, Date.now());
  return waited;
}

/**
 * URL의 스킴(http/https), 포트(80/443/기본), 호스트/DNS 사설 IP 여부를 검증한다.
 */
export async function assertSafePublicUrl(
  rawUrl: string,
  options?: {
    dnsLookup?: DnsLookupAllFn;
    skipDnsResolution?: boolean;
  }
): Promise<{ ok: true; parsed: URL } | { ok: false; reason: string }> {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl);
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, reason: 'unsupported_scheme' };
  }

  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'credentials_in_url_forbidden' };
  }

  if (parsed.port && parsed.port !== '80' && parsed.port !== '443') {
    return { ok: false, reason: 'non_standard_port_forbidden' };
  }

  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    return { ok: false, reason: 'blocked_private_host' };
  }

  if (detectIpFamily(host) !== 0) {
    if (isBlockedIpAddress(host)) {
      return { ok: false, reason: 'blocked_private_ip' };
    }
    return { ok: true, parsed };
  }

  if (!options?.skipDnsResolution) {
    try {
      const lookup = options?.dnsLookup ?? defaultDnsLookupAll;
      const records = await lookup(host);
      if (!records || records.length === 0) {
        return { ok: false, reason: 'dns_resolution_empty' };
      }
      if (records.some((r) => isBlockedIpAddress(r.address))) {
        return { ok: false, reason: 'blocked_private_ip_resolved' };
      }
    } catch {
      return { ok: false, reason: 'dns_lookup_failed' };
    }
  }

  return { ok: true, parsed };
}

/**
 * RFC 9309 기반으로 우리 수집기(JeongdapNoteBot 및 전환기 KPlaceLabBot)에 대해 특정 경로 수집이 허용되는지 판정한다.
 */
export function isPathAllowedForScanner(
  robotsText: string,
  urlPathWithQuery: string = '/'
): boolean {
  if (!robotsText || !robotsText.trim()) return true;
  const parsed = parseRobots(robotsText);
  const pathTarget = urlPathWithQuery.startsWith('/')
    ? urlPathWithQuery
    : `/${urlPathWithQuery}`;

  // 전용 토큰 그룹이 존재하면 전용 토큰 우선 검사, 없으면 '*' 규칙 적용
  for (const token of SELF_BOT_TOKENS) {
    const hasSpecificGroup = parsed.groups.some((g) => g.agents.includes(token));
    if (hasSpecificGroup) {
      return isAllowed(parsed.groups, token, pathTarget);
    }
  }

  return isAllowed(parsed.groups, 'jeongdapnotebot', pathTarget);
}

export interface SafeFetchedPageSummary {
  url: string;
  finalUrl: string;
  host: string;
  checkedAt: string;
  robotsAllowed: boolean;
  robotsStatus: number | null;
  httpStatus: number | null;
  contentType: string | null;
  contentHashSha256: string | null;
  decodedHtml: string | null;
  error: string | null;
}

/**
 * INV-5 통합 안전 수집:
 * 1) 사설 IP · 비표준 포트 차단
 * 2) /robots.txt 조회 (404/410만 파일 없음 개방 간주, 타임아웃·5xx·403 등은 보수적 수집 중단)
 * 3) 경로별 RFC 9309 허용 확인 후에만 본문 GET (최대 5홉 리다이렉트 시 매 홉 사설 IP 재검증)
 */
export async function safeFetchPageWithRobots(params: {
  targetUrl: string;
  fetchImpl?: typeof fetch;
  minIntervalMs?: number;
  timeoutMs?: number;
  skipDnsResolution?: boolean;
  dnsLookup?: DnsLookupAllFn;
}): Promise<SafeFetchedPageSummary> {
  const checkedAt = new Date().toISOString();
  const fetchImpl = params.fetchImpl ?? fetch;
  // 커스텀 mock fetch 가 주입된 단위 테스트에서는 실제 DNS 조회를 생략 가능하게 처리
  const skipDns =
    params.skipDnsResolution ?? (params.fetchImpl !== undefined && params.fetchImpl !== fetch);

  const urlCheck = await assertSafePublicUrl(params.targetUrl, {
    skipDnsResolution: skipDns,
    dnsLookup: params.dnsLookup,
  });

  if (!urlCheck.ok) {
    return {
      url: params.targetUrl,
      finalUrl: params.targetUrl,
      host: '',
      checkedAt,
      robotsAllowed: false,
      robotsStatus: null,
      httpStatus: null,
      contentType: null,
      contentHashSha256: null,
      decodedHtml: null,
      error: urlCheck.reason,
    };
  }

  const parsed = urlCheck.parsed;
  const host = parsed.hostname.toLowerCase();
  const minIntervalMs = params.minIntervalMs ?? CITED_PAGE_MIN_INTERVAL_MS;
  const timeoutMs = params.timeoutMs ?? SCAN_TIMEOUT_MS;

  await enforceSafeHostInterval(host, minIntervalMs);

  // 1. robots.txt 확인
  const robotsUrl = `${parsed.protocol}//${parsed.host}/robots.txt`;
  let robotsStatus: number | null = null;
  let robotsTxt = '';
  {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const rResp = await fetchImpl(robotsUrl, {
        method: 'GET',
        headers: { 'User-Agent': SCANNER_UA },
        redirect: 'follow',
        signal: ctrl.signal,
      });
      robotsStatus = rResp.status;
      if (rResp.status === 200) {
        robotsTxt = await rResp.text();
      } else if (rResp.status !== 404 && rResp.status !== 410) {
        // INV-2 · INV-5: 403/5xx 등 판정 불가 상태에서는 본문을 요청하지 않는다.
        return {
          url: params.targetUrl,
          finalUrl: params.targetUrl,
          host,
          checkedAt,
          robotsAllowed: false,
          robotsStatus,
          httpStatus: null,
          contentType: null,
          contentHashSha256: null,
          decodedHtml: null,
          error: `robots_undetermined_${rResp.status}`,
        };
      }
    } catch {
      return {
        url: params.targetUrl,
        finalUrl: params.targetUrl,
        host,
        checkedAt,
        robotsAllowed: false,
        robotsStatus: null,
        httpStatus: null,
        contentType: null,
        contentHashSha256: null,
        decodedHtml: null,
        error: 'robots_unreachable',
      };
    } finally {
      clearTimeout(timer);
    }
  }

  const urlPathWithQuery = `${parsed.pathname || '/'}${parsed.search || ''}`;
  if (robotsStatus === 200 && !isPathAllowedForScanner(robotsTxt, urlPathWithQuery)) {
    return {
      url: params.targetUrl,
      finalUrl: params.targetUrl,
      host,
      checkedAt,
      robotsAllowed: false,
      robotsStatus,
      httpStatus: null,
      contentType: null,
      contentHashSha256: null,
      decodedHtml: null,
      error: 'robots_disallowed',
    };
  }

  // 2. 리다이렉트 홉 검증 포함 본문 요청
  let currentUrl = parsed.toString();
  for (let hop = 0; hop <= 5; hop++) {
    const hopUrlObj = new URL(currentUrl);
    await enforceSafeHostInterval(hopUrlObj.hostname.toLowerCase(), minIntervalMs);

    const pageCtrl = new AbortController();
    const pageTimer = setTimeout(() => pageCtrl.abort(), timeoutMs);
    try {
      const resp = await fetchImpl(currentUrl, {
        method: 'GET',
        headers: { 'User-Agent': SCANNER_UA },
        redirect: 'manual',
        signal: pageCtrl.signal,
      });

      if (resp.status >= 300 && resp.status < 400) {
        const loc = resp.headers.get('location');
        if (!loc) {
          return {
            url: params.targetUrl,
            finalUrl: currentUrl,
            host,
            checkedAt,
            robotsAllowed: true,
            robotsStatus,
            httpStatus: resp.status,
            contentType: null,
            contentHashSha256: null,
            decodedHtml: null,
            error: 'redirect_missing_location',
          };
        }
        const nextUrl = new URL(loc, currentUrl).toString();
        const nextCheck = await assertSafePublicUrl(nextUrl, {
          skipDnsResolution: skipDns,
          dnsLookup: params.dnsLookup,
        });
        if (!nextCheck.ok) {
          return {
            url: params.targetUrl,
            finalUrl: nextUrl,
            host,
            checkedAt,
            robotsAllowed: false,
            robotsStatus,
            httpStatus: null,
            contentType: null,
            contentHashSha256: null,
            decodedHtml: null,
            error: `redirect_${nextCheck.reason}`,
          };
        }
        currentUrl = nextUrl;
        continue;
      }

      const rawContent = await resp.text();
      const digestBuf = await globalThis.crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(rawContent)
      );
      const hash = Array.from(new Uint8Array(digestBuf))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');

      return {
        url: params.targetUrl,
        finalUrl: currentUrl,
        host,
        checkedAt,
        robotsAllowed: true,
        robotsStatus,
        httpStatus: resp.status,
        contentType: resp.headers.get('content-type'),
        contentHashSha256: hash,
        decodedHtml: rawContent,
        error: null,
      };
    } catch (err) {
      return {
        url: params.targetUrl,
        finalUrl: currentUrl,
        host,
        checkedAt,
        robotsAllowed: true,
        robotsStatus,
        httpStatus: null,
        contentType: null,
        contentHashSha256: null,
        decodedHtml: null,
        error: err instanceof Error ? err.message : 'fetch_failed',
      };
    } finally {
      clearTimeout(pageTimer);
    }
  }

  return {
    url: params.targetUrl,
    finalUrl: currentUrl,
    host,
    checkedAt,
    robotsAllowed: true,
    robotsStatus,
    httpStatus: null,
    contentType: null,
    contentHashSha256: null,
    decodedHtml: null,
    error: 'too_many_redirects',
  };
}
