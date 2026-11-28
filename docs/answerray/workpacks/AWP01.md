# AWP01 · 신호 계약과 저장 (ADR-0034 · 0035)

- 상태: `planned` · 선행: AWP00 게이트, ADR-0034 ~ 0036 채택, FR-107 ~ 112 반영
- 요구: ARAY-R01 ~ R04 · 게이트: G-A1 (spec/07)
- 범위: Zod 계약, 신호 원장 마이그레이션, 저장 계층, 신규 불변식 테스트의 뼈대.

## 건드리는 파일

| 파일 | 내용 |
|---|---|
| `supabase/migrations/<날짜>_answerray_page_signals.sql` | `db/2026xxxx_answerray_page_signals_draft.sql` 을 날짜를 붙여 옮긴다. 내용을 바꾸면 사유를 보고한다 |
| `lib/maps/signals/contract.ts` | spec/02 §7. 스키마 파일의 두 조건을 `superRefine` 으로 |
| `lib/maps/signals/bot-classes.ts` | 수집기 분류 상수, 출처·확인일 주석 |
| `lib/maps/signals/repository.ts` | `insertPageSignal`(신호 1행 + 사실 대조 N행, 한 트랜잭션), `listSignalsForTenant`(구성원 확인 뒤). 서버 전용 |
| `lib/maps/signals/index.ts` | 내보내기 |
| `tests/invariants/answerray-signals.test.ts` | 반례 15건 거절, 금지 키, 가져오기 방향 |
| `tests/invariants/run-all.ts` | 등록 두 줄 (`patches/run-all_registration.md`) |
| `docs/PRD.md` · `docs/adr/README.md` | `patches/` 의 추가안 반영 (승인된 경우) |

`lib/maps/core/**`, `lib/maps/billing/**`, 기존 마이그레이션은 열지 않는다.

## 완료 정의

- 마이그레이션이 로컬 DB 에 적용되고, 파일 끝의 되돌리기 절차로 원래대로 돌아간다.
- G-A1 의 검사 항목이 테스트나 SQL 출력으로 증명된다.
- `repository.ts` 가 클라이언트 번들에 들어가지 않는다.
- 초안은 2026-11-28 에 임시 Postgres 16 에서 실제 MAPS 마이그레이션 위에 적용해 제약·트리거·RLS 를 확인했다. Supabase 환경에서는 확인하지 않았다. `auth.uid()` 와 기본 권한이 다를 수 있으니 로컬 Supabase 에서 다시 본다.

## 금지

본문 열 추가, 합산 열 추가, 기본값으로 측정 조건 채우기, 쓰기 RLS 정책, `maps_billing_*` 참조, 공익 트랙 테이블 참조.

## 되돌리기

마이그레이션 down(초안 끝의 주석), 새 파일 삭제, `run-all.ts` 두 줄 제거.
