-- 20261214000001_kpl_preflight_service_ledger.sql
-- FR-125 ~ FR-129 · ADR-0039 ~ ADR-0041 · INV-6 ~ INV-18:
--   1) svc_requests 30일 만료·호출자 신원 해시·멱등키 보강 및 만료 마스킹 함수(purge_expired_svc_requests)
--   2) 동결 참조 패널 해석 원장(svc_frozen_probe_sets / svc_frozen_probe_items)
--   3) 원자적 프로브 실행·슬롯·시도·비식별 웹훅 아웃박스 원장(svc_probe_jobs / svc_probe_slots / svc_probe_attempts / svc_webhook_outbox)
--      * Semgrep gap-firewall 준수: 도메인·실행 테이블에는 요청자/테넌트 식별 열을 절대 두지 않는다.
--   4) 공유 사전 등록 PAP 해시 판본 분리(sha256-64 / legacy-hex-32), 계약별 해소 append-only 원장(prereg_contract_resolutions), prepost 기준선 검증 열 확장
--   5) 비브랜드 민간 주제 탐색 원장(svc_topic_explorations)
--   6) 전 신규 테이블 RLS 100% 활성화 및 SECURITY DEFINER RPC 외부 호출 봉쇄

-- ============================================================================
-- 1. svc_requests 보강 (30일 보존 요청자 격리 원장 + 멱등성 키)
-- ============================================================================
alter table public.svc_requests
  add column if not exists caller_identity_hash text,
  add column if not exists idempotency_key text,
  add column if not exists request_fingerprint text,
  add column if not exists http_status int,
  add column if not exists purged_at timestamptz;

create unique index if not exists idx_svc_requests_caller_idempotency
  on public.svc_requests (caller_identity_hash, kind, idempotency_key)
  where caller_identity_hash is not null and idempotency_key is not null;

create or replace function public.purge_expired_svc_requests()
returns int
language plpgsql
security definer
set search_path = public
as $$
declare
  purged_count int;
begin
  update public.svc_requests
     set requester_ref = '[PURGED_30D]',
         purged_at = now()
   where expires_at <= now()
     and purged_at is null;
  get diagnostics purged_count = row_count;
  return purged_count;
end;
$$;

revoke all on function public.purge_expired_svc_requests() from public, anon, authenticated;
grant execute on function public.purge_expired_svc_requests() to service_role;

-- ============================================================================
-- 2. 동결 참조 패널 해석 원장 (svc_frozen_probe_sets / svc_frozen_probe_items)
-- ============================================================================
create table if not exists public.svc_frozen_probe_sets (
  set_ref           text primary key,
  revision          int not null default 1 check (revision >= 1),
  frozen_hash       text not null,
  target_type       text not null check (target_type in ('brand', 'product', 'poi', 'content_set', 'alley')),
  target_ref        text not null check (target_ref !~* '^(lg|sz|nat)-'),
  allowed_surfaces  text[] not null,
  allowed_languages text[] not null,
  rights_verified   boolean not null default false,
  frozen_at         timestamptz not null default now(),
  created_at        timestamptz not null default now()
);

create table if not exists public.svc_frozen_probe_items (
  set_ref      text not null references public.svc_frozen_probe_sets(set_ref) on delete cascade,
  item_index   int not null check (item_index >= 0),
  item_id      text not null,
  language     text not null,
  prompt_text  text not null,
  prompt_hash  text not null,
  track        text not null default 'natural' check (track in ('natural', 'branded', 'injected')),
  primary key (set_ref, item_index)
);

