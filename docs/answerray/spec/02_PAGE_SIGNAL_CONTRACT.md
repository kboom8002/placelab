# 02 · 페이지 신호 계약

정본은 `spec/schema/*.schema.json` 과 `spec/tools/reference_lens1.py` 다. 이 문서는 그 풀이다. `method_version` 은 `aray-lens1-v0.1.0`.

## 1. PageSignal — 한 URL 을 한 번 수집한 결과

| 필드 | 값 | 뜻 |
|---|---|---|
| `method_version` · `collected_at` · `collector_ua` | 필수, 기본값 없음 | 측정 조건 (INV-7). `collector_ua` 는 `SCANNER_UA` 와 같아야 한다 |
| `target_url` · `host` | 문자열 | `host` 는 정부·지자체 도메인이 아니어야 한다 |
| `robots_self_allowed` | 참 · 거짓 · 없음 | 우리 수집기가 그 경로를 읽어도 되는가. 없음 = robots.txt 를 읽지 못함 |
| `robots_search_index` · `robots_user_fetch` · `robots_training` | `open` · `blocked_all` · `blocked_selective` · `no_file` · `undetermined` | 수집기 분류별 선언 (§3) |
| `robots_undetermined_reason` | `robots_timeout` · `robots_5xx` · `robots_unexpected_status` | 판정 불가일 때만, 그리고 그때는 반드시 |
| `sitemap_declared` | 참 · 거짓 | robots.txt 에 `Sitemap:` 이 있는가 |
| `http_status` · `fetch_error` | 수 · 사유 | 본문 요청의 결과. 요청하지 않았으면 `http_status` 는 없음 |
| `body_sha256` · `body_bytes` | 해시 · 수 | 본문은 저장하지 않는다 |
| `metrics` | 개수 11종 | 본문 글자 수, 제목 글자 수, 이미지 수, 대체 글 없는 이미지 수, 스크립트 수, 표 수, 정의 목록 수, PDF 링크 수, noscript 유무, 루트 컨테이너가 비었는가, canonical 유무 |
| `noindex` | 참 · 거짓 · 없음 | `meta robots` 나 `X-Robots-Tag` 의 색인 거절 |
| `jsonld_present` · `jsonld_valid` · `jsonld_types` | | 구조화 데이터의 유무, 파싱 가능 여부, `@type` 목록 |
| `spa_shell_suspected` | 3값 | 자바스크립트 없이는 본문이 거의 비어 있는가 (§5) |
| `image_dominant_suspected` | 3값 | 글보다 이미지 위주인가 (§5) |
| `jsonld_only_numbers` | 숫자 목록 | 구조화 데이터에는 있고 화면 글에는 없는 숫자 |

두지 않는 키: 합산 값, 서열 값, 본문, 영업 표시. 목록은 `spec/policy/banned_terms.json` 의 `forbidden_keys`.

## 2. FactResult — 정본 버전 하나가 그 페이지에 어떻게 있는가

수집 시각에 유효한 정본 버전(`factsAsOf`) 가운데 `source_url` 이 그 페이지인 것마다 한 행.

| 필드 | 뜻 |
|---|---|
| `in_raw_text` | 현재 정본 값이 처음 응답의 글자로 있는가 |
| `in_jsonld` | 현재 정본 값이 구조화 데이터에 있는가 |
| `stale_prev_value_present` | 직전 정본 값만 남아 있고 현재 값은 없는가. 직전 버전이 없으면 `unknown` |
| `readable_as_text` | 현재 값이든 직전 값이든 글자로 읽히는가 (4단계 입력) |

값 대조 규칙:

