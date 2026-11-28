# AWP02 · 렌즈 1 수집기 (ADR-0035)

- 상태: `planned` · 선행: AWP01 게이트, 열린 항목 O-5 · O-6 · O-7 결정
- 요구: ARAY-R05 ~ R10 · 게이트: G-A2 (spec/07)
- 범위: 순수 해석 모듈, 주소 검사, 요청기, 작업 실행 경로. 화면은 없다.

## 건드리는 파일

| 파일 | 내용 |
|---|---|
| `lib/maps/signals/robots.ts` | 그룹 선택, 가장 긴 일치, `*` · `$`, 분류별 판정 (spec/02 §3 · §4) |
| `lib/maps/signals/html-extract.ts` | 본문 글, 지표 11종, `noindex`, 구조화 데이터 |
| `lib/maps/signals/fact-match.ts` | 숫자 토큰, 값 대조, FactResult |
| `lib/maps/signals/lens1.ts` | 요청 결과들을 받아 PageSignal + FactResult[] 를 조립 |
| `lib/maps/signals/address-guard.ts` | 호스트 등록 여부, 정부 도메인, 주소 대역 |
| `lib/maps/signals/fetcher.ts` | robots·본문 요청. `fetch` 주입, 수동 리다이렉트, 크기·형식 제한 |
| `app/api/ops-maps/signals/run/route.ts` | 운영자 권한. `maps_jobs` 에서 `page_signal_collect` 를 꺼내 실행 |
| `tests/invariants/answerray-signals.test.ts` | 사례 11건, robots 10건, 요청 0건 검사들 |
| `package.json` · `pnpm-lock.yaml` | O-6 에서 HTML 해석기를 더하기로 한 경우에만 |

## 완료 정의

- 순수 모듈(`robots` · `html-extract` · `fact-match` · `lens1`)의 출력이 `spec/fixtures/cases/*/expected.json` 의 `page_signal` · `fact_results` 와 **키와 값이 모두 같다.** 다르면 구현을 고친다. 기대값이 틀렸다고 판단되면 고치지 말고 보고한다.
- 주입한 `fetch` 로 센 요청 수: 정부 도메인 0, 미등록 호스트 0, 내부 주소 0, 우리 수집기 거부 시 본문 0, robots 판정 불가 시 본문 0.
- 모든 요청의 `User-Agent` 가 `SCANNER_UA`.
- 간격과 하루 상한이 `lib/constants/scanner.ts` 의 값으로 지켜진다.
- 실제 외부 사이트로의 요청은 이 작업 묶음에서 하지 않는다. 첫 실수집은 운영자가 따로 승인한다.

## 금지

헤드리스 브라우저와 그 의존, 다른 수집기 이름, 프록시, 재시도로 차단 넘기, 사이트 내 링크 따라가기, 본문 저장, `lib/jeongdap/cited-page-fetcher.ts` 의 기존 함수 수정(F-8 · F-9 는 별도 결정), `inv-5-no-bypass.test.ts` 수정.

## 되돌리기

새 파일 삭제. 마이그레이션 변경 없음. 의존을 더했으면 `package.json` 원복.
