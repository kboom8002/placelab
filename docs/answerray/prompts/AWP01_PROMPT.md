# AWP01 작업 지시 · 신호 계약과 저장 (ADR-0034 · 0035)

`kplacelab` 저장소에서 `AGENTS.md`, `docs/answerray/AGENTS_addendum.md`, `adr/0034` · `0035`, `spec/01` · `02` · `07`, `db/2026xxxx_answerray_page_signals_draft.sql`, `workpacks/AWP01.md` 를 읽고 **계획을 제시한 뒤 승인을 기다린다.** 계획에는 건드릴 파일 목록, 테스트 목록, 되돌리는 법이 있어야 한다.

구속: `AGENTS.md` INV-5 · 7 · 9 · 17, ARAY-INV-01 ~ 04 · 09, ADR-0026 · 0027.

범위: Zod 계약(`lib/maps/signals/contract.ts`), 수집기 분류 상수, 신호 원장 마이그레이션(초안을 날짜를 붙여 옮김), 저장 계층(서버 전용), `tests/invariants/answerray-signals.test.ts` 의 뼈대와 `run-all.ts` 등록.

순서: 테스트 먼저(반례 15건 거절, 금지 키, 가져오기 방향) → 계약 → 마이그레이션을 로컬 DB 에 적용하고 되돌려 봄 → 저장 계층.

게이트: G-A1. `python3 docs/answerray/spec/tools/validate_answerray.py` 가 `errors: 0`, `pnpm test:invariants` 전부 통과, 마이그레이션 적용·되돌리기의 SQL 출력을 증거로.

금지: 본문 열, 합산 열, 측정 조건의 기본값, 쓰기 RLS 정책, `maps_billing_*` 과 공익 트랙 테이블 참조, 기존 마이그레이션 수정, `lib/maps/core/**` 수정.

보고: spec/07 의 보고 양식. 초안 SQL 과 다르게 쓴 곳이 있으면 사유.
