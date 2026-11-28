-- 20261129000001_security_rls_and_rpc_lockdown.sql
-- FR-113 · FR-114 · FR-120 · ADR-0037:
--   1) RLS 미설정 8개 테이블(aeo_*, tier*_questions, unit_crawl_corpus, tier2_candidates, measure_jobs) 전수 잠금 (INV-6 원문 보호)
--   2) maps_questions_client_safe_read 테넌트 격리 강화 (SEC-02)
--   3) citizen_reports 민감 열(submitter_email, admin_note) 비노출 뷰 전환 (SEC-05, AGENTS.md §5)
--   4) kbl_local_* RLS app_roles 배열 호환 보강 (SEC-06)
--   5) SECURITY DEFINER 큐 선점 RPC 외부 실행 권한 회수 (SEC-06)
--   6) 180일(6개월) 경과 연락처 자동 마스킹 함수 추가 (AGENTS.md §5)

-- ============================================================================
-- 1. 관리자 역할 판별 헬퍼 (단일 role 문자열 및 app_roles 배열 모두 호환)
-- ============================================================================
create or replace function public.has_any_app_role(p_roles text[])
returns boolean
language sql
stable
set search_path = public
as $$
  select
    coalesce(auth.jwt() -> 'app_metadata' ->> 'role', '') = any(p_roles)
    or exists (
      select 1
      from jsonb_array_elements_text(
        case
          when jsonb_typeof(auth.jwt() -> 'app_metadata' -> 'app_roles') = 'array'
            then auth.jwt() -> 'app_metadata' -> 'app_roles'
          else '[]'::jsonb
        end
      ) as r(val)
      where r.val = any(p_roles)
    );
$$;

-- ============================================================================
-- 2. RLS 미설정 8개 테이블 잠금 (INV-6: aeo_observations 원문 절대 비공개)
-- ============================================================================
alter table public.tier1_questions   enable row level security;
alter table public.tier2_questions   enable row level security;
alter table public.tier3_questions   enable row level security;
alter table public.unit_crawl_corpus enable row level security;
alter table public.tier2_candidates  enable row level security;
alter table public.aeo_measurements  enable row level security;
alter table public.aeo_observations  enable row level security;
alter table public.measure_jobs      enable row level security;

-- service_role 전체 관리 정책
drop policy if exists tier1_questions_service_all on public.tier1_questions;
create policy tier1_questions_service_all on public.tier1_questions
  for all using (auth.role() = 'service_role');

drop policy if exists tier2_questions_service_all on public.tier2_questions;
create policy tier2_questions_service_all on public.tier2_questions
  for all using (auth.role() = 'service_role');

drop policy if exists tier3_questions_service_all on public.tier3_questions;
create policy tier3_questions_service_all on public.tier3_questions
  for all using (auth.role() = 'service_role');

drop policy if exists unit_crawl_corpus_service_all on public.unit_crawl_corpus;
create policy unit_crawl_corpus_service_all on public.unit_crawl_corpus
  for all using (auth.role() = 'service_role');

drop policy if exists tier2_candidates_service_all on public.tier2_candidates;
create policy tier2_candidates_service_all on public.tier2_candidates
  for all using (auth.role() = 'service_role');

drop policy if exists aeo_measurements_service_all on public.aeo_measurements;
create policy aeo_measurements_service_all on public.aeo_measurements
  for all using (auth.role() = 'service_role');

drop policy if exists aeo_observations_service_all on public.aeo_observations;
create policy aeo_observations_service_all on public.aeo_observations
  for all using (auth.role() = 'service_role');

drop policy if exists measure_jobs_service_all on public.measure_jobs;
create policy measure_jobs_service_all on public.measure_jobs
  for all using (auth.role() = 'service_role');

-- 표준 공통 문항 템플릿(tier1_questions)만 공개 열람 허용, 원문(aeo_observations 등)은 ops_admin 외 완전 비공개
drop policy if exists tier1_questions_public_read on public.tier1_questions;
create policy tier1_questions_public_read on public.tier1_questions
  for select to anon, authenticated
  using (true);