- 정본 값에 두 자리 이상의 숫자가 있으면, 그 숫자들이 모두 **같은 토큰으로** 글 안에 있어야 한다. 자릿수 쉼표는 무시한다. `18000` 은 `118000` 과 일치하지 않는다.
- 숫자가 없으면 공백을 뺀 문자열 포함으로 본다.
- 이전 값과 현재 값을 나란히 적은 대조 문장("15,000원에서 18,000원으로")은 낡은 것으로 보지 않는다. 사례 `contrast_statement`.
- 한계: 한 자리 숫자, 시각("09:30"), 전화번호는 이 규칙으로 약하게만 대조된다. 값 유형별 정규화는 제품 코드에서 `MapsPropDefinition.valueType` 에 따라 보강하고, 보강하면 `method_version` 을 올린다. `[가설]`

## 3. 수집기 분류

| 분류 | 이름 | 쓰임 |
|---|---|---|
| `search_index` | OAI-SearchBot, PerplexityBot, Claude-SearchBot, Googlebot, Bingbot | 검색 색인 |
| `user_fetch` | ChatGPT-User, Claude-User, Perplexity-User | 사용자 요청으로 가져오기 |
| `training` | GPTBot, ClaudeBot, Google-Extended, CCBot | 학습용 수집 |

- 이름은 코드 상수 한 곳에 두고 출처와 확인일을 주석으로 단다. 확인일 2026-11-28. 이름이 바뀌면 `method_version` 을 올린다.
- 분류 판정: 그 분류의 수집기가 모두 허용이면 `open`, 모두 거부면 `blocked_all`, 섞였으면 `blocked_selective`. robots.txt 가 404·410 이면 `no_file`, 그 밖의 실패는 `undetermined`.
- 사용자 요청 수집기는 일부 사업자가 robots.txt 를 따르지 않을 수 있다고 밝혔다. `robots_user_fetch` 는 선언의 기록일 뿐 실제 접근의 판정이 아니다.
- 이 이름들은 robots.txt 해석과 P2 실행물에만 쓴다. 화면 문구에는 쓰지 않는다 (개념서 MAPS-INV-11).

## 4. robots.txt 해석 규칙

- 그룹 선택: 수집기 이름이 일치하는 그룹이 있으면 그것만, 없으면 `*` 그룹. 같은 이름의 그룹이 여러 개면 합친다. 이름은 대소문자를 가리지 않는다.
- 규칙 선택: 경로에 맞는 패턴 가운데 가장 긴 것이 이긴다. 길이가 같으면 허용이 이긴다. `*` 와 끝의 `$` 를 지원한다. 빈 `Disallow:` 는 제한 없음이다.
- 사례 10건: `spec/fixtures/robots/cases.json`.
- 기존 `isAllowedByRobotsTxt` 는 `Disallow: /` 만 본다. 렌즈 1 은 이 규칙의 새 해석기를 쓴다. 기존 함수는 고치지 않는다 (WP00 F-8).

## 5. 임계값 `[가설]`

| 신호 | 조건 | 값 |
|---|---|---|
| `spa_shell_suspected = yes` | 본문 글자 수 < 200, 스크립트 1개 이상, 루트 컨테이너(`#root` · `#app` · `#__next` · `#__nuxt`)에 글자 없음 | 세 조건 모두 |
| `image_dominant_suspected = yes` | 본문 글자 수 < 400, 이미지 3개 이상, 대체 글(10자 이상) 없는 이미지가 절반 이상 | 세 조건 모두 |

근거 없이 정한 출발값이다. AWP05 에서 실제 테넌트 페이지로 다시 맞춘다. 본문을 받지 못했으면 둘 다 `unknown`.

## 6. 버전

- 임계값, 수집기 이름, 대조 규칙, 지표 키를 바꾸면 `method_version` 을 올린다.
- 버전이 다른 신호는 기본적으로 비교하지 않는다. 전후 비교(spec/05 §4)는 같은 버전끼리만 한다.

## 7. 제품 코드의 계약 (Zod)

`lib/maps/signals/contract.ts` 에 아래 형태로 둔다. 스키마 파일과 어긋나면 스키마 파일이 정본이다.

