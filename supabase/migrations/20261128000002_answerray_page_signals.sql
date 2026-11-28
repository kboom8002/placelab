-- supabase/migrations/20261128000002_answerray_page_signals.sql
-- AnswerRay 렌즈 1 페이지 신호 원장 마이그레이션 (AWP01)
-- 근거: ADR-0034 · ADR-0035 · ADR-0036, PRD FR-107 ~ FR-112, docs/answerray/spec/02 · 04
-- 선행: 20261023000001_maps_core_and_billing.sql, 20261128000001_maps_rls_hardening.sql
-- 불변식: INV-5, INV-7, INV-9, INV-17, MAPS-INV-05, ARAY-INV-01 ~ 09
-- 초안 대비 추가 사항: Append-Only 테이블(maps_page_signals)과 사실 대조(maps_page_signal_facts)를
-- 단일 트랜잭션으로 원자적 삽입하는 서버 전용 RPC(insert_maps_page_signal_bundle) 추가.

-- ============================================================================
-- 1. 페이지 신호 원장 — 한 URL 을 한 번 수집한 결과 한 행 (추가 전용)
--    본문은 저장하지 않는다. 합산 값·서열 값 열을 두지 않는다 (ARAY-INV-01, ARAY-INV-02).
-- ============================================================================
create table if not exists public.maps_page_signals (
  signal_id                   uuid primary key default gen_random_uuid(),
  tenant_id                   text not null references public.maps_tenants(tenant_id),
  entity_id                   text references public.maps_entities(entity_id),
  target_url                  text not null check (target_url ~ '^https?://'),
  host                        text not null,
  -- INV-7: 측정 조건은 기본값으로 채우지 않는다
  collected_at                timestamptz not null,
  method_version              text not null check (method_version ~ '^aray-lens1-v[0-9]+\.[0-9]+\.[0-9]+$'),
  collector_ua                text not null,
  robots_self_allowed         boolean,
  robots_search_index         text not null
                              check (robots_search_index in ('open', 'blocked_all', 'blocked_selective', 'no_file', 'undetermined')),
  robots_user_fetch           text not null
                              check (robots_user_fetch in ('open', 'blocked_all', 'blocked_selective', 'no_file', 'undetermined')),
  robots_training             text not null
                              check (robots_training in ('open', 'blocked_all', 'blocked_selective', 'no_file', 'undetermined')),
  robots_undetermined_reason  text
                              check (robots_undetermined_reason in ('robots_timeout', 'robots_5xx', 'robots_unexpected_status')),
  sitemap_declared            boolean not null,
  http_status                 int check (http_status between 100 and 599),
  fetch_error                 text
                              check (fetch_error in (
                                'robots_disallowed_self', 'robots_undetermined', 'timeout', 'dns', 'tls',
                                'too_many_redirects', 'blocked_address', 'too_large', 'unsupported_content_type'
                              )),
  body_sha256                 text check (body_sha256 ~ '^[0-9a-f]{64}$'),
  body_bytes                  int check (body_bytes >= 0),
  metrics                     jsonb,
  noindex                     boolean,
  jsonld_present              boolean,
  jsonld_valid                boolean,
  jsonld_types                text[] not null default '{}',
  spa_shell_suspected         text not null check (spa_shell_suspected in ('yes', 'no', 'unknown')),
  image_dominant_suspected    text not null check (image_dominant_suspected in ('yes', 'no', 'unknown')),
  jsonld_only_numbers         text[] not null default '{}',
  -- 판정 불가는 사유와 함께, 사유는 판정 불가일 때만 (INV-2 의 원칙)
  constraint chk_maps_page_signal_undetermined_reason check (
    ((robots_search_index = 'undetermined' or robots_user_fetch = 'undetermined' or robots_training = 'undetermined')
      and robots_undetermined_reason is not null)
    or
    (robots_search_index <> 'undetermined' and robots_user_fetch <> 'undetermined' and robots_training <> 'undetermined'
      and robots_undetermined_reason is null)
  ),
  -- INV-5: 우리 수집기를 거부했으면 본문을 받지 않았어야 한다
  constraint chk_maps_page_signal_self_disallow check (
    robots_self_allowed is distinct from false
    or (http_status is null and body_sha256 is null and fetch_error = 'robots_disallowed_self')
  ),
  -- INV-17: 정부·지자체 도메인은 상용 트랙에서 수집하지 않는다 (코드의 적격성 검사에 더한 2차 방어)
  constraint chk_maps_page_signal_no_public_domain check (
    host !~* '(\.go\.kr|\.gov|\.korea\.kr)$'
  )
);