drop policy if exists tier2_questions_ops_read on public.tier2_questions;
create policy tier2_questions_ops_read on public.tier2_questions
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']));

drop policy if exists tier3_questions_ops_read on public.tier3_questions;
create policy tier3_questions_ops_read on public.tier3_questions
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']));

drop policy if exists tier2_candidates_ops_read on public.tier2_candidates;
create policy tier2_candidates_ops_read on public.tier2_candidates
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']));

drop policy if exists aeo_measurements_ops_read on public.aeo_measurements;
create policy aeo_measurements_ops_read on public.aeo_measurements
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']));

drop policy if exists measure_jobs_ops_read on public.measure_jobs;
create policy measure_jobs_ops_read on public.measure_jobs
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin']));

-- ============================================================================
-- 3. maps_questions 테넌트 격리 강화 (SEC-02)
-- ============================================================================
drop policy if exists maps_questions_client_safe_read on public.maps_questions;

create policy maps_questions_public_sample_read
  on public.maps_questions
  for select to anon, authenticated
  using (
    split_group = 'public_sample'
    and is_canary = false
  );

create policy maps_questions_client_safe_read
  on public.maps_questions
  for select to authenticated
  using (
    split_group <> 'private_control'
    and is_canary = false
    and (
      public.has_any_app_role(array['ops_admin', 'ops_analyst', 'adjudicator'])
      or exists (
        select 1
        from public.maps_question_sets qs
        left join public.maps_tenant_members tm
          on tm.tenant_id = qs.tenant_id
         and tm.user_id = auth.uid()
        where qs.qset_id = maps_questions.qset_id
          and (qs.tenant_id is null or tm.user_id is not null)
      )
    )
  );

-- ============================================================================
-- 4. citizen_reports 이메일·관리메모 비노출 및 검수 통과분 전용 공개 뷰 (SEC-05)
-- ============================================================================
drop policy if exists "Public can view approved citizen reports" on public.citizen_reports;

drop policy if exists citizen_reports_service_all on public.citizen_reports;
create policy citizen_reports_service_all on public.citizen_reports
  for all using (auth.role() = 'service_role');

drop policy if exists citizen_reports_ops_manage on public.citizen_reports;
create policy citizen_reports_ops_manage on public.citizen_reports
  for all to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']))
  with check (public.has_any_app_role(array['ops_admin', 'ops_analyst']));

drop policy if exists promotion_queue_service_all on public.promotion_queue;
create policy promotion_queue_service_all on public.promotion_queue
  for all using (auth.role() = 'service_role');

drop policy if exists promotion_queue_ops_read on public.promotion_queue;
create policy promotion_queue_ops_read on public.promotion_queue
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']));

create or replace view public.v_public_citizen_reports as
select
  id,
  unit_id,
  prompt_used,
  ai_response_summary,
  ai_service,
  model_version,
  web_search,
  language,
  measured_on,
  verdict_self,
  syndrome_self,
  is_confabulation,
  screenshot_url,
  evidence_note,
  submitter_type,
  anonymous,
  status,
  pii_checked,
  merged_into,
  created_at,
  updated_at
from public.citizen_reports
where pii_checked = true
  and status in ('qualified', 'approved', 'measuring', 'completed');

grant select on public.v_public_citizen_reports to anon, authenticated;

-- ============================================================================
-- 5. LocalRadar RLS app_roles 배열 호환 보정 (SEC-06)
-- ============================================================================
do $$
declare
  v_tbl text;
  v_pol text;