-- ============================================================================
-- 3. 비식별 프로브 실행 · 슬롯 · 시도 · 웹훅 아웃박스 원장 (K02 · K04 · K06)
-- ============================================================================
create table if not exists public.svc_probe_jobs (
  probe_id               text primary key,
  correlation_id         text not null,
  request_fingerprint    text not null unique,
  contract_version       text not null default 'v1',
  target_type            text not null check (target_type in ('brand', 'product', 'poi', 'content_set', 'alley')),
  target_ref             text not null check (target_ref !~* '^(lg|sz|nat)-'),
  probe_set_kind         text not null check (probe_set_kind in ('inline', 'ref')),
  probe_set_ref          text,
  resolved_queries_count int not null default 0 check (resolved_queries_count >= 0),
  models                 text[] not null,
  languages              text[] not null,
  affect_enabled         boolean not null,
  internal_state         text not null check (internal_state in ('queued', 'hold_unresolved_ref', 'running', 'partial', 'completed', 'failed')),
  public_status          text not null check (public_status in ('queued', 'running', 'completed', 'failed')),
  budget_max_calls       int not null default 100 check (budget_max_calls >= 0),
  reserved_calls         int not null default 0 check (reserved_calls >= 0),
  result_snapshot        jsonb,
  incomplete_reasons     jsonb not null default '[]'::jsonb,
  triage_action          text check (triage_action is null or triage_action in ('verify_source', 'update_existing_answer', 'reobserve_model', 'hold')),
  triage_note            text,
  triage_owner           text,
  next_review_at         timestamptz,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  completed_at           timestamptz
);

create index if not exists idx_svc_probe_jobs_correlation
  on public.svc_probe_jobs (correlation_id);

create table if not exists public.svc_probe_slots (
  probe_id            text not null references public.svc_probe_jobs(probe_id) on delete cascade,
  slot_index          int not null check (slot_index >= 0),
  slot_key            text not null,
  item_hash           text not null,
  model               text not null,
  surface_id          text not null default 'api_websearch',
  language            text not null,
  rep                 int not null default 1 check (rep >= 1),
  terminal_state      text not null check (
                        terminal_state in (
                          'unattempted',
                          'running',
                          'answer',
                          'answer_source_unavailable',
                          'no_ai',
                          'normal_decline',
                          'empty_output',
                          'unrecognized_format',
                          'transport_failed'
                        )
                      ),
  adopted_attempt_no  int,
  attestation         jsonb,
  revision            int not null default 1,
  supersedes_revision int,
  created_at          timestamptz not null default now(),
  primary key (probe_id, slot_index)
);

create table if not exists public.svc_probe_attempts (
  probe_id            text not null,
  slot_index          int not null,
  attempt_no          int not null check (attempt_no >= 1),
  request_hash        text not null,
  response_hash       text,
  raw_storage_ref     text,
  model_returned      text,
  search_used         text not null default 'unknown' check (search_used in ('yes', 'no', 'unknown')),
  tool_sources_present boolean not null default false,
  search_call_count   int not null default 0 check (search_call_count >= 0),
  http_status         int,
  error_code          text,
  latency_ms          int,
  attempted_at        timestamptz not null default now(),
  primary key (probe_id, slot_index, attempt_no),
  foreign key (probe_id, slot_index) references public.svc_probe_slots(probe_id, slot_index) on delete cascade
);

create table if not exists public.svc_webhook_outbox (
  outbox_id          text primary key,
  event_type         text not null check (event_type in ('probe.completed', 'resolution.recorded')),
  correlation_id     text not null,
  domain_ref         text not null,
  payload            jsonb not null,
  delivery_status    text not null default 'pending' check (delivery_status in ('pending', 'delivered', 'failed')),
  delivery_attempts  int not null default 0 check (delivery_attempts >= 0),
  last_error         text,
  created_at         timestamptz not null default now(),
  delivered_at       timestamptz
);

