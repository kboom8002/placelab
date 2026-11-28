// lib/maps/signals/html-extract.ts
// 무자바스크립트 원본 HTML 지표·메타·JSON-LD 추출기 (순수 모듈)
// 출처: docs/answerray/spec/02_PAGE_SIGNAL_CONTRACT.md §1 · §5, reference_lens1.py
// 주의 (ARAY-INV-02, Semgrep aray-no-body-store): 추출된 가시 문자열은 정본 값 대조용 메모리 임시값이며
// 저장하거나 PageSignal 에 포함하지 않는다.

import { Parser } from 'htmlparser2';
import type { PageSignalMetrics } from './contract';

// [가설] 임계값 — spec/02 §5. 변경 시 ARAY_LENS1_METHOD_VERSION 을 함께 올린다 (ARAY-INV-09).
export const SPA_TEXT_MAX_CHARS = 200;
export const IMG_TEXT_MAX_CHARS = 400;
export const IMG_MIN_COUNT = 3;
export const IMG_NO_ALT_RATIO = 0.5;

const ROOT_CONTAINER_IDS = new Set(['root', 'app', '__next', '__nuxt']);
const VOID_TAGS = new Set([
  'img',
  'meta',
  'link',
  'br',
  'hr',
  'input',
  'source',
  'wbr',
  'area',
  'base',
  'col',
  'embed',
  'param',
  'track',
]);

const NUMERIC_LEAF_RE =
  /^[\s₩$]*(\d[\d,]*)(\.\d+)?\s*(원|KRW|krw|%)?\s*$/;

export interface ExtractedPageSummary {
  /** 정본 대조에만 쓰이고 버려지는 가시 본문 텍스트 (저장·외부 반환 금지) */
  visibleText: string;
  jsonldText: string;
  jsonldNumbers: string[];
  metrics: PageSignalMetrics;
  metaNoindex: boolean;
  jsonldPresent: boolean;
  jsonldValid: boolean;
  jsonldTypes: string[];
}

function codePointLength(str: string): number {
  return Array.from(str).length;
}

function* walkNumericLeaves(node: unknown): Generator<string> {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      yield* walkNumericLeaves(item);
    }
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (!k.startsWith('@')) {
        yield* walkNumericLeaves(v);
      }
    }
    return;
  }
  if (typeof node === 'number') {
    yield Number.isInteger(node) ? String(node) : String(node);
    return;
  }
  if (typeof node === 'string') {
    const m = NUMERIC_LEAF_RE.exec(node);
    if (m) {
      yield m[1].replace(/,/g, '');
    }
  }
}

function* walkStrings(node: unknown): Generator<string> {
  if (node === null || node === undefined || typeof node === 'boolean') {
    return;
  }
  if (Array.isArray(node)) {
    for (const item of node) {
      yield* walkStrings(item);
    }
    return;
  }
  if (typeof node === 'object') {
    for (const [k, v] of Object.entries(node as Record<string, unknown>)) {
      if (!k.startsWith('@')) {
        yield* walkStrings(v);
      }
    }
    return;
  }
  if (typeof node === 'string' || typeof node === 'number') {
    yield String(node);
  }
}

function* walkTypes(node: unknown): Generator<string> {
  if (node === null || node === undefined) return;
  if (Array.isArray(node)) {
    for (const item of node) {
      yield* walkTypes(item);
    }
    return;
  }
  if (typeof node === 'object') {
    const rec = node as Record<string, unknown>;
    const t = rec['@type'];
    if (typeof t === 'string') {
      yield t;
    } else if (Array.isArray(t)) {
      for (const x of t) {
        if (typeof x === 'string') yield x;
      }
    }
    for (const v of Object.values(rec)) {
      yield* walkTypes(v);
    }
  }
}