```ts
import { z } from 'zod';
import { SCANNER_UA } from '@/lib/constants/scanner';

export const ARAY_LENS1_METHOD_VERSION = 'aray-lens1-v0.1.0' as const;

export const Tri = z.enum(['yes', 'no', 'unknown']);
export type Tri = z.infer<typeof Tri>;

export const RobotsClassVerdict = z.enum([
  'open', 'blocked_all', 'blocked_selective', 'no_file', 'undetermined',
]);

export const PageSignalMetrics = z.object({
  body_text_chars: z.number().int().nonnegative(),
  title_chars: z.number().int().nonnegative(),
  img_count: z.number().int().nonnegative(),
  img_without_alt_count: z.number().int().nonnegative(),
  script_count: z.number().int().nonnegative(),
  table_count: z.number().int().nonnegative(),
  dl_count: z.number().int().nonnegative(),
  pdf_link_count: z.number().int().nonnegative(),
  noscript_present: z.boolean(),
  root_container_empty: z.boolean(),
  canonical_present: z.boolean(),
}).strict();

export const PageSignal = z.object({
  method_version: z.string().regex(/^aray-lens1-v\d+\.\d+\.\d+$/),
  collector_ua: z.literal(SCANNER_UA),
  target_url: z.string().regex(/^https?:\/\//),
  host: z.string().refine((h) => !/(\.go\.kr|\.gov|\.korea\.kr)$/i.test(h)),
  collected_at: z.string().datetime(),
  robots_self_allowed: z.boolean().nullable(),
  robots_search_index: RobotsClassVerdict,
  robots_user_fetch: RobotsClassVerdict,
  robots_training: RobotsClassVerdict,
  robots_undetermined_reason: z
    .enum(['robots_timeout', 'robots_5xx', 'robots_unexpected_status'])
    .nullable(),
  sitemap_declared: z.boolean(),
  http_status: z.number().int().min(100).max(599).nullable(),
  fetch_error: z
    .enum([
      'robots_disallowed_self', 'robots_undetermined', 'timeout', 'dns', 'tls',
      'too_many_redirects', 'blocked_address', 'too_large', 'unsupported_content_type',
    ])
    .nullable(),
  body_sha256: z.string().regex(/^[0-9a-f]{64}$/).nullable(),
  body_bytes: z.number().int().nonnegative().nullable(),
  metrics: PageSignalMetrics.nullable(),
  noindex: z.boolean().nullable(),
  jsonld_present: z.boolean().nullable(),
  jsonld_valid: z.boolean().nullable(),
  jsonld_types: z.array(z.string()),
  spa_shell_suspected: Tri,
  image_dominant_suspected: Tri,
  jsonld_only_numbers: z.array(z.string().regex(/^\d+$/)),
}).strict().superRefine((s, ctx) => {
  const undetermined = [s.robots_search_index, s.robots_user_fetch, s.robots_training].includes('undetermined');
  if (undetermined !== (s.robots_undetermined_reason !== null)) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['robots_undetermined_reason'],
      message: '판정 불가와 사유는 함께 있어야 한다',
    });
  }
  if (
    s.robots_self_allowed === false &&
    (s.http_status !== null || s.body_sha256 !== null || s.fetch_error !== 'robots_disallowed_self')
  ) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['fetch_error'],
      message: '우리 수집기를 거부했으면 본문을 받지 않았어야 한다',
    });
  }
});
export type PageSignal = z.infer<typeof PageSignal>;
```

이 코드는 2026-11-28 에 저장소 밖에서 타입 검사를 했고, 사례 11건의 `page_signal` 을 모두 받아들이며 `PageSignal_*` 반례 8건을 모두 거절한다. 나머지 세 계약(FactResult · CauseSignalTri · Diagnosis)도 스키마 파일대로 같은 방식으로 쓴다. 반례 15건이 모두 거절돼야 한다.
