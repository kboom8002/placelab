// lib/maps/signals/lens1.ts
// 렌즈 1 순수 신호 조립기: 수집된 응답 입력들을 받아 PageSignal + FactResult[] 산출
// 출처: docs/answerray/spec/02_PAGE_SIGNAL_CONTRACT.md, spec/03_COLLECTOR_LENS1.md, reference_lens1.py
// 불변식: INV-5 (robots 거부·판정불가 시 본문 미반영), INV-17 (공공 도메인 거절), ARAY-INV-01 ~ 04

import crypto from 'crypto';
import { SCANNER_UA } from '@/lib/constants/scanner';
import {
  ARAY_LENS1_METHOD_VERSION,
  FactResult,
  PageSignal,
  type FetchErrorCode,
  type Tri,
} from './contract';
import {
  evaluateFactOnPage,
  numberTokens,
  type CanonicalFactCandidate,
} from './fact-match';
import {
  extractPage,
  IMG_MIN_COUNT,
  IMG_NO_ALT_RATIO,
  IMG_TEXT_MAX_CHARS,
  SPA_TEXT_MAX_CHARS,
} from './html-extract';
import { robotsVerdicts } from './robots';

export const BLOCKED_PUBLIC_HOST_SUFFIXES = [
  '.go.kr',
  '.gov',
  '.korea.kr',
] as const;

export function isBlockedPublicHost(host: string): boolean {
  const lower = host.trim().toLowerCase();
  return BLOCKED_PUBLIC_HOST_SUFFIXES.some((s) => lower.endsWith(s));
}

export interface AssemblePageSignalInput {
  targetUrl: string;
  collectedAt: string;
  robotsStatus?: number | null;
  robotsText?: string | null;
  httpStatus?: number | null;
  fetchError?: FetchErrorCode | null;
  htmlBody?: string | null;
  xRobotsTag?: string | null;
  facts?: readonly CanonicalFactCandidate[];
}

export interface AssemblePageSignalOutput {
  pageSignal: PageSignal;
  factResults: FactResult[];
}

function toTri(flag: boolean): Tri {
  return flag ? 'yes' : 'no';
}

export function assemblePageSignal(
  input: AssemblePageSignalInput
): AssemblePageSignalOutput {
  const m = /^https?:\/\/([^/]+)(\/.*)?$/.exec(input.targetUrl);
  if (!m) {
    throw new Error(`INVALID_TARGET_URL: ${input.targetUrl}`);
  }

  // 포트 번호가 붙은 경우 호스트 이름만 추출하되 표준 표기는 소문자로 정규화
  const hostWithPort = m[1].toLowerCase();
  const host = hostWithPort.split(':')[0];
  const urlPath = m[2] || '/';

  if (isBlockedPublicHost(host)) {
    throw new Error(`BLOCKED_PUBLIC_DOMAIN_SUFFIX: ${host} (INV-17)`);
  }

  const {
    verdicts,
    undeterminedReason,
    sitemapDeclared,
    selfAllowed,
  } = robotsVerdicts(input.robotsStatus, input.robotsText, urlPath);

  let httpStatus: number | null = null;
  let fetchError: FetchErrorCode | null = null;

  const canUseFetchedPage =
    selfAllowed === true &&
    input.httpStatus !== null &&
    input.httpStatus !== undefined &&
    !input.fetchError;

  if (input.fetchError === 'blocked_address') {
    httpStatus = null;
    fetchError = 'blocked_address';
  } else if (selfAllowed === false) {
    httpStatus = null;
    fetchError = 'robots_disallowed_self';
  } else if (selfAllowed === null) {
    httpStatus = null;
    fetchError = 'robots_undetermined';
  } else if (input.fetchError) {
    httpStatus = input.httpStatus ?? null;
    fetchError = input.fetchError;
  } else if (input.httpStatus === null || input.httpStatus === undefined) {
    httpStatus = null;
    fetchError = 'timeout';
  } else {
    httpStatus = input.httpStatus;
    fetchError = null;
  }

  const html = input.htmlBody ?? '';
  const extracted =
    canUseFetchedPage && httpStatus === 200 ? extractPage(html) : null;

  let bodySha256: string | null = null;
  let bodyBytes: number | null = null;
  let metrics: PageSignal['metrics'] = null;
  let noindex: boolean | null = null;
  let jsonldPresent: boolean | null = null;
  let jsonldValid: boolean | null = null;
  let jsonldTypes: string[] = [];
  let spaShellSuspected: Tri = 'unknown';
  let imageDominantSuspected: Tri = 'unknown';
  let jsonldOnlyNumbers: string[] = [];

  if (extracted) {
    const utf8Buf = Buffer.from(html, 'utf8');
    bodySha256 = crypto.createHash('sha256').update(utf8Buf).digest('hex');
    bodyBytes = utf8Buf.byteLength;
    metrics = extracted.metrics;
    const headerNoindex = (input.xRobotsTag ?? '')
      .toLowerCase()
      .includes('noindex');
    noindex = extracted.metaNoindex || headerNoindex;
    jsonldPresent = extracted.jsonldPresent;
    jsonldValid = extracted.jsonldValid;
    jsonldTypes = extracted.jsonldTypes;

    spaShellSuspected = toTri(
      metrics.body_text_chars < SPA_TEXT_MAX_CHARS &&
        metrics.script_count >= 1 &&
        metrics.root_container_empty
    );
    imageDominantSuspected = toTri(
      metrics.body_text_chars < IMG_TEXT_MAX_CHARS &&
        metrics.img_count >= IMG_MIN_COUNT &&
        metrics.img_without_alt_count / metrics.img_count >= IMG_NO_ALT_RATIO
    );

    const visibleNums = new Set(numberTokens(extracted.visibleText));
    jsonldOnlyNumbers = extracted.jsonldNumbers.filter(
      (n) => !visibleNums.has(n)
    );
  }

  const pageSignal = PageSignal.parse({
    method_version: ARAY_LENS1_METHOD_VERSION,
    collector_ua: SCANNER_UA,
    target_url: input.targetUrl,
    host,
    collected_at: input.collectedAt,
    robots_self_allowed: selfAllowed,
    robots_search_index: verdicts.search_index,
    robots_user_fetch: verdicts.user_fetch,
    robots_training: verdicts.training,
    robots_undetermined_reason: undeterminedReason,
    sitemap_declared: sitemapDeclared,
    http_status: httpStatus,
    fetch_error: fetchError,
    body_sha256: bodySha256,
    body_bytes: bodyBytes,
    metrics,
    noindex,
    jsonld_present: jsonldPresent,
    jsonld_valid: jsonldValid,
    jsonld_types: jsonldTypes,
    spa_shell_suspected: spaShellSuspected,
    image_dominant_suspected: imageDominantSuspected,
    jsonld_only_numbers: jsonldOnlyNumbers,
  });

  const factResults = (input.facts ?? []).map((f) =>
    FactResult.parse(evaluateFactOnPage(f, extracted))
  );

  return { pageSignal, factResults };
}