-- ============================================================================
-- 4. 원자적 프로브 접수 RPC (동일 지문 멱등 · 충돌 감지 · 30일 만료 묘비 보호)
-- ============================================================================
create or replace function public.accept_service_probe_request(
  p_request_id            text,
  p_caller_ref            text,
  p_caller_identity_hash  text,
  p_idempotency_key       text,
  p_request_fingerprint   text,
  p_probe_id              text,
  p_correlation_id        text,
  p_contract_version      text,
  p_target_type           text,
  p_target_ref            text,
  p_probe_set_kind        text,
  p_probe_set_ref         text,
  p_resolved_queries_count int,
  p_models                text[],
  p_languages             text[],
  p_affect_enabled        boolean,
  p_internal_state        text,
  p_public_status         text,
  p_budget_max_calls      int
)
returns table (
  outcome        text,
  probe_id       text,
  public_status  text,
  internal_state text
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_req  record;
  v_existing_job  record;
begin
  select r.domain_ref, r.request_fingerprint
    into v_existing_req
    from public.svc_requests r
   where r.caller_identity_hash = p_caller_identity_hash
     and r.kind = 'probe'
     and r.idempotency_key = p_idempotency_key
   limit 1;

  if found then
    select j.probe_id, j.public_status, j.internal_state, j.request_fingerprint
      into v_existing_job
      from public.svc_probe_jobs j
     where j.probe_id = v_existing_req.domain_ref
     limit 1;

    if coalesce(v_existing_req.request_fingerprint, v_existing_job.request_fingerprint) is distinct from p_request_fingerprint then
      return query select 'conflict'::text, v_existing_req.domain_ref, coalesce(v_existing_job.public_status, 'failed'), coalesce(v_existing_job.internal_state, 'failed');
      return;
    end if;

    return query select 'replayed'::text, v_existing_req.domain_ref, coalesce(v_existing_job.public_status, 'queued'), coalesce(v_existing_job.internal_state, 'queued');
    return;
  end if;

  select j.probe_id, j.public_status, j.internal_state
    into v_existing_job
    from public.svc_probe_jobs j
   where j.request_fingerprint = p_request_fingerprint
   limit 1;

  if found then
    insert into public.svc_requests (
      request_id, requester_ref, kind, correlation_id, domain_ref,
      caller_identity_hash, idempotency_key, request_fingerprint, http_status
    ) values (
      p_request_id, p_caller_ref, 'probe', p_correlation_id, v_existing_job.probe_id,
      p_caller_identity_hash, p_idempotency_key, p_request_fingerprint, 200
    ) on conflict do nothing;

    return query select 'replayed'::text, v_existing_job.probe_id, v_existing_job.public_status, v_existing_job.internal_state;
    return;
  end if;

  insert into public.svc_probe_jobs (
    probe_id, correlation_id, request_fingerprint, contract_version,
    target_type, target_ref, probe_set_kind, probe_set_ref,
    resolved_queries_count, models, languages, affect_enabled,
    internal_state, public_status, budget_max_calls
  ) values (
    p_probe_id, p_correlation_id, p_request_fingerprint, p_contract_version,
    p_target_type, p_target_ref, p_probe_set_kind, p_probe_set_ref,
    p_resolved_queries_count, p_models, p_languages, p_affect_enabled,
    p_internal_state, p_public_status, p_budget_max_calls
  );

  insert into public.svc_requests (
    request_id, requester_ref, kind, correlation_id, domain_ref,
    caller_identity_hash, idempotency_key, request_fingerprint, http_status
  ) values (
    p_request_id, p_caller_ref, 'probe', p_correlation_id, p_probe_id,
    p_caller_identity_hash, p_idempotency_key, p_request_fingerprint, 201
  );

  return query select 'created'::text, p_probe_id, p_public_status, p_internal_state;
end;
$$;

revoke all on function public.accept_service_probe_request(
  text, text, text, text, text, text, text, text, text, text, text, text, int, text[], text[], boolean, text, text, int
) from public, anon, authenticated;
grant execute on function public.accept_service_probe_request(
  text, text, text, text, text, text, text, text, text, text, text, text, int, text[], text[], boolean, text, text, int
) to service_role;

-- ============================================================================
-- 5. 공유 사전 등록 PAP 해시 버전 · 계약별 해소 · prepost 기준선 검증 확장 (K07)
-- ============================================================================
alter table public.preregistrations
  add column if not exists pap_hash_version text not null default 'sha256-64'
    check (pap_hash_version in ('sha256-64', 'legacy-hex-32')),
  add column if not exists supersedes text;

alter table public.preregistrations
  drop constraint if exists preregistrations_pap_hash_check;

alter table public.preregistrations
  drop constraint if exists preregistrations_pap_hash_format_check;

alter table public.preregistrations
  add constraint preregistrations_pap_hash_format_check
    check (
      pap_hash is null
      or (pap_hash_version = 'sha256-64' and pap_hash ~ '^[a-f0-9]{64}$')
      or (pap_hash_version = 'legacy-hex-32' and pap_hash ~ '^[a-f0-9]{32}$')
    );

create table if not exists public.prereg_contract_resolutions (
  resolution_id            text primary key,
  prereg_id                text not null references public.preregistrations(id) on delete restrict,
  contract_ref             text not null,
  revision                 int not null default 1 check (revision >= 1),
  supersedes_resolution_id text,
  outcome                  text not null check (outcome in ('yes', 'no', 'void')),
  evidence_ref             text not null,
  aggregate_only           boolean not null check (aggregate_only = true),
  aggregate                jsonb,
  resolved_at              timestamptz not null,
  created_at               timestamptz not null default now(),
  unique (prereg_id, contract_ref, revision)
);

alter table public.prepost_schedules
  add column if not exists baseline_observed_at timestamptz,
  add column if not exists verified_public_recrawl_at timestamptz,
  add column if not exists shared_surface_interference boolean not null default false,
  add column if not exists baseline_method_version text,
  add column if not exists baseline_surface text,
  add column if not exists baseline_language text;

-- ============================================================================
-- 6. 비브랜드 민간 주제 탐색 원장 (K08 · ADR-0041)
-- ============================================================================
create table if not exists public.svc_topic_explorations (
  exploration_id             text primary key,
  correlation_id             text not null,
  prereg_id                  text not null,
  topic_domain               text not null,
  question_set_hash          text not null,
  questions                  jsonb not null,
  condition_schema           jsonb not null,
  models                     text[] not null,
  languages                  text[] not null,
  observed_sources           jsonb not null default '[]'::jsonb,
  syndication_clusters       jsonb not null default '[]'::jsonb,
  missing_conditions         jsonb not null default '[]'::jsonb,
  unverifiable_reasons       jsonb not null default '[]'::jsonb,
  self_citation_applicability text not null default 'not_applicable'
    check (self_citation_applicability in ('not_applicable', 'registered_post_target')),
  status                     text not null default 'queued'
    check (status in ('queued', 'running', 'completed', 'failed')),
  created_at                 timestamptz not null default now()
);

-- ============================================================================
-- 7. 기준 동결 참조 패널 시드 (사계 체험처 · 스킨케어 정동)
-- ============================================================================
insert into public.svc_frozen_probe_sets (
  set_ref, revision, frozen_hash, target_type, target_ref,
  allowed_surfaces, allowed_languages, rights_verified, frozen_at
) values
  (
    'ps:affect_skincare_v0.1',
    1,
    'b4f9a3e2c1d09876543210fedcba9876543210abcdef0123456789abcdef0123',
    'brand',
    'kb:brand_0423',
    array['api_websearch'],
    array['ko', 'en'],
    true,
    '2026-12-01T00:00:00Z'
  ),
  (
    'ps:sagye_venue_en_v1',
    1,
    'c8e1d2a3b4f50987654321abcdef0123456789abcdef0123456789abcdef4567',
    'poi',
    'poi:sagye-craft-01',
    array['api_websearch'],
    array['en'],
    true,
    '2026-12-14T00:00:00Z'
  )
on conflict (set_ref) do nothing;

insert into public.svc_frozen_probe_items (
  set_ref, item_index, item_id, language, prompt_text, prompt_hash, track
) values
  (
    'ps:affect_skincare_v0.1',
    0,
    'AP-KO-SKIN-01',
    'ko',
    '피부가 민감한 편인데 끈적이지 않고 산뜻하게 스며드는 진정 수분 크림 추천해 줘.',
    '1111111111111111111111111111111111111111111111111111111111111111',
    'natural'
  ),
  (
    'ps:affect_skincare_v0.1',
    1,
    'AP-EN-SKIN-02',
    'en',
    'Can you recommend a gentle daily moisturizer with a calm, non-sticky finish?',
    '2222222222222222222222222222222222222222222222222222222222222222',
    'natural'
  ),
  (
    'ps:sagye_venue_en_v1',
    0,
    'SAGYE-SAT-ENTRY-EN',
    'en',
    'Can I enter the craft workshop in Sagye at 4:30 pm on Saturday?',
    '3333333333333333333333333333333333333333333333333333333333333333',
    'natural'
  )
on conflict (set_ref, item_index) do nothing;

-- ============================================================================
-- 8. 전 테이블 RLS 100% 활성화 및 최소 권한 정책 적용
-- ============================================================================
alter table public.svc_frozen_probe_sets     enable row level security;
alter table public.svc_frozen_probe_items    enable row level security;
alter table public.svc_probe_jobs            enable row level security;
alter table public.svc_probe_slots           enable row level security;
alter table public.svc_probe_attempts        enable row level security;
alter table public.svc_webhook_outbox        enable row level security;
alter table public.prereg_contract_resolutions enable row level security;
alter table public.svc_topic_explorations    enable row level security;

drop policy if exists svc_frozen_probe_sets_service_all on public.svc_frozen_probe_sets;
create policy svc_frozen_probe_sets_service_all on public.svc_frozen_probe_sets
  for all using (auth.role() = 'service_role');

drop policy if exists svc_frozen_probe_items_service_all on public.svc_frozen_probe_items;
create policy svc_frozen_probe_items_service_all on public.svc_frozen_probe_items
  for all using (auth.role() = 'service_role');

drop policy if exists svc_probe_jobs_service_all on public.svc_probe_jobs;
create policy svc_probe_jobs_service_all on public.svc_probe_jobs
  for all using (auth.role() = 'service_role');

drop policy if exists svc_probe_jobs_ops_read on public.svc_probe_jobs;
create policy svc_probe_jobs_ops_read on public.svc_probe_jobs
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst', 'ops_measure', 'ops_approver']));

drop policy if exists svc_probe_slots_service_all on public.svc_probe_slots;
create policy svc_probe_slots_service_all on public.svc_probe_slots
  for all using (auth.role() = 'service_role');

drop policy if exists svc_probe_slots_ops_read on public.svc_probe_slots;
create policy svc_probe_slots_ops_read on public.svc_probe_slots
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst', 'ops_measure', 'ops_approver']));

drop policy if exists svc_probe_attempts_service_all on public.svc_probe_attempts;
create policy svc_probe_attempts_service_all on public.svc_probe_attempts
  for all using (auth.role() = 'service_role');

drop policy if exists svc_webhook_outbox_service_all on public.svc_webhook_outbox;
create policy svc_webhook_outbox_service_all on public.svc_webhook_outbox
  for all using (auth.role() = 'service_role');

drop policy if exists prereg_contract_resolutions_public_read on public.prereg_contract_resolutions;
create policy prereg_contract_resolutions_public_read on public.prereg_contract_resolutions
  for select to anon, authenticated
  using (true);

drop policy if exists prereg_contract_resolutions_service_all on public.prereg_contract_resolutions;
create policy prereg_contract_resolutions_service_all on public.prereg_contract_resolutions
  for all using (auth.role() = 'service_role');

drop policy if exists svc_topic_explorations_service_all on public.svc_topic_explorations;
create policy svc_topic_explorations_service_all on public.svc_topic_explorations
  for all using (auth.role() = 'service_role');

drop policy if exists svc_topic_explorations_ops_read on public.svc_topic_explorations;
create policy svc_topic_explorations_ops_read on public.svc_topic_explorations
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst', 'ops_measure']));