create index if not exists idx_maps_page_signals_tenant_url_time
  on public.maps_page_signals (tenant_id, target_url, collected_at desc);

drop trigger if exists trg_maps_page_signals_append_only on public.maps_page_signals;
create trigger trg_maps_page_signals_append_only
  before update or delete on public.maps_page_signals
  for each row execute function public.maps_prevent_mutation();

comment on table public.maps_page_signals is
  'AnswerRay 렌즈 1 페이지 신호 원장. 추가 전용. 본문 미저장(해시·개수만). 합산·서열 열 없음 (ADR-0034, ADR-0035).';

-- ============================================================================
-- 2. 사실 대조 — 정본 버전 하나가 그 페이지에 어떻게 있는가 (추가 전용)
--    정본 값은 복사하지 않고 fact_version_id 로만 가리킨다.
-- ============================================================================
create table if not exists public.maps_page_signal_facts (
  signal_id                 uuid not null references public.maps_page_signals(signal_id),
  fact_version_id           text not null references public.maps_fact_versions(fact_version_id),
  in_raw_text               text not null check (in_raw_text in ('yes', 'no', 'unknown')),
  in_jsonld                 text not null check (in_jsonld in ('yes', 'no', 'unknown')),
  stale_prev_value_present  text not null check (stale_prev_value_present in ('yes', 'no', 'unknown')),
  readable_as_text          text not null check (readable_as_text in ('yes', 'no', 'unknown')),
  primary key (signal_id, fact_version_id)
);

drop trigger if exists trg_maps_page_signal_facts_append_only on public.maps_page_signal_facts;
create trigger trg_maps_page_signal_facts_append_only
  before update or delete on public.maps_page_signal_facts
  for each row execute function public.maps_prevent_mutation();

-- ============================================================================
-- 3. 간극 작업에 진단 근거를 남긴다 (ADR-0036)
--    기존 행은 'seed' — 관측 없이 넣은 값이라는 뜻이다.
-- ============================================================================
alter table public.maps_gap_tasks
  add column if not exists diagnosis_basis text not null default 'seed'
    check (diagnosis_basis in ('observed', 'partly_assumed', 'undetermined', 'seed')),
  add column if not exists unknown_stages text[] not null default '{}',
  add column if not exists diagnosis_notes text[] not null default '{}',
  add column if not exists signal_ids uuid[] not null default '{}';

-- ============================================================================
-- 4. 작업 큐에 수집 작업 종류를 더한다
-- ============================================================================
alter table public.maps_jobs drop constraint if exists maps_jobs_job_type_check;
alter table public.maps_jobs add constraint maps_jobs_job_type_check
  check (job_type in ('free_check', 'pulse_run', 'deep_audit_run', 'proof_remeasure', 'canary_check', 'page_signal_collect'));

-- ============================================================================
-- 5. RLS — 구성원은 자기 테넌트의 신호만 읽는다. 쓰기 정책은 두지 않는다 (서버 역할만 쓴다).
-- ============================================================================
alter table public.maps_page_signals enable row level security;
alter table public.maps_page_signal_facts enable row level security;

drop policy if exists maps_page_signals_member_read on public.maps_page_signals;
create policy maps_page_signals_member_read
  on public.maps_page_signals
  for select
  using (
    exists (
      select 1 from public.maps_tenant_members m
      where m.tenant_id = maps_page_signals.tenant_id
        and m.user_id = auth.uid()
    )
  );

drop policy if exists maps_page_signal_facts_member_read on public.maps_page_signal_facts;
create policy maps_page_signal_facts_member_read
  on public.maps_page_signal_facts
  for select
  using (
    exists (
      select 1
      from public.maps_page_signals s
      join public.maps_tenant_members m on m.tenant_id = s.tenant_id
      where s.signal_id = maps_page_signal_facts.signal_id
        and m.user_id = auth.uid()
    )
  );

