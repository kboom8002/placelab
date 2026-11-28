// lib/maps/signals/fetcher.ts
// 렌즈 1 수집기 I/O 실행기 (SCANNER_UA 고정 · robots 우선 · 수동 리다이렉트 · 고정 IP 연결)
// 출처: docs/answerray/adr/0035-page-signal-collection-scope.md, spec/03_COLLECTOR_LENS1.md
// 불변식: INV-5, INV-17, ARAY-INV-03, ARAY-INV-04

import http from 'http';
import https from 'https';
import crypto from 'crypto';
import {
  CITED_PAGE_DAILY_HOST_LIMIT,
  CITED_PAGE_MIN_INTERVAL_MS,
  SCAN_MAX_REDIRECTS,
  SCAN_TIMEOUT_MS,
  SCANNER_UA,
} from '@/lib/constants/scanner';
import { enforceHostRateLimit } from '@/lib/jeongdap/cited-page-fetcher';
import {
  checkMapsEligibility,
  MAPS_NON_GUARANTEE_DISCLAIMER,
  type MapsEligibilityResult,
  type MapsEligibilityStatus,
  type MapsOrgType,
} from '@/lib/maps/core';
import {
  guardTargetUrl,
  normalizeDomain,
  type DnsLookupAllFn,
  type ResolvedAddressRecord,
} from './address-guard';
import { ANSWERRAY_UI_COPY } from './copy';
import type { FetchErrorCode, PageSignal } from './contract';
import type { CanonicalFactCandidate } from './fact-match';
import {
  assemblePageSignal,
  type AssemblePageSignalOutput,
} from './lens1';
import { robotsVerdicts } from './robots';

// [가설] 본문 최대 바이트 한도 (2MB) — spec/03 §1
export const LENS1_MAX_BODY_BYTES = 2 * 1024 * 1024;

export interface Lens1HttpResponse {
  status: number;
  headers: {
    get(name: string): string | null;
  };
  arrayBuffer(): Promise<ArrayBuffer>;
}

export type Lens1FetchFn = (
  url: string,
  init: {
    method: 'GET';
    headers: Record<string, string>;
    redirect: 'manual';
    signal?: AbortSignal;
    verifiedAddress?: ResolvedAddressRecord;
  }
) => Promise<Lens1HttpResponse>;

export class Lens1PreCollectError extends Error {
  readonly code:
    | 'TENANT_NOT_APPROVED'
    | 'BLOCKED_PUBLIC_DOMAIN_SUFFIX'
    | 'BLOCKED_HOST_NOT_REGISTERED'
    | 'HOST_DAILY_LIMIT_EXCEEDED';

  constructor(
    code: Lens1PreCollectError['code'],
    message: string
  ) {
    super(message);
    this.name = 'Lens1PreCollectError';
    this.code = code;
  }
}

const hostDailyCounters = new Map<string, number>();

export function resetLens1HostDailyCounters(): void {
  hostDailyCounters.clear();
}

function getDailyBucketKey(host: string, nowIso: string): string {
  return `${nowIso.slice(0, 10)}:${host.toLowerCase()}`;
}

export function checkAndIncrementDailyHostLimit(
  host: string,
  nowIso: string,
  dailyLimit: number = CITED_PAGE_DAILY_HOST_LIMIT
): boolean {
  const key = getDailyBucketKey(host, nowIso);
  const used = hostDailyCounters.get(key) ?? 0;
  if (used >= dailyLimit) {
    return false;
  }
  hostDailyCounters.set(key, used + 1);
  return true;
}

/**
 * DNS 재해석(Rebinding)을 막기 위해 사전 검증된 IP 주소로만 소켓을 여는 기본 HTTP/HTTPS 요청기 (ADR-0035 §6).
 */
