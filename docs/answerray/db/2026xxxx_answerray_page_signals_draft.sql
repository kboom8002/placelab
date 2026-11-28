-- docs/answerray/db/2026xxxx_answerray_page_signals_draft.sql
-- AnswerRay 렌즈 1 페이지 신호 원장 · 초안 (스테이징 전용, AWP01 에서 날짜를 붙여 supabase/migrations/ 로 옮긴다)
-- 근거: ADR-0034 · ADR-0035 · ADR-0036, docs/answerray/spec/02 · 04
-- 선행: 20261023000001_maps_core_and_billing.sql (maps_tenants, maps_entities, maps_fact_versions, maps_gap_tasks,
--       maps_tenant_members, maps_prevent_mutation())
-- 불변식: INV-5, INV-7, INV-9, INV-17, MAPS-INV-05, ARAY-INV-01 ~ 09
-- 되돌리기: 맨 아래 주석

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
-- 되돌리기 (down)
--   drop policy maps_page_signal_facts_member_read on public.maps_page_signal_facts;
--   drop policy maps_page_signals_member_read on public.maps_page_signals;
--   drop table public.maps_page_signal_facts;
--   drop table public.maps_page_signals;
--   alter table public.maps_gap_tasks
--     drop column diagnosis_basis, drop column unknown_stages, drop column diagnosis_notes, drop column signal_ids;
--   alter table public.maps_jobs drop constraint maps_jobs_job_type_check;
--   alter table public.maps_jobs add constraint maps_jobs_job_type_check
--     check (job_type in ('free_check', 'pulse_run', 'deep_audit_run', 'proof_remeasure', 'canary_check'));
--   (page_signal_collect 작업 행이 남아 있으면 먼저 지우거나 상태를 정리한다)
-- ============================================================================
