# KPlaceLab 2.0 되돌리기 및 비상 중지 절차 (`ROLLBACK.md`)

- **대상 마이그레이션**: `supabase/migrations/20261218000001_kplacelab_2_0_core.sql`
- **대상 운영 경로**: `/kbrandlab/v2`, `/api/kbrandlab/v2/**`, `/api/ops/kplacelab2`
- **기존 테이블 및 `DAV-1` 보존 원칙**: 본 롤백은 신규 `kpl2_*` 스키마와 2.0 실행 경로만 되돌리며, 기존 `jeongdap` 원장 및 `/api/v1/probes` (`DAV-1`) 계약에는 영향을 주지 않는다.

---

## 1. 운영 비상 중지 (코드·DB 변경 없이 즉시 차단)

1. `ops_admin` 또는 `admin` 권한으로 `PATCH /api/ops/kplacelab2` 호출 (또는 `OpsKillSwitchController` 활성화):
   - 전체 신규 실행 중단: `{ "action": "kill_all", "reason": "..." }`
   - 특정 연구 중단: `{ "action": "kill_study", "studyId": "<id>", "reason": "..." }`
   - 특정 공급자 중단: `{ "action": "kill_provider", "providerId": "<id>", "reason": "..." }`
2. 진행 중인 워커는 다음 체크포인트에서 신규 슬롯 디스패치를 중지하고 `STOPPED_BY_KILL_SWITCH` (`PAUSED` / `CANCELLED`) 상태로 안전 전이하며, 예약된 미사용 예산은 원장에 환입된다.
3. 기 발행 스냅샷을 무효화해야 할 경우 `POST /api/kbrandlab/v2/studies/[id]/remeasure` 또는 `retractSnapshot(...)` 을 통해 `retracted=true` 및 `retractedReason` 을 기록하고(원장 행 삭제 금지), 대체 스냅샷을 `supersedesSnapshotId` 로 연결한다.

---

## 2. 데이터베이스 마이그레이션 되돌리기 SQL (역순 실행)

> **주의**: `20261218000001_kplacelab_2_0_core.sql` 은 아직 운영 DB에 적용되지 않았다. 향후 스테이징/운영에 적용한 뒤 되돌릴 때만 아래 역순 스크립트를 새 복구 마이그레이션으로 작성하거나 트랜잭션 내에서 실행한다. **원본 마이그레이션 파일 자체를 삭제/변조하지 않는다.**

```sql
BEGIN;

-- 1. RPC 함수 제거
DROP FUNCTION IF EXISTS public.kpl2_adopt_attempt(uuid, uuid, uuid, uuid, text, integer, text, text);
DROP FUNCTION IF EXISTS public.kpl2_reserve_budget(uuid, uuid, numeric);

-- 2. 트리거 및 불변 보호 함수 제거
DROP TRIGGER IF EXISTS trg_kpl2_studies_freeze_guard ON public.kpl2_studies;
DROP TRIGGER IF EXISTS trg_kpl2_questions_freeze_guard ON public.kpl2_question_instances;
DROP TRIGGER IF EXISTS trg_kpl2_targets_freeze_guard ON public.kpl2_targets;
DROP FUNCTION IF EXISTS public.kpl2_guard_frozen_version();

-- 3. 종속 테이블 역순 제거 (FK 의존성 순서 준수)
DROP TABLE IF EXISTS public.kpl2_alerts CASCADE;
DROP TABLE IF EXISTS public.kpl2_kill_switches CASCADE;
DROP TABLE IF EXISTS public.kpl2_export_snapshots CASCADE;
DROP TABLE IF EXISTS public.kpl2_audit_logs CASCADE;
DROP TABLE IF EXISTS public.kpl2_metric_cells CASCADE;
DROP TABLE IF EXISTS public.kpl2_judgments CASCADE;
DROP TABLE IF EXISTS public.kpl2_review_assignments CASCADE;
DROP TABLE IF EXISTS public.kpl2_citations CASCADE;
DROP TABLE IF EXISTS public.kpl2_response_bodies CASCADE;
DROP TABLE IF EXISTS public.kpl2_search_sources CASCADE;
DROP TABLE IF EXISTS public.kpl2_attempts CASCADE;
DROP TABLE IF EXISTS public.kpl2_budget_ledger CASCADE;
DROP TABLE IF EXISTS public.kpl2_runs CASCADE;
DROP TABLE IF EXISTS public.kpl2_slot_plans CASCADE;
DROP TABLE IF EXISTS public.kpl2_facts CASCADE;
DROP TABLE IF EXISTS public.kpl2_targets CASCADE;
DROP TABLE IF EXISTS public.kpl2_question_instances CASCADE;
DROP TABLE IF EXISTS public.kpl2_studies CASCADE;
DROP TABLE IF EXISTS public.kpl2_workspaces CASCADE;

COMMIT;
```

---

## 3. 코드/UI 롤백 절차

1. 변경된 커밋 이전 기준(`379b37f`)으로 복귀하려면 신규 모듈(`lib/kplacelab2/**`, `lib/governance/medical-policy.ts`, `components/kplacelab2/**`, `app/(org)/kbrandlab/v2/**`, `app/api/kbrandlab/v2/**`, `app/api/ops/kplacelab2/**`, `tests/kplacelab2/**`)을 비활성화하거나 `git revert` 로 되돌린다.
2. 단, `lib/gap-service/x03-reconciler.ts`, `lib/jeongdap/stats.ts`, `lib/kbrandlab/local/**` 에 포함된 베이스라인/불변식 결함 수정 사항은 별도 유지하거나 `qa/baseline.mjs` 및 `pnpm test:invariants` 재검증 후 결정한다.

---

## 4. 롤백 후 필수 재검증 체크리스트 (`qa/RUNBOOK.md §6`)

롤백 또는 비상 중지 후 서비스 재개 전 아래 명령을 순서대로 실행해 통과를 확인한다:

1. `python docs/KPlaceLab_2_0_Repo_Kit_KO/qa/verify.py --schema`
2. `node --experimental-strip-types docs/KPlaceLab_2_0_Repo_Kit_KO/qa/baseline.mjs`
3. `pnpm test:invariants`
4. `pnpm test:kbrandlab`
5. `npx tsc --noEmit`
6. `pnpm build`