export const pinnedNodeFetch: Lens1FetchFn = (url, init) => {
  return new Promise<Lens1HttpResponse>((resolve, reject) => {
    const parsed = new URL(url);
    const isHttps = parsed.protocol === 'https:';
    const lib = isHttps ? https : http;
    const pinned = init.verifiedAddress;

    const req = lib.request(
      {
        protocol: parsed.protocol,
        hostname: parsed.hostname,
        port: parsed.port || (isHttps ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: 'GET',
        headers: init.headers,
        servername: isHttps ? parsed.hostname : undefined,
        lookup: pinned
          ? (_host, _opts, cb) => {
              cb(null, pinned.address, pinned.family);
            }
          : undefined,
      },
      (res) => {
        const chunks: Buffer[] = [];
        let total = 0;
        res.on('data', (chunk: Buffer) => {
          total += chunk.byteLength;
          if (total > LENS1_MAX_BODY_BYTES + 1) {
            req.destroy(new Error('BODY_TOO_LARGE'));
            return;
          }
          chunks.push(chunk);
        });
        res.on('end', () => {
          const buf = Buffer.concat(chunks);
          resolve({
            status: res.statusCode ?? 0,
            headers: {
              get(name: string) {
                const val = res.headers[name.toLowerCase()];
                if (Array.isArray(val)) return val.join(', ');
                return val ?? null;
              },
            },
            async arrayBuffer() {
              return buf.buffer.slice(
                buf.byteOffset,
                buf.byteOffset + buf.byteLength
              );
            },
          });
        });
        res.on('error', reject);
      }
    );

    if (init.signal) {
      if (init.signal.aborted) {
        req.destroy(new Error('ABORTED'));
        return;
      }
      init.signal.addEventListener(
        'abort',
        () => req.destroy(new Error('ABORTED')),
        { once: true }
      );
    }

    req.on('error', reject);
    req.end();
  });
};

function isRedirectStatus(status: number): boolean {
  return (
    status === 301 ||
    status === 302 ||
    status === 303 ||
    status === 307 ||
    status === 308
  );
}

function classifyNetworkError(err: unknown): FetchErrorCode {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('BODY_TOO_LARGE')) return 'too_large';
  if (msg.includes('ABORTED') || /abort|timeout/i.test(msg)) return 'timeout';
  if (/cert|tls|ssl/i.test(msg)) return 'tls';
  if (/enotfound|eai_again|dns/i.test(msg)) return 'dns';
  return 'timeout';
}

interface HopFetchResult {
  ok: boolean;
  status: number | null;
  decodedPayload: string | null;
  contentType: string | null;
  xRobotsTag: string | null;
  fetchError: FetchErrorCode | null;
}