begin
  for v_tbl, v_pol in
    values
      ('kbl_local_cohorts', 'kbl_local_cohorts_read'),
      ('kbl_local_shops', 'kbl_local_shops_read'),
      ('kbl_local_canonical_facts', 'kbl_local_facts_read'),
      ('kbl_local_discovery_probes', 'kbl_local_probes_read'),
      ('kbl_local_runs', 'kbl_local_runs_read'),
      ('kbl_local_discovery_mentions', 'kbl_local_mentions_read'),
      ('kbl_local_fact_results', 'kbl_local_fact_results_read')
  loop
    execute format('drop policy if exists %I on public.%I', v_pol, v_tbl);
    execute format(
      'create policy %I on public.%I for select to authenticated using (public.has_any_app_role(array[''lab_org'', ''lab_member'', ''ops_admin'']))',
      v_pol,
      v_tbl
    );
    execute format('drop policy if exists %I on public.%I', v_tbl || '_service_all', v_tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      v_tbl || '_service_all',
      v_tbl
    );
  end loop;
end $$;

-- ============================================================================
-- 6. SECURITY DEFINER 작업 큐 RPC 외부 권한 회수 (SEC-06)
-- ============================================================================
create or replace function public.claim_measure_jobs(p_limit int default 1)
returns setof public.measure_jobs
language plpgsql
security definer
set search_path = public
as $$
begin
  return query
  with to_claim as (
    select id
    from public.measure_jobs
    where status = 'queued'
       or (status = 'running' and locked_at < now() - interval '10 minutes')
    order by created_at asc
    limit p_limit
    for update skip locked
  )
  update public.measure_jobs j
  set status = 'running',
      locked_at = now(),
      started_at = coalesce(started_at, now())
  from to_claim
  where j.id = to_claim.id
  returning j.*;
end;
$$;

revoke all on function public.claim_scan_jobs(int) from public, anon, authenticated;
grant execute on function public.claim_scan_jobs(int) to service_role;

revoke all on function public.reclaim_stale_jobs() from public, anon, authenticated;
grant execute on function public.reclaim_stale_jobs() to service_role;

revoke all on function public.claim_measure_jobs(int) from public, anon, authenticated;
grant execute on function public.claim_measure_jobs(int) to service_role;

-- ============================================================================
-- 7. 제출자 연락처 6개월(180일) 경과 자동 파기 (AGENTS.md §5)
-- ============================================================================
create or replace function public.purge_expired_submitter_contacts(p_retention_days int default 180)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_cutoff timestamptz := now() - make_interval(days => greatest(p_retention_days, 1));
  v_obs int := 0;
  v_cor int := 0;
  v_sub int := 0;
  v_rep int := 0;
begin
  with u as (
    update public.observations
    set submitter_email = null
    where submitter_email is not null and created_at < v_cutoff
    returning 1
  ) select count(*)::int into v_obs from u;

  with u as (
    update public.corrections
    set contact = null
    where contact is not null and received_at < v_cutoff
    returning 1
  ) select count(*)::int into v_cor from u;

  with u as (
    update public.submissions
    set contact_email = null
    where contact_email is not null and created_at < v_cutoff
    returning 1
  ) select count(*)::int into v_sub from u;

  with u as (
    update public.citizen_reports
    set submitter_email = null, updated_at = now()
    where submitter_email is not null and created_at < v_cutoff
    returning 1
  ) select count(*)::int into v_rep from u;

  return jsonb_build_object(
    'observations_purged', v_obs,
    'corrections_purged', v_cor,
    'submissions_purged', v_sub,
    'citizen_reports_purged', v_rep,
    'cutoff', v_cutoff
  );
end;
$$;

revoke all on function public.purge_expired_submitter_contacts(int) from public, anon, authenticated;
grant execute on function public.purge_expired_submitter_contacts(int) to service_role;

do $$
begin
  if exists (select 1 from pg_namespace where nspname = 'cron') then
    if exists (select 1 from cron.job where jobname = 'daily-purge-submitter-contacts') then
      perform cron.unschedule('daily-purge-submitter-contacts');
    end if;
    perform cron.schedule(
      'daily-purge-submitter-contacts',
      '15 19 * * *',
      $job$select public.purge_expired_submitter_contacts(180);$job$
    );
  end if;
end $$;