-- ============================================================================
-- 6. 단일 트랜잭션 원자적 저장 RPC (service_role 전용)
--    Append-Only 테이블 특성상 사실 대조 삽입 실패 시 고아 행이 남지 않도록 한 트랜잭션으로 묶는다.
-- ============================================================================
create or replace function public.insert_maps_page_signal_bundle(
  p_signal jsonb,
  p_facts  jsonb default '[]'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_signal_id uuid;
  v_fact jsonb;
begin
  insert into public.maps_page_signals (
    tenant_id,
    entity_id,
    target_url,
    host,
    collected_at,
    method_version,
    collector_ua,
    robots_self_allowed,
    robots_search_index,
    robots_user_fetch,
    robots_training,
    robots_undetermined_reason,
    sitemap_declared,
    http_status,
    fetch_error,
    body_sha256,
    body_bytes,
    metrics,
    noindex,
    jsonld_present,
    jsonld_valid,
    jsonld_types,
    spa_shell_suspected,
    image_dominant_suspected,
    jsonld_only_numbers
  )
  values (
    p_signal->>'tenant_id',
    nullif(p_signal->>'entity_id', ''),
    p_signal->>'target_url',
    p_signal->>'host',
    (p_signal->>'collected_at')::timestamptz,
    p_signal->>'method_version',
    p_signal->>'collector_ua',
    case when p_signal->'robots_self_allowed' = 'null'::jsonb or p_signal->'robots_self_allowed' is null then null else (p_signal->>'robots_self_allowed')::boolean end,
    p_signal->>'robots_search_index',
    p_signal->>'robots_user_fetch',
    p_signal->>'robots_training',
    nullif(p_signal->>'robots_undetermined_reason', ''),
    (p_signal->>'sitemap_declared')::boolean,
    case when p_signal->'http_status' = 'null'::jsonb or p_signal->'http_status' is null then null else (p_signal->>'http_status')::int end,
    nullif(p_signal->>'fetch_error', ''),
    nullif(p_signal->>'body_sha256', ''),
    case when p_signal->'body_bytes' = 'null'::jsonb or p_signal->'body_bytes' is null then null else (p_signal->>'body_bytes')::int end,
    case when p_signal->'metrics' = 'null'::jsonb or p_signal->'metrics' is null then null else p_signal->'metrics' end,
    case when p_signal->'noindex' = 'null'::jsonb or p_signal->'noindex' is null then null else (p_signal->>'noindex')::boolean end,
    case when p_signal->'jsonld_present' = 'null'::jsonb or p_signal->'jsonld_present' is null then null else (p_signal->>'jsonld_present')::boolean end,
    case when p_signal->'jsonld_valid' = 'null'::jsonb or p_signal->'jsonld_valid' is null then null else (p_signal->>'jsonld_valid')::boolean end,
    coalesce(array(select jsonb_array_elements_text(coalesce(p_signal->'jsonld_types', '[]'::jsonb))), '{}'::text[]),
    p_signal->>'spa_shell_suspected',
    p_signal->>'image_dominant_suspected',
    coalesce(array(select jsonb_array_elements_text(coalesce(p_signal->'jsonld_only_numbers', '[]'::jsonb))), '{}'::text[])
  )
  returning signal_id into v_signal_id;

  for v_fact in select * from jsonb_array_elements(coalesce(p_facts, '[]'::jsonb))
  loop
    insert into public.maps_page_signal_facts (
      signal_id,
      fact_version_id,
      in_raw_text,
      in_jsonld,
      stale_prev_value_present,
      readable_as_text
    )
    values (
      v_signal_id,
      v_fact->>'fact_version_id',
      v_fact->>'in_raw_text',
      v_fact->>'in_jsonld',
      v_fact->>'stale_prev_value_present',
      v_fact->>'readable_as_text'
    );
  end loop;

  return v_signal_id;
end;
$$;

revoke all on function public.insert_maps_page_signal_bundle(jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.insert_maps_page_signal_bundle(jsonb, jsonb) to service_role;

-- ============================================================================
-- 되돌리기 (down)
--   drop function if exists public.insert_maps_page_signal_bundle(jsonb, jsonb);
--   drop policy if exists maps_page_signal_facts_member_read on public.maps_page_signal_facts;
--   drop policy if exists maps_page_signals_member_read on public.maps_page_signals;
--   drop table if exists public.maps_page_signal_facts;
--   drop table if exists public.maps_page_signals;
--   alter table public.maps_gap_tasks
--     drop column if exists diagnosis_basis,
--     drop column if exists unknown_stages,
--     drop column if exists diagnosis_notes,
--     drop column if exists signal_ids;
--   alter table public.maps_jobs drop constraint if exists maps_jobs_job_type_check;
--   alter table public.maps_jobs add constraint maps_jobs_job_type_check
--     check (job_type in ('free_check', 'pulse_run', 'deep_audit_run', 'proof_remeasure', 'canary_check'));
-- ============================================================================
