-- supabase/migrations/20261128000001_maps_rls_hardening.sql
-- WP00 F-4 · F-5 조치: 기존 maps_* 테이블 중 RLS 미활성 12개 테이블에 행 수준 보안(RLS) 활성화
-- 근거: ADR-0026, ADR-0027, ADR-0035, docs/answerray/WP00_BASELINE_AUDIT.md F-4/F-5
-- 원칙: 기존 마이그레이션(20261023000001)은 수정하지 않고 신규 마이그레이션으로 잠근다 (AGENTS.md §2).
--       서버 전용(service_role) 접근을 기본으로 두되, 고객 알림(maps_alerts)만 테넌트 구성원 읽기 정책을 부여한다.

alter table public.maps_alerts enable row level security;
alter table public.maps_audit_log enable row level security;
alter table public.maps_billing_invoices enable row level security;
alter table public.maps_billing_payments enable row level security;
alter table public.maps_billing_subscriptions enable row level security;
alter table public.maps_canary_results enable row level security;
alter table public.maps_cohorts enable row level security;
alter table public.maps_eligibility_checks enable row level security;
alter table public.maps_engines enable row level security;
alter table public.maps_jobs enable row level security;
alter table public.maps_prop_dictionary enable row level security;
alter table public.maps_question_sets enable row level security;

drop policy if exists maps_alerts_member_read on public.maps_alerts;
create policy maps_alerts_member_read
  on public.maps_alerts
  for select
  using (
    exists (
      select 1 from public.maps_tenant_members m
      where m.tenant_id = maps_alerts.tenant_id
        and m.user_id = auth.uid()
    )
  );

-- ============================================================================
-- 되돌리기 (down)
--   drop policy if exists maps_alerts_member_read on public.maps_alerts;
--   alter table public.maps_alerts disable row level security;
--   alter table public.maps_audit_log disable row level security;
--   alter table public.maps_billing_invoices disable row level security;
--   alter table public.maps_billing_payments disable row level security;
--   alter table public.maps_billing_subscriptions disable row level security;
--   alter table public.maps_canary_results disable row level security;
--   alter table public.maps_cohorts disable row level security;
--   alter table public.maps_eligibility_checks disable row level security;
--   alter table public.maps_engines disable row level security;
--   alter table public.maps_jobs disable row level security;
--   alter table public.maps_prop_dictionary disable row level security;
--   alter table public.maps_question_sets disable row level security;
-- ============================================================================
