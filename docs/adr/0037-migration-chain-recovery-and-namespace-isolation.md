# ADR-0037 · 미적용 마이그레이션 체인 복구 및 도메인 테이블 네임스페이스 격리

- **상태**: 채택
- **일자**: 2026-11-28
- **관련 문서**: `AGENTS.md` §2.3 · §5, [`ADR-0022`](./0022-single-unit-master.md), [`ADR-0033`](./0033-prepost-measurement-api.md), `docs/PRD.md` FR-113 · FR-123 · FR-124

## 맥락
원격 운영 DB(`ugvbuczptstqukbzpbsm`)와 로컬 클린 Postgres 16을 대조 감사한 결과, 원격 DB에는 `20260905000016_complete_rls.sql`까지만 반영되어 있고 이후 15개 마이그레이션은 아래 구문 충돌로 인해 단 한 번도 적용되지 못한 채 멈춰 있었다.
1. `20260905000017_cron_schedules.sql`이 `pg_cron` 스키마 존재 확인 없이 `cron.schedule(...)`을 호출해 로컬·검증 DB에서 즉시 실패함.
2. `20260907000020_policy_theme_lab.sql`이 이미 `000012`에서 생성된 시민 자유 질문 테이블 `public.questions`와 동일한 이름으로 다른 스키마의 `create table if not exists questions`를 호출한 뒤 존재하지 않는 `life_topic` 인덱스 생성에서 즉시 실패함.
3. `20261017000002_jeongdap_phase1_core.sql`이 기존 `population` enum 대신 미정의 `population_type`을 참조하고, `units_sgg_only_local` 제약이 `'metro'`·`'basic'` 분리를 가로막음.
4. 차기 확장 팩 초안(`gap-service`, `aem-rating-core`) 또한 `public.corrections`, `public.method_versions`와 테이블명 충돌을 안고 있으며, 깨진 서브모듈 `kbizlab/`이 동일 원격 DB URL을 가리키며 코어 테이블 덮어쓰기 위험을 유발함.

## 결정
1. **기적용 마이그레이션(`000001` ~ `000016`) 절대 보존.** 원격 DB에 이미 적용된 16개 초기 마이그레이션과 보존 데이터는 단 1바이트도 수정하지 않는다 (`AGENTS.md` §2.3 준수).
2. **미적용 깨진 구간(`000017`, `000020`, `20261017000002`)의 최소 복구 및 브리지 삽입.**
   - `20260905000017`은 `pg_namespace` `cron` 존재 확인 가드로 감싸고, `20261017000000_population_type_bridge.sql`을 신규 삽입해 `20261017000002`를 무수정 통과시킨다.
   - `20260907000020`의 정제 질문 테이블은 `theme_questions`로 명칭을 분리해 `public.questions`(`000012`)의 스키마와 RLS(`approved = true`)가 훼손되지 않게 한다.
3. **신규 트랙 네임스페이스 접두어 강제.**
   - 외부 격차 서비스의 브랜드 정정 테이블은 `svc_corrections`(`public.corrections`와 분리), 정동 평정 방법론 테이블은 `aem_method_versions`(`public.method_versions`와 분리)로 격리한다.
4. **오염원 영구 격리.** `supabase/migrations/combined_migration.sql`은 아카이브로 이관하고, 깨진 서브모듈 `kbizlab` gitlink와 중복 `.env.local`을 비활성화·격리한다.

## 근거
- 이미 적용된 이력은 보존하면서 한 번도 실행에 성공하지 못한 사문(死文) 구문 오류와 이름 충돌을 바로잡아야만 클린 DB 재현성과 원격 `db push`가 동시에 성립한다.
- PostgreSQL에서 동일 테이블에 서로 다른 트랙의 `PERMISSIVE` SELECT 정책이 겹치면 `OR` 조건으로 결합되어 미검수 데이터가 유출될 수 있으므로 물리적 테이블 분리가 유일하게 안전하다.

## 결과
- `000001`부터 최신 마이그레이션까지 단일 체인으로 무오류 실행되며, 모든 `public` 테이블에 100% RLS가 적용된다.
