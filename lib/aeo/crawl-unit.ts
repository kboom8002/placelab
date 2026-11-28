// lib/aeo/crawl-unit.ts
// 지자체 웹사이트 크롤링 유틸리티
// 불변식: INV-5 (robots.txt 경로별 준수, SCANNER_UA 고정, 사설 IP 차단, 헤드리스 브라우저 사용 금지)

import { createHash } from 'crypto';
import { SCANNER_UA, SCAN_MIN_INTERVAL_MS } from '../constants/measurement';
import {
  assertSafePublicUrl,
  enforceSafeHostInterval,
  isPathAllowedForScanner,
} from '../shared/safe-http';

export interface CrawlResult {
  url: string;
  title: string;
  contentSummary: string;
  contentHash: string;
  ogTags: Record<string, string>;
  jsonLd: object | null;
}

export interface CrawlOptions {
  unitId: string;
  baseUrl: string;
  maxPages?: number;
  onProgress?: (crawled: number) => void;
}

async function fetchOriginRobotsTxt(origin: string): Promise<string | null> {
  const robotsUrl = `${origin}/robots.txt`;
  try {
    const res = await fetch(robotsUrl, {
      headers: { 'User-Agent': SCANNER_UA },
      signal: AbortSignal.timeout(5000),
    });

    if (res.status === 404 || res.status === 410) {
      return '';
    }
    if (!res.ok) {
      return null;
    }
    return await res.text();
  } catch {
    return null;
  }
}

function extractVisibleText(html: string): string {
  let clean = html.replace(
    /<(script|style|svg|noscript|header|footer|nav)[^>]*>[\s\S]*?<\/\1>/gi,
    ' '
  );
  clean = clean.replace(/<[^>]+>/g, ' ');
  clean = clean
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'");
  return clean.replace(/\s+/g, ' ').trim();
}

function extractTitle(html: string): string {
  const match = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  if (!match) return '';
  return match[1]
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .trim();
}

function extractOgTags(html: string): Record<string, string> {
  const ogTags: Record<string, string> = {};
  const metaRegex =
    /<meta\s+[^>]*?(?:property|name)=["']og:([a-zA-Z0-9_:.-]+)["'][^>]*?content=["']([^"']*)["'][^>]*?>|<meta\s+[^>]*?content=["']([^"']*)["'][^>]*?(?:property|name)=["']og:([a-zA-Z0-9_:.-]+)["'][^>]*?>/gi;

  let match;
  while ((match = metaRegex.exec(html)) !== null) {
    const key = match[1] || match[4];
    const val = match[2] || match[3];
    if (key && val) {
      ogTags[key] = val.trim();
    }
  }

  const descMatch = html.match(
    /<meta\s+[^>]*?name=["']description["'][^>]*?content=["']([^"']*)["']/i
  );
  if (descMatch && descMatch[1] && !ogTags.description) {
    ogTags.description = descMatch[1].trim();
  }

  return ogTags;
}

function extractJsonLd(html: string): object | null {
  const jsonLdRegex =
    /<script\s+[^>]*?type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let match;
  while ((match = jsonLdRegex.exec(html)) !== null) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed && typeof parsed === 'object') {
        return parsed;
      }
    } catch {
      // ignore malformed block
    }
  }
  return null;
}

const NON_HTML_EXTENSIONS =
  /\.(pdf|zip|tar|gz|7z|hwp|hwpx|doc|docx|xls|xlsx|ppt|pptx|jpg|jpeg|png|gif|bmp|webp|svg|ico|mp3|mp4|avi|mov|wmv|css|js|woff|woff2|ttf|eot)$/i;

function extractLinks(
  html: string,
  currentUrl: string,
  baseHost: string
): string[] {
  const links: string[] = [];
  const hrefRegex = /<a\s+[^>]*?href=["']([^"'#\s]+)["']/gi;
  let match;

  while ((match = hrefRegex.exec(html)) !== null) {
    const rawHref = match[1].trim();
    if (
      !rawHref ||
      rawHref.startsWith('javascript:') ||
      rawHref.startsWith('mailto:') ||
      rawHref.startsWith('tel:')
    ) {
      continue;
    }

    try {
      const parsedUrl = new URL(rawHref, currentUrl);
      if (parsedUrl.hostname !== baseHost) continue;
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') continue;
      if (NON_HTML_EXTENSIONS.test(parsedUrl.pathname)) continue;
      parsedUrl.hash = '';
      links.push(parsedUrl.toString());
    } catch {
      // ignore invalid href
    }
  }

  return links;
}

export async function crawlUnit(options: CrawlOptions): Promise<CrawlResult[]> {
  const maxPages = options.maxPages ?? 10;
  const baseCheck = await assertSafePublicUrl(options.baseUrl);
  if (!baseCheck.ok) {
    return [];
  }

  const parsedBase = baseCheck.parsed;
  const baseOrigin = parsedBase.origin;
  const baseHost = parsedBase.hostname.toLowerCase();

  await enforceSafeHostInterval(baseHost, Math.min(SCAN_MIN_INTERVAL_MS, 1500));
  const robotsTxt = await fetchOriginRobotsTxt(baseOrigin);
  if (robotsTxt === null) {
    // INV-5: robots.txt 조회 실패 시 차단 우회 방지를 위해 수집 중단
    return [];
  }

  if (!isPathAllowedForScanner(robotsTxt, parsedBase.pathname || '/')) {
    return [];
  }

  const results: CrawlResult[] = [];
  const visited = new Set<string>();
  const queue: string[] = [parsedBase.toString()];

  while (queue.length > 0 && results.length < maxPages) {
    const currentUrl = queue.shift()!;
    if (visited.has(currentUrl)) continue;
    visited.add(currentUrl);

    let urlObj: URL;
    try {
      urlObj = new URL(currentUrl);
    } catch {
      continue;
    }

    const pathWithQuery = `${urlObj.pathname || '/'}${urlObj.search || ''}`;
    if (!isPathAllowedForScanner(robotsTxt, pathWithQuery)) {
      continue;
    }

    try {
      await enforceSafeHostInterval(baseHost, 1500);
      const res = await fetch(currentUrl, {
        headers: {
          'User-Agent': SCANNER_UA,
          Accept: 'text/html,application/xhtml+xml',
        },
        redirect: 'manual',
        signal: AbortSignal.timeout(10000),
      });

      if (!res.ok) continue;

      const contentType = res.headers.get('content-type') || '';
      if (
        !contentType.includes('text/html') &&
        !contentType.includes('application/xhtml+xml')
      ) {
        continue;
      }

      const html = await res.text();
      const visibleText = extractVisibleText(html);
      const title = extractTitle(html) || parsedBase.hostname;
      const ogTags = extractOgTags(html);
      const jsonLd = extractJsonLd(html);
      const contentSummary = visibleText.slice(0, 200);
      const contentHash = createHash('sha256')
        .update(visibleText)
        .digest('hex');

      results.push({
        url: currentUrl,
        title,
        contentSummary,
        contentHash,
        ogTags,
        jsonLd,
      });

      options.onProgress?.(results.length);

      if (results.length < maxPages) {
        const foundLinks = extractLinks(html, currentUrl, baseHost);
        for (const link of foundLinks) {
          if (!visited.has(link) && !queue.includes(link)) {
            queue.push(link);
          }
        }
      }
    } catch {
      // ignore page error
    }
  }

  return results;
}
