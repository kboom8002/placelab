# 03 · 렌즈 1 수집기

한 번의 수집은 아래 순서를 따른다. 앞 단계에서 멈추면 뒤 단계의 요청은 나가지 않는다.

## 1. 절차

| 순서 | 하는 일 | 멈추는 경우와 기록 |
|---|---|---|
| 1 | 테넌트 확인: `eligibility_status = 'approved'` | 아니면 수집하지 않는다. 행을 남기지 않는다 |
| 2 | 호스트 확인: 테넌트의 `primary_domain` 또는 엔티티 `officialDomains` 와 같거나 그 하위인가. `checkMapsEligibility` 의 도메인 규칙 통과 | 아니면 거절 (`BLOCKED_HOST_NOT_REGISTERED` · `BLOCKED_PUBLIC_DOMAIN_SUFFIX`). 행을 남기지 않는다 |
| 3 | 호출 한도: 호스트당 1.5초 간격, 하루 60회 | 넘으면 작업을 뒤로 미룬다 |
| 4 | 주소 검사: 이름 해석으로 얻은 주소 전부가 허용 대역인가 | 아니면 `fetch_error = blocked_address` |
| 5 | robots.txt 요청 (`SCANNER_UA`, 10초) | 200 → 해석. 404·410 → `no_file`. 그 밖 → `undetermined` + 사유, **본문을 요청하지 않는다** (`robots_undetermined`) |
| 6 | 우리 수집기 허용 여부 | 거부면 **본문을 요청하지 않는다** (`robots_disallowed_self`) |
| 7 | 본문 요청 (`SCANNER_UA`, 10초, 리다이렉트는 직접 따라가며 최대 3회, 홉마다 2·4 다시 검사) | 2MB 초과 `too_large` `[가설]`, HTML 이 아니면 `unsupported_content_type` |
| 8 | 해석: 본문 글, 지표, `noindex`, 구조화 데이터 | 200 이 아니면 해석하지 않는다 |
| 9 | 정본 대조: 수집 시각에 유효한 정본 버전마다 FactResult | 본문이 없으면 전부 `unknown` |
| 10 | 저장: `maps_page_signals` 1행 + `maps_page_signal_facts` N행 (서버 역할, 한 트랜잭션) | — |

상수는 `lib/constants/scanner.ts` 의 `SCANNER_UA` · `CITED_PAGE_MIN_INTERVAL_MS` · `CITED_PAGE_DAILY_HOST_LIMIT` · `SCAN_MAX_REDIRECTS` · `SCAN_TIMEOUT_MS` 를 그대로 쓴다. 새 값을 만들지 않는다.

## 2. 주소 검사

- 스킴은 `http` · `https`, 포트는 80 · 443 만.
- 거절 대역: `0.0.0.0/8`, `10.0.0.0/8`, `100.64.0.0/10`, `127.0.0.0/8`, `169.254.0.0/16`, `172.16.0.0/12`, `192.168.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`, IPv4 를 담은 IPv6 주소는 풀어서 같은 검사.
- 검사한 주소로만 연결한다. 검사와 연결 사이에 이름을 다시 해석하지 않는다.
- 리다이렉트는 자동으로 따라가지 않는다(`redirect: 'manual'`). 다음 주소마다 호스트 확인과 주소 검사를 다시 한다. 등록 도메인 밖으로 나가는 리다이렉트는 따라가지 않고 `too_many_redirects` 가 아닌 `blocked_address` 로 기록한다.

## 3. 모듈 배치

```
lib/maps/signals/
  contract.ts        Zod 계약, 타입 (spec/02 §7)
  bot-classes.ts     수집기 분류 상수 (출처·확인일 주석)
  robots.ts          parseRobots, isAllowed, robotsVerdicts          순수
  html-extract.ts    extractPage → 지표·noindex·구조화 데이터          순수
  fact-match.ts      numberTokens, valueInText, factResult           순수
  lens1.ts           assemblePageSignal(입력들) → PageSignal + FactResult[]   순수
  address-guard.ts   호스트·주소 검사                                   I/O (dns)
  fetcher.ts         robots·본문 요청 (fetch 주입 가능)                  I/O
  repository.ts      저장·조회 (createAdminClient, 서버 전용)            I/O
  to-cause-signal.ts 신호 → 원인 신호 3값 (spec/04)                    순수
  index.ts
```

- 순수 모듈은 `fetch` 도 DB 도 모른다. 픽스처 테스트는 순수 모듈만으로 돈다.
- `repository.ts` 는 `server-only` 로 표시하고 클라이언트 번들에 들어가지 않게 한다.
- HTML 해석기는 열린 항목 O-6 의 결정을 따른다. 정규식만으로 태그를 세지 않는다.

## 4. 실행

- 작업은 `maps_jobs` 에 `job_type = 'page_signal_collect'`, `payload = { entityId, urls[] }` 로 넣는다.
- 노드 런타임의 Route Handler(`/api/ops-maps/signals/run`, 운영자 권한)가 `FOR UPDATE SKIP LOCKED` 로 작업을 꺼내 실행한다. 한 번에 호스트 하나, URL 은 정본 `source_url` 과 그 호스트의 `/robots.txt` 뿐이다. 사이트를 따라다니며 수집하지 않는다.
- 결제 상태를 읽지 않는다. 작업을 넣을 수 있는지(쿼터)는 넣는 쪽에서 판단하고, 수집기는 관여하지 않는다 (ADR-0027).

## 5. 참조 구현과의 대응

| 참조 구현 (`reference_lens1.py`) | 제품 코드 |
|---|---|
| `parse_robots` · `is_allowed` · `robots_verdicts` | `robots.ts` |
| `extract_page` | `html-extract.ts` |
| `number_tokens` · `value_in_text` | `fact-match.ts` |
| `collect` (요청 결과를 입력으로 받는 부분) | `lens1.ts` |
| `to_cause_signal` · `diagnose_tri` | `to-cause-signal.ts`, `lib/maps/core/cause-diagnosis.ts` |
| `artifact_numbers_outside_ledger` | `lib/maps/signals/artifacts/ledger-guard.ts` (spec/05) |

제품 코드의 픽스처 테스트는 `spec/fixtures/cases/*/expected.json` 과 **같은 결과**를 내야 한다.

## 6. 한계 (화면에 표시)

- 자바스크립트를 실행하지 않는다. 렌더 뒤에만 나타나는 본문은 보지 못한다.
- 이미지 안의 글자를 읽지 않는다.
- 수집기 이름에 따라 다른 내용을 주는 사이트의 차이는 보지 못한다. 우리 이름으로만 요청하기 때문이다.
- robots.txt 의 선언을 읽을 뿐, 각 사업자의 수집기가 실제로 어떻게 동작하는지는 확인하지 않는다.