async function fetchWithValidatedRedirects(params: {
  initialUrl: string;
  initialVerified: ResolvedAddressRecord;
  allowedDomains: readonly string[];
  collectedAt: string;
  fetchImpl: Lens1FetchFn;
  lookupImpl?: DnsLookupAllFn;
  minIntervalMs: number;
  dailyLimit: number;
  timeoutMs: number;
  requireHtmlContentType: boolean;
}): Promise<HopFetchResult> {
  let currentUrl = params.initialUrl;
  let currentVerified = params.initialVerified;

  for (let hop = 0; hop <= SCAN_MAX_REDIRECTS; hop++) {
    const host = new URL(currentUrl).hostname.toLowerCase();
    if (
      !checkAndIncrementDailyHostLimit(
        host,
        params.collectedAt,
        params.dailyLimit
      )
    ) {
      throw new Lens1PreCollectError(
        'HOST_DAILY_LIMIT_EXCEEDED',
        `호스트 일일 수집 상한(${params.dailyLimit}회)을 초과했습니다: ${host}`
      );
    }

    if (params.minIntervalMs > 0) {
      await enforceHostRateLimit(host, params.minIntervalMs);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), params.timeoutMs);

    let resp: Lens1HttpResponse;
    try {
      resp = await params.fetchImpl(currentUrl, {
        method: 'GET',
        headers: { 'User-Agent': SCANNER_UA },
        redirect: 'manual',
        signal: controller.signal,
        verifiedAddress: currentVerified,
      });
    } catch (err) {
      clearTimeout(timer);
      return {
        ok: false,
        status: null,
        decodedPayload: null,
        contentType: null,
        xRobotsTag: null,
        fetchError: classifyNetworkError(err),
      };
    }

    try {
      if (isRedirectStatus(resp.status)) {
        const location = resp.headers.get('location');
        if (!location) {
          return {
            ok: false,
            status: resp.status,
            decodedPayload: null,
            contentType: null,
            xRobotsTag: null,
            fetchError: null,
          };
        }
        if (hop === SCAN_MAX_REDIRECTS) {
          return {
            ok: false,
            status: null,
            decodedPayload: null,
            contentType: null,
            xRobotsTag: null,
            fetchError: 'too_many_redirects',
          };
        }

        let nextUrl: string;
        try {
          nextUrl = new URL(location, currentUrl).toString();
        } catch {
          return {
            ok: false,
            status: null,
            decodedPayload: null,
            contentType: null,
            xRobotsTag: null,
            fetchError: 'blocked_address',
          };
        }

        // spec/03 §2: 등록 도메인 밖이나 차단 주소로 향하는 리다이렉트는 따라가지 않고 blocked_address 로 기록
        const hopGuard = await guardTargetUrl({
          targetUrl: nextUrl,
          allowedDomains: params.allowedDomains,
          lookupImpl: params.lookupImpl,
        });
        if (!hopGuard.ok) {
          return {
            ok: false,
            status: null,
            decodedPayload: null,
            contentType: null,
            xRobotsTag: null,
            fetchError:
              hopGuard.kind === 'fetch_error' && hopGuard.fetchError === 'dns'
                ? 'dns'
                : 'blocked_address',
          };
        }

        currentUrl = hopGuard.parsedUrl.toString();
        currentVerified = hopGuard.verifiedAddress;
        continue;
      }

      const contentType = resp.headers.get('content-type');
      const xRobotsTag = resp.headers.get('x-robots-tag');

      if (
        params.requireHtmlContentType &&
        resp.status === 200 &&
        contentType &&
        !/text\/html|application\/xhtml\+xml/i.test(contentType)
      ) {
        return {
          ok: false,
          status: resp.status,
          decodedPayload: null,
          contentType,
          xRobotsTag,
          fetchError: 'unsupported_content_type',
        };
      }

      const ab = await resp.arrayBuffer();
      if (ab.byteLength > LENS1_MAX_BODY_BYTES) {
        return {
          ok: false,
          status: null,
          decodedPayload: null,
          contentType,
          xRobotsTag,
          fetchError: 'too_large',
        };
      }

      const decoded = Buffer.from(ab).toString('utf8');
      return {
        ok: true,
        status: resp.status,
        decodedPayload: decoded,
        contentType,
        xRobotsTag,
        fetchError: null,
      };
    } catch (err) {
      return {
        ok: false,
        status: null,
        decodedPayload: null,
        contentType: null,
        xRobotsTag: null,
        fetchError: classifyNetworkError(err),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    ok: false,
    status: null,
    decodedPayload: null,
    contentType: null,
    xRobotsTag: null,
    fetchError: 'too_many_redirects',
  };
}

export interface CollectLens1Options {
  eligibilityStatus: MapsEligibilityStatus;
  allowedDomains: readonly string[];
  targetUrl: string;
  facts?: readonly CanonicalFactCandidate[];
  collectedAt?: string;
  fetchImpl?: Lens1FetchFn;
  lookupImpl?: DnsLookupAllFn;
  minIntervalMs?: number;
  dailyLimit?: number;
  timeoutMs?: number;
}

/**
 * spec/03 §1 의 1~9 단계 수집 절차를 수행한다.
 * - 테넌트 미승인, 공공 도메인, 미등록 호스트는 요청 0건으로 즉시 거절(예외)한다.
 * - 사설/내부 IP 및 비허용 포트는 요청 0건으로 fetch_error = 'blocked_address' 신호를 반환한다.
 * - robots.txt 가 우리 수집기를 거부하거나 판정 불가(5xx·타임아웃 등)면 본문 요청을 하지 않는다.
 */
export async function collectPageSignalWithLens1(
  options: CollectLens1Options
): Promise<AssemblePageSignalOutput> {
  // 1. 테넌트 적격성 승인 확인
  if (options.eligibilityStatus !== 'approved') {
    throw new Lens1PreCollectError(
      'TENANT_NOT_APPROVED',
      `승인되지 않은 테넌트입니다 (${options.eligibilityStatus})`
    );
  }

  const collectedAt = options.collectedAt ?? new Date().toISOString();
  const fetchImpl = options.fetchImpl ?? pinnedNodeFetch;
  const minIntervalMs =
    options.minIntervalMs ?? CITED_PAGE_MIN_INTERVAL_MS;
  const dailyLimit = options.dailyLimit ?? CITED_PAGE_DAILY_HOST_LIMIT;
  const timeoutMs = options.timeoutMs ?? SCAN_TIMEOUT_MS;

  // 2 & 4. 호스트 등록 여부 + 공공 도메인 + 주소 대역 검사
  const guard = await guardTargetUrl({
    targetUrl: options.targetUrl,
    allowedDomains: options.allowedDomains,
    lookupImpl: options.lookupImpl,
  });

  if (!guard.ok) {
    if (guard.kind === 'pre_reject') {
      throw new Lens1PreCollectError(guard.code, guard.message);
    }
    return assemblePageSignal({
      targetUrl: options.targetUrl,
      collectedAt,
      robotsStatus: null,
      robotsText: null,
      httpStatus: null,
      fetchError: guard.fetchError,
      htmlBody: null,
      facts: options.facts,
    });
  }

  const targetPath = `${guard.parsedUrl.pathname || '/'}${guard.parsedUrl.search || ''}`;
  const robotsUrl = `${guard.parsedUrl.protocol}//${guard.parsedUrl.host}/robots.txt`;

  // 5. robots.txt 요청
  const robotsHop = await fetchWithValidatedRedirects({
    initialUrl: robotsUrl,
    initialVerified: guard.verifiedAddress,
    allowedDomains: options.allowedDomains,
    collectedAt,
    fetchImpl,
    lookupImpl: options.lookupImpl,
    minIntervalMs,
    dailyLimit,
    timeoutMs,
    requireHtmlContentType: false,
  });

  if (!robotsHop.ok && robotsHop.fetchError === 'blocked_address') {
    return assemblePageSignal({
      targetUrl: options.targetUrl,
      collectedAt,
      robotsStatus: null,
      robotsText: null,
      httpStatus: null,
      fetchError: 'blocked_address',
      htmlBody: null,
      facts: options.facts,
    });
  }

  const robotsStatus = robotsHop.status;
  const robotsText = robotsHop.decodedPayload;

  // 6. 우리 수집기 허용 여부 및 robots 판정 가능 여부 확인
  const preVerdict = robotsVerdicts(robotsStatus, robotsText, targetPath);
  if (preVerdict.selfAllowed !== true) {
    // selfAllowed === false (거부) 또는 null (판정 불가) -> 본문 요청을 절대 보내지 않는다 (INV-5)
    return assemblePageSignal({
      targetUrl: options.targetUrl,
      collectedAt,
      robotsStatus,
      robotsText,
      httpStatus: null,
      fetchError:
        preVerdict.selfAllowed === false
          ? 'robots_disallowed_self'
          : 'robots_undetermined',
      htmlBody: null,
      facts: options.facts,
    });
  }

  // 7 ~ 9. 본문 요청, HTML 해석 및 정본 값 대조
  const pageHop = await fetchWithValidatedRedirects({
    initialUrl: guard.parsedUrl.toString(),
    initialVerified: guard.verifiedAddress,
    allowedDomains: options.allowedDomains,
    collectedAt,
    fetchImpl,
    lookupImpl: options.lookupImpl,
    minIntervalMs,
    dailyLimit,
    timeoutMs,
    requireHtmlContentType: true,
  });

  return assemblePageSignal({
    targetUrl: options.targetUrl,
    collectedAt,
    robotsStatus,
    robotsText,
    httpStatus: pageHop.status,
    fetchError: pageHop.fetchError,
    htmlBody: pageHop.decodedPayload,
    xRobotsTag: pageHop.xRobotsTag,
    facts: options.facts,
  });
}

// ============================================================================
// 무료 점검 실행기 (FR-112, AWP05 — /api/studio/free-check 전용 서버 로직)
// ============================================================================
export const FREE_CHECK_DAILY_REQUESTER_LIMIT = 5;

const requesterDailyUsage = new Map<string, number>();

export function resetFreeCheckRequesterLimits(): void {
  requesterDailyUsage.clear();
}

function checkAndIncrementRequesterQuota(
  requesterIp: string,
  nowIso: string,
  limit: number = FREE_CHECK_DAILY_REQUESTER_LIMIT
): boolean {
  const day = nowIso.slice(0, 10);
  const ipHash = crypto
    .createHash('sha256')
    .update(requesterIp || 'anonymous', 'utf8')
    .digest('hex')
    .slice(0, 16);
  const key = `${day}:${ipHash}`;
  const used = requesterDailyUsage.get(key) ?? 0;
  if (used >= limit) {
    return false;
  }
  requesterDailyUsage.set(key, used + 1);
  return true;
}

export interface FreeCheckExecutionParams {
  orgName: string;
  orgType: MapsOrgType;
  domain: string;
  sponsorDisclosure?: string | null;
  requesterIp: string;
  nowIso?: string;
  requesterDailyLimit?: number;
  fetchImpl?: Lens1FetchFn;
  lookupImpl?: DnsLookupAllFn;
  minIntervalMs?: number;
}

export type FreeCheckExecutionResult =
  | {
      httpStatus: 400;
      body: { error: string };
    }
  | {
      httpStatus: 403;
      body: {
        eligible: false;
        eligibility: MapsEligibilityResult;
        nonGuaranteeNotice: string;
      };
    }
  | {
      httpStatus: 429;
      body: {
        eligible: true;
        error: string;
        nonGuaranteeNotice: string;
      };
    }
  | {
      httpStatus: 200;
      body: {
        eligible: true;
        eligibility: MapsEligibilityResult;
        orgName: string;
        signal: PageSignal;
        limits: {
          lens1: string;
          noPromise: string;
        };
        nonGuaranteeNotice: string;
      };
    };

export async function executeStudioFreeCheck(
  params: FreeCheckExecutionParams
): Promise<FreeCheckExecutionResult> {
  const orgName = params.orgName.trim();
  const domain = params.domain.trim();

  if (!orgName || !domain) {
    return {
      httpStatus: 400,
      body: {
        error: '기관/기업명(orgName)과 공식 도메인(domain)을 모두 입력해 주십시오.',
      },
    };
  }

  const eligibility = checkMapsEligibility({
    orgName,
    orgType: params.orgType,
    domain,
    sponsorDisclosure: params.sponsorDisclosure ?? null,
  });

  if (!eligibility.eligible) {
    return {
      httpStatus: 403,
      body: {
        eligible: false,
        eligibility,
        nonGuaranteeNotice: MAPS_NON_GUARANTEE_DISCLAIMER,
      },
    };
  }

  const nowIso = params.nowIso ?? new Date().toISOString();
  if (
    !checkAndIncrementRequesterQuota(
      params.requesterIp,
      nowIso,
      params.requesterDailyLimit ?? FREE_CHECK_DAILY_REQUESTER_LIMIT
    )
  ) {
    return {
      httpStatus: 429,
      body: {
        eligible: true,
        error: `무료 점검 일일 요청 한도(${params.requesterDailyLimit ?? FREE_CHECK_DAILY_REQUESTER_LIMIT}회)를 초과했습니다. 내일 다시 시도해 주십시오.`,
        nonGuaranteeNotice: MAPS_NON_GUARANTEE_DISCLAIMER,
      },
    };
  }

  const cleanDomain = normalizeDomain(domain);
  const targetUrl = /^https?:\/\//i.test(domain)
    ? domain
    : `https://${cleanDomain}/`;

  const collected = await collectPageSignalWithLens1({
    eligibilityStatus: 'approved',
    allowedDomains: [cleanDomain],
    targetUrl,
    facts: [],
    collectedAt: nowIso,
    fetchImpl: params.fetchImpl,
    lookupImpl: params.lookupImpl,
    minIntervalMs: params.minIntervalMs,
  });

  return {
    httpStatus: 200,
    body: {
      eligible: true,
      eligibility,
      orgName,
      signal: collected.pageSignal,
      limits: {
        lens1: ANSWERRAY_UI_COPY['limit.lens1'],
        noPromise: ANSWERRAY_UI_COPY['limit.no_promise'],
      },
      nonGuaranteeNotice: MAPS_NON_GUARANTEE_DISCLAIMER,
    },
  };
}