export function extractPage(htmlContent: string): ExtractedPageSummary {
  const stack: string[] = [];
  const textChunks: string[] = [];
  const titleChunks: string[] = [];
  let pendingBodyRun = '';

  let img = 0;
  let imgNoAlt = 0;
  let script = 0;
  let table = 0;
  let dl = 0;
  let pdf = 0;
  let metaNoindex = false;
  let canonical = false;
  let noscript = false;

  const jsonldBlocks: string[] = [];
  let currentJsonld: string[] = [];
  let inJsonld = false;

  const activeRootDepths = new Map<string, number>();
  const rootTextChars = new Map<string, number>();

  const flushPendingBodyRun = () => {
    if (pendingBodyRun.length === 0) return;
    textChunks.push(pendingBodyRun);
    const trimmedLen = codePointLength(pendingBodyRun.trim());
    for (const rid of activeRootDepths.keys()) {
      rootTextChars.set(rid, (rootTextChars.get(rid) ?? 0) + trimmedLen);
    }
    pendingBodyRun = '';
  };

  const parser = new Parser(
    {
      onopentag(rawName, attribs) {
        flushPendingBodyRun();
        const tag = rawName.toLowerCase();

        if (tag === 'img') {
          img += 1;
          const alt = (attribs.alt ?? '').trim();
          if (codePointLength(alt) < 10) {
            imgNoAlt += 1;
          }
          return;
        }

        if (tag === 'meta') {
          const mName = (attribs.name ?? '').toLowerCase();
          const mContent = (attribs.content ?? '').toLowerCase();
          if (
            (mName === 'robots' || mName === 'googlebot') &&
            mContent.includes('noindex')
          ) {
            metaNoindex = true;
          }
          return;
        }

        if (tag === 'link') {
          if ((attribs.rel ?? '').toLowerCase() === 'canonical') {
            canonical = true;
          }
          return;
        }

        if (VOID_TAGS.has(tag)) {
          return;
        }

        if (tag === 'script') {
          script += 1;
          inJsonld =
            (attribs.type ?? '').toLowerCase() === 'application/ld+json';
          currentJsonld = [];
        } else if (tag === 'table') {
          table += 1;
        } else if (tag === 'dl') {
          dl += 1;
        } else if (tag === 'noscript') {
          noscript = true;
        } else if (tag === 'a') {
          const hrefPath = (attribs.href ?? '').toLowerCase().split('?')[0];
          if (hrefPath.endsWith('.pdf')) {
            pdf += 1;
          }
        }

        const elemId = attribs.id ?? '';
        if (ROOT_CONTAINER_IDS.has(elemId)) {
          activeRootDepths.set(elemId, stack.length);
          rootTextChars.set(elemId, 0);
        }

        stack.push(tag);
      },

      ontext(data) {
        if (inJsonld) {
          currentJsonld.push(data);
          return;
        }
        if (stack.includes('script') || stack.includes('style')) {
          return;
        }
        if (stack.includes('title')) {
          titleChunks.push(data);
          return;
        }
        if (stack.includes('body')) {
          pendingBodyRun += data;
        }
      },

      oncomment() {
        flushPendingBodyRun();
      },

      onclosetag(rawName) {
        flushPendingBodyRun();
        const tag = rawName.toLowerCase();
        if (VOID_TAGS.has(tag)) {
          return;
        }

        if (tag === 'script' && inJsonld) {
          jsonldBlocks.push(currentJsonld.join(''));
          inJsonld = false;
        }

        if (stack.includes(tag)) {
          while (stack.length > 0 && stack.pop() !== tag) {
            // 일치하는 여는 태그까지 스택 정리
          }
        }

        for (const [rid, depth] of Array.from(activeRootDepths.entries())) {
          if (stack.length <= depth) {
            activeRootDepths.delete(rid);
          }
        }
      },
    },
    {
      decodeEntities: true,
      lowerCaseTags: true,
      lowerCaseAttributeNames: true,
    }
  );

  parser.write(htmlContent);
  parser.end();
  flushPendingBodyRun();

  const visibleText = textChunks.join(' ').replace(/\s+/g, ' ').trim();
  const titleText = titleChunks.join('').trim();

  const jsonldDocs: unknown[] = [];
  let allJsonldValid = true;
  for (const block of jsonldBlocks) {
    try {
      jsonldDocs.push(JSON.parse(block));
    } catch {
      allJsonldValid = false;
    }
  }

  const jsonldStrings: string[] = [];
  const numSet = new Set<string>();
  const typeSet = new Set<string>();

  for (const doc of jsonldDocs) {
    for (const s of walkStrings(doc)) {
      jsonldStrings.push(s);
    }
    for (const n of walkNumericLeaves(doc)) {
      if (n.length >= 2) numSet.add(n);
    }
    for (const t of walkTypes(doc)) {
      typeSet.add(t);
    }
  }

  const rootContainerEmpty =
    rootTextChars.size > 0
      ? Array.from(rootTextChars.values()).some((c) => c === 0)
      : false;

  return {
    visibleText,
    jsonldText: jsonldStrings.join(' '),
    jsonldNumbers: Array.from(numSet).sort(),
    metrics: {
      body_text_chars: codePointLength(visibleText),
      title_chars: codePointLength(titleText),
      img_count: img,
      img_without_alt_count: imgNoAlt,
      script_count: script,
      table_count: table,
      dl_count: dl,
      pdf_link_count: pdf,
      noscript_present: noscript,
      root_container_empty: rootContainerEmpty,
      canonical_present: canonical,
    },
    metaNoindex,
    jsonldPresent: jsonldBlocks.length > 0,
    jsonldValid: jsonldBlocks.length > 0 && allJsonldValid,
    jsonldTypes: Array.from(typeSet).sort(),
  };
}
