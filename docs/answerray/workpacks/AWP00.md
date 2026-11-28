# AWP00 · 기준선 실측과 결정 (읽기 전용)

- 상태: `planned` · 선행: 없음
- 요구: ARAY-R00 · 게이트: G-A0 (spec/07)
- 범위: `WP00_BASELINE_AUDIT.md` §3 의 실측 항목 7개를 실제 환경에서 채우고, 발견 사항 F-2 · F-4 · F-5 와 열린 항목 O-1 ~ O-7 을 사람이 결정할 수 있게 정리한다.
- 건드리는 파일: `docs/answerray/WP00_BASELINE_AUDIT.md` (§3 기록, §4 결정 칸), `docs/answerray/traceability/answerray_requirements.csv`
- 코드·스키마 변경: 없음. 운영 DB 에는 `select` 만 한다.

## 할 일

1. `pnpm test:invariants` 를 돌려 현재 통과 수를 기록한다 (기준선).
2. `python3 docs/answerray/spec/tools/validate_answerray.py` 가 `errors: 0` 으로 끝나는지 확인한다. `jsonschema` 가 없으면 설치 방법만 보고한다.
3. 실제 DB(로컬 또는 스테이징)에서:
   - `supabase_migrations.schema_migrations` 에 `20261023000001` 이 있는가
   - `select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relname like 'maps\_%' order by 1;`
   - `select table_name, grantee, privilege_type from information_schema.role_table_grants where table_name like 'maps\_%' and grantee in ('anon', 'authenticated') order by 1, 2;`
   - `maps_*` 테이블별 행 수
4. `/studio` 무료 점검을 한 번 실행해 결과 화면에 예시 표시가 있는지 본다 (F-2).
5. F-4 에 대한 조치안을 쓴다: 12개 테이블 각각에 대해 "RLS 를 켜고 정책 없이 서버 전용" 또는 "RLS 를 켜고 읽기 정책" 중 하나. 마이그레이션은 쓰지 않는다. 결정이 나면 AWP01 의 첫 PR 로 따로 낸다.
6. O-1 ~ O-7 각각에 기본안과 근거를 한 줄씩 정리해 결정을 요청한다.

## 금지

운영 DB 쓰기, 마이그레이션 작성, 코드 수정, 실제 테넌트 도메인으로의 요청.

## 되돌리기

문서 변경뿐이다. `git checkout docs/answerray/WP00_BASELINE_AUDIT.md`.
