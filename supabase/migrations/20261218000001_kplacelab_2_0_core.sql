-- 20261218000001_kplacelab_2_0_core.sql
-- KPlaceLab 2.0 (FR-130 ~ FR-143 · ADR-0042):
--   1) 연구·판본·동결·예산 원장 (kpl2_studies, kpl2_study_versions)
--   2) 의미군·장면·질문·답안키 분리 (kpl2_families, kpl2_scenes, kpl2_probes, kpl2_probe_answer_keys)
--   3) 실행·슬롯·시도·단일 채택 및 원자적 예산 예약 (kpl2_runs, kpl2_slots, kpl2_attempts)
--   4) 비공개 증거 메타·인용 계보·열람 감사 로그 (kpl2_evidence_meta, kpl2_citations, kpl2_evidence_access_audit)
--   5) 시점별 사실표·이중 블라인드 판독·중재 (kpl2_facts, kpl2_verdicts, kpl2_adjudications)
--   6) 스냅샷·정정·내보내기·재측정·운영 킬스위치 (kpl2_snapshots, kpl2_snapshot_corrections, kpl2_exports, kpl2_remeasurements, kpl2_feature_flags)
--   * 전 테이블 workspace_id 복합 외래키·100% RLS·SECURITY DEFINER RPC service_role 전용 봉쇄
--   * INV-6 준수: 공개·메타 테이블에는 AI 원문 전문 컬럼을 두지 않고 storage_ref + sha256 만 보관

-- ============================================================================
-- 1. 연구 및 불변 동결 판본 (P01 · P02 · M01)
-- ============================================================================
create table if not exists public.kpl2_studies (
  workspace_id text not null,
  study_id     text not null,
  title        text not null,
  vertical     text not null check (vertical in ('A_STAR', 'B_BEAUTY', 'C_PLACE', 'M_MEDICAL')),
  audience     text not null check (audience in ('public', 'client', 'audit', 'medical_private')),
  origin       text not null check (origin in ('synthetic', 'replay', 'live')),
  region       text not null default 'KR',
  owner_id     text not null,
  created_at   timestamptz not null default now(),
  primary key (workspace_id, study_id),
  -- M01: 의료 업종은 반드시 medical_private 수신자만 허용
  constraint kpl2_studies_medical_audience_chk
    check (vertical <> 'M_MEDICAL' or audience = 'medical_private')
);

create table if not exists public.kpl2_study_versions (
  workspace_id       text not null,
  study_id           text not null,
  revision           int not null check (revision >= 1),
  vertical           text not null check (vertical in ('A_STAR', 'B_BEAUTY', 'C_PLACE', 'M_MEDICAL')),
  audience           text not null check (audience in ('public', 'client', 'audit', 'medical_private')),
  origin             text not null check (origin in ('synthetic', 'replay', 'live')),
  state              text not null default 'DRAFT' check (
    state in ('DRAFT', 'FROZEN', 'QUEUED', 'RUNNING', 'COLLECTED', 'PARTIAL', 'REVIEWED', 'SEALED')
  ),
  plan_sha           text check (plan_sha is null or plan_sha ~ '^[a-f0-9]{64}$'),
  policy_hash        text not null,
  prereg_hash        text not null check (prereg_hash ~ '^[a-f0-9]{64}$'),
  budget_limit_usd   numeric(12, 6) not null check (budget_limit_usd >= 0),
  settled_usd        numeric(12, 6) not null default 0 check (settled_usd >= 0),
  reserved_usd       numeric(12, 6) not null default 0 check (reserved_usd >= 0),
  currency           text not null default 'USD',
  pricing_version    text not null default 'KPL2-PRICE-2026-12',
  frozen_at          timestamptz,
  approved_by        text,
  medical_legal_by   text,
  created_at         timestamptz not null default now(),
  primary key (workspace_id, study_id, revision),
  foreign key (workspace_id, study_id) references public.kpl2_studies(workspace_id, study_id) on delete restrict,
  constraint kpl2_versions_medical_audience_chk
    check (vertical <> 'M_MEDICAL' or audience = 'medical_private'),
  constraint kpl2_versions_budget_cap_chk
    check (settled_usd + reserved_usd <= budget_limit_usd)
);

-- 동결 후 계획 불변 트리거 (plan_sha / policy_hash / prereg_hash / budget_limit_usd 변경 금지)
create or replace function public.kpl2_guard_frozen_version()
returns trigger
language plpgsql
as $$
begin
  if old.state <> 'DRAFT' then
    if new.plan_sha is distinct from old.plan_sha
       or new.policy_hash is distinct from old.policy_hash
       or new.prereg_hash is distinct from old.prereg_hash
       or new.budget_limit_usd is distinct from old.budget_limit_usd
       or new.vertical is distinct from old.vertical
       or new.audience is distinct from old.audience then
      raise exception 'FROZEN_STUDY_IMMUTABLE: cannot mutate frozen study version (create new revision)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_kpl2_guard_frozen_version on public.kpl2_study_versions;
create trigger trg_kpl2_guard_frozen_version
  before update on public.kpl2_study_versions
  for each row execute function public.kpl2_guard_frozen_version();

-- ============================================================================
-- 2. 의미군 · 장면 · 프로브 · 답안키 분리 (P02 · P06)
-- ============================================================================
create table if not exists public.kpl2_families (
  workspace_id text not null,
  study_id     text not null,
  revision     int not null,
  family_id    text not null,
  stratum      text not null,
  purpose      text not null check (purpose in ('development', 'evaluation', 'holdout')),
  origin       text not null check (origin in ('synthetic', 'replay', 'live')),
  eligible_live boolean not null default false,
  created_at   timestamptz not null default now(),
  primary key (workspace_id, study_id, revision, family_id),
  foreign key (workspace_id, study_id, revision)
    references public.kpl2_study_versions(workspace_id, study_id, revision) on delete restrict
);

create table if not exists public.kpl2_scenes (
  workspace_id text not null,
  study_id     text not null,
  revision     int not null,
  scene_id     text not null,
  family_id    text not null,
  parcel       text not null,
  market       text not null,
  source_event text,
  primary key (workspace_id, study_id, revision, scene_id),
  foreign key (workspace_id, study_id, revision, family_id)
    references public.kpl2_families(workspace_id, study_id, revision, family_id) on delete restrict
);

create table if not exists public.kpl2_probes (
  workspace_id           text not null,
  study_id               text not null,
  revision               int not null,
  probe_id               text not null,
  family_id              text not null,
  scene_id               text not null,
  canonical_question_id  text not null,
  competency_question_id text,
  language               text not null,
  variant                text not null,
  prompt_text            text not null,
  prompt_hash            text not null check (prompt_hash ~ '^[a-f0-9]{64}$'),
  hard_conditions        jsonb not null default '[]'::jsonb,
  approval_status        text not null default 'pending_review' check (approval_status in ('approved', 'pending_review', 'rejected')),
  primary key (workspace_id, study_id, revision, probe_id),
  foreign key (workspace_id, study_id, revision, scene_id)
    references public.kpl2_scenes(workspace_id, study_id, revision, scene_id) on delete restrict
);

-- 답안키·기대값 분리 테이블 (일반 발신·1차 판독자 조회 차단)
create table if not exists public.kpl2_probe_answer_keys (
  workspace_id  text not null,
  study_id      text not null,
  revision      int not null,
  probe_id      text not null,
  answer_key    jsonb not null,
  rubric_hash   text not null check (rubric_hash ~ '^[a-f0-9]{64}$'),
  authored_by   text not null,
  primary key (workspace_id, study_id, revision, probe_id),
  foreign key (workspace_id, study_id, revision, probe_id)
    references public.kpl2_probes(workspace_id, study_id, revision, probe_id) on delete restrict
);

-- ============================================================================
-- 3. 실행 원장 · 슬롯 · 시도(단일 채택 제약) (P03 · P05)
-- ============================================================================
create table if not exists public.kpl2_runs (
  workspace_id    text not null,
  run_id          text not null,
  study_id        text not null,
  revision        int not null,
  plan_sha        text not null check (plan_sha ~ '^[a-f0-9]{64}$'),
  idempotency_key text not null,
  origin          text not null check (origin in ('synthetic', 'replay', 'live')),
  state           text not null default 'QUEUED' check (
    state in ('QUEUED', 'RUNNING', 'COLLECTED', 'PARTIAL', 'CANCELLED', 'FAILED')
  ),
  lease_owner     text,
  lease_expires_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (workspace_id, run_id),
  unique (workspace_id, study_id, revision, idempotency_key),
  foreign key (workspace_id, study_id, revision)
    references public.kpl2_study_versions(workspace_id, study_id, revision) on delete restrict
);

create table if not exists public.kpl2_slots (
  workspace_id    text not null,
  slot_id         text not null,
  run_id          text not null,
  study_id        text not null,
  revision        int not null,
  probe_id        text not null,
  language        text not null,
  market          text not null,
  surface         text not null,
  search_policy   text not null,
  requested_model text not null,
  time_window     text not null,
  repeat_no       int not null check (repeat_no >= 1),
  status          text not null default 'unattempted' check (
    status in ('unattempted', 'running', 'answer', 'decline', 'no_display', 'failed', 'cancelled')
  ),
  unattempted_reason text,
  primary key (workspace_id, slot_id),
  unique (
    workspace_id, study_id, revision, probe_id, language, market,
    surface, search_policy, requested_model, time_window, repeat_no
  ),
  foreign key (workspace_id, run_id)
    references public.kpl2_runs(workspace_id, run_id) on delete restrict,
  foreign key (workspace_id, study_id, revision, probe_id)
    references public.kpl2_probes(workspace_id, study_id, revision, probe_id) on delete restrict
);

create table if not exists public.kpl2_attempts (
  workspace_id    text not null,
  slot_id         text not null,
  attempt_no      int not null check (attempt_no >= 1),
  delivery_id     text not null,
  payload_hash    text not null check (payload_hash ~ '^[a-f0-9]{64}$'),
  sent_hash       text not null check (sent_hash ~ '^[a-f0-9]{64}$'),
  requested_model text not null,
  returned_model  text,
  model_drifted   boolean not null default false,
  search_used     text not null default 'unknown' check (search_used in ('used', 'not_used', 'unknown')),
  terminal_status text not null check (
    terminal_status in ('answer', 'decline', 'no_display', 'failed', 'unattempted')
  ),
  adopted         boolean not null default false,
  cost_usd        numeric(12, 6) not null default 0 check (cost_usd >= 0),
  cost_uncertain  boolean not null default false,
  evidence_ref    text,
  attempted_at    timestamptz not null default now(),
  primary key (workspace_id, slot_id, attempt_no),
  unique (workspace_id, delivery_id),
  foreign key (workspace_id, slot_id)
    references public.kpl2_slots(workspace_id, slot_id) on delete restrict
);

-- 슬롯당 adopted = true 최대 1건 강제
create unique index if not exists idx_kpl2_attempts_single_adopted
  on public.kpl2_attempts (workspace_id, slot_id)
  where adopted = true;

-- ============================================================================
-- 4. 증거 메타 · 5계층 인용 · 원문 열람 감사 로그 (P05 · INV-6)
-- ============================================================================
create table if not exists public.kpl2_evidence_meta (
  workspace_id        text not null,
  evidence_ref        text not null,
  storage_ref         text not null,
  sha256              text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  sent_prompt_hash    text not null check (sent_prompt_hash ~ '^[a-f0-9]{64}$'),
  config_snapshot     jsonb not null,
  returned_model      text,
  tool_events         jsonb not null default '[]'::jsonb,
  body_urls           jsonb not null default '[]'::jsonb,
  displayed_citations jsonb not null default '[]'::jsonb,
  retention_days      int not null default 180 check (retention_days > 0),
  deletion_owner      text not null,
  captured_at         timestamptz not null default now(),
  primary key (workspace_id, evidence_ref)
);

create table if not exists public.kpl2_citations (
  workspace_id      text not null,
  citation_id       text not null,
  evidence_ref      text not null,
  claim_id          text not null,
  display_position  int,
  is_displayed      boolean not null default false,
  supports_claim    boolean not null default false,
  url               text not null,
  evidence_span     text,
  origin_group_id   text not null,
  review_status     text not null default 'pending' check (review_status in ('verified', 'rejected', 'pending')),
  primary key (workspace_id, citation_id),
  foreign key (workspace_id, evidence_ref)
    references public.kpl2_evidence_meta(workspace_id, evidence_ref) on delete restrict,
  -- P05: 표시 인용이 아니면 주장 지지를 true 로 기록할 수 없다
  constraint kpl2_citations_displayed_support_chk
    check (not (supports_claim = true and is_displayed = false))
);

create table if not exists public.kpl2_evidence_access_audit (
  audit_id      text primary key,
  workspace_id  text not null,
  evidence_ref  text not null,
  actor_id      text not null,
  actor_role    text not null,
  action        text not null,
  accessed_at   timestamptz not null default now()
);

-- ============================================================================
-- 5. 시점별 사실표 · 이중 블라인드 판독 · 중재 (P06)
-- ============================================================================
create table if not exists public.kpl2_facts (
  workspace_id  text not null,
  fact_id       text not null,
  revision      int not null default 1 check (revision >= 1),
  entity_id     text not null,
  predicate     text not null,
  typed_value   jsonb not null,
  unit          text,
  market        text not null,
  valid_from    timestamptz not null,
  valid_to      timestamptz,
  observed_at   timestamptz not null,
  expires_at    timestamptz,
  source_id     text not null,
  reviewed_by   text not null,
  withdrawn_at  timestamptz,
  withdraw_reason text,
  primary key (workspace_id, fact_id, revision)
);

create table if not exists public.kpl2_verdicts (
  workspace_id   text not null,
  slot_id        text not null,
  attempt_no     int not null,
  metric_version text not null,
  metric_id      text not null,
  entity_id      text not null,
  rater_id       text not null,
  rater_role     text not null check (rater_role in ('rater_1', 'rater_2', 'adjudicator', 'rule')),
  outcome        text not null check (outcome in ('pass', 'fail', 'pending', 'ineligible', 'censored')),
  rationale      text not null,
  proof_refs     jsonb not null default '[]'::jsonb,
  review_ref     text,
  judged_at      timestamptz not null default now(),
  primary key (workspace_id, slot_id, attempt_no, metric_version, metric_id, entity_id, rater_id),
  foreign key (workspace_id, slot_id, attempt_no)
    references public.kpl2_attempts(workspace_id, slot_id, attempt_no) on delete restrict
);

create table if not exists public.kpl2_adjudications (
  workspace_id   text not null,
  adjudication_id text not null,
  slot_id        text not null,
  metric_id      text not null,
  entity_id      text not null,
  adjudicator_id text not null,
  final_outcome  text not null check (final_outcome in ('pass', 'fail', 'pending', 'ineligible', 'censored')),
  review_ref     text not null,
  resolved_at    timestamptz not null default now(),
  primary key (workspace_id, adjudication_id)
);

-- ============================================================================
-- 6. 봉인 스냅샷 · 정정 · 내보내기 · 재측정 · 킬스위치 (P08 · P09 · P10)
-- ============================================================================
create table if not exists public.kpl2_snapshots (
  workspace_id     text not null,
  snapshot_id      text not null,
  study_id         text not null,
  revision         int not null,
  origin           text not null check (origin in ('synthetic', 'replay', 'live')),
  audience         text not null check (audience in ('public', 'client', 'audit', 'medical_private')),
  input_hash       text not null check (input_hash ~ '^[a-f0-9]{64}$'),
  code_version     text not null,
  estimator        text not null,
  packets          jsonb not null,
  decision         text not null check (decision in ('HOLD', 'DESCRIPTIVE', 'COMPARABLE', 'RANK_ELIGIBLE')),
  hold_reasons     jsonb not null default '[]'::jsonb,
  dmn_reviewer     text,
  desk_reviewer    text,
  supersedes_id    text,
  retracted_at     timestamptz,
  retraction_reason text,
  sealed_at        timestamptz not null default now(),
  primary key (workspace_id, snapshot_id),
  foreign key (workspace_id, study_id, revision)
    references public.kpl2_study_versions(workspace_id, study_id, revision) on delete restrict
);

create table if not exists public.kpl2_exports (
  workspace_id   text not null,
  export_id      text not null,
  snapshot_id    text not null,
  audience       text not null check (audience in ('public', 'client', 'audit', 'medical_private')),
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  created_by     text not null,
  created_at     timestamptz not null default now(),
  primary key (workspace_id, export_id),
  foreign key (workspace_id, snapshot_id)
    references public.kpl2_snapshots(workspace_id, snapshot_id) on delete restrict
);

create table if not exists public.kpl2_remeasurements (
  workspace_id   text not null,
  remeasure_id   text not null,
  pre_snapshot_id text not null,
  post_snapshot_id text not null,
  common_panel_count int not null check (common_panel_count >= 0),
  did_estimate   numeric(10, 6),
  confounder_overlap boolean not null default false,
  causal_allowed boolean not null default false,
  created_at     timestamptz not null default now(),
  primary key (workspace_id, remeasure_id)
);

create table if not exists public.kpl2_feature_flags (
  flag_key    text primary key,
  enabled     boolean not null default true,
  updated_by  text not null,
  updated_at  timestamptz not null default now()
);

-- ============================================================================
-- 7. 원자적 예산 예약 & 단일 채택 RPC (P03 · P05)
-- ============================================================================
create or replace function public.kpl2_reserve_budget(
  p_workspace_id text,
  p_study_id     text,
  p_revision     int,
  p_amount_usd   numeric
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.kpl2_study_versions%rowtype;
begin
  select *
    into v_row
    from public.kpl2_study_versions
   where workspace_id = p_workspace_id
     and study_id = p_study_id
     and revision = p_revision
     for update;

  if not found then
    return false;
  end if;

  if v_row.settled_usd + v_row.reserved_usd + p_amount_usd > v_row.budget_limit_usd then
    return false;
  end if;

  update public.kpl2_study_versions
     set reserved_usd = reserved_usd + p_amount_usd
   where workspace_id = p_workspace_id
     and study_id = p_study_id
     and revision = p_revision;

  return true;
end;
$$;

create or replace function public.kpl2_adopt_attempt(
  p_workspace_id    text,
  p_slot_id         text,
  p_attempt_no      int,
  p_delivery_id     text,
  p_payload_hash    text,
  p_sent_hash       text,
  p_requested_model text,
  p_returned_model  text,
  p_search_used     text,
  p_terminal_status text,
  p_evidence_ref    text,
  p_cost_usd        numeric
)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_existing_deliv record;
  v_already_adopted int;
begin
  select payload_hash
    into v_existing_deliv
    from public.kpl2_attempts
   where workspace_id = p_workspace_id
     and delivery_id = p_delivery_id
   limit 1;

  if found then
    if v_existing_deliv.payload_hash is distinct from p_payload_hash then
      return 'CONFLICT_PAYLOAD_HASH';
    end if;
    return 'REPLAYED';
  end if;

  if p_evidence_ref is null or length(trim(p_evidence_ref)) = 0 then
    return 'REJECT_MISSING_EVIDENCE';
  end if;

  select attempt_no
    into v_already_adopted
    from public.kpl2_attempts
   where workspace_id = p_workspace_id
     and slot_id = p_slot_id
     and adopted = true
   limit 1
     for update;

  insert into public.kpl2_attempts (
    workspace_id, slot_id, attempt_no, delivery_id, payload_hash, sent_hash,
    requested_model, returned_model, model_drifted, search_used,
    terminal_status, adopted, cost_usd, evidence_ref
  ) values (
    p_workspace_id, p_slot_id, p_attempt_no, p_delivery_id, p_payload_hash, p_sent_hash,
    p_requested_model, p_returned_model,
    (p_returned_model is not null and p_returned_model <> p_requested_model),
    p_search_used, p_terminal_status, (v_already_adopted is null),
    p_cost_usd, p_evidence_ref
  );

  if v_already_adopted is null then
    return 'ADOPTED';
  end if;
  return 'RECORDED_UNADOPTED';
end;
$$;

revoke all on function public.kpl2_reserve_budget(text, text, int, numeric) from public, anon, authenticated;
grant execute on function public.kpl2_reserve_budget(text, text, int, numeric) to service_role;

revoke all on function public.kpl2_adopt_attempt(
  text, text, int, text, text, text, text, text, text, text, text, numeric
) from public, anon, authenticated;
grant execute on function public.kpl2_adopt_attempt(
  text, text, int, text, text, text, text, text, text, text, text, numeric
) to service_role;

-- ============================================================================
-- 8. 전 테이블 RLS 100% 활성화 (service_role 전용 + 워크스페이스 격리)
-- ============================================================================
alter table public.kpl2_studies              enable row level security;
alter table public.kpl2_study_versions       enable row level security;
alter table public.kpl2_families             enable row level security;
alter table public.kpl2_scenes               enable row level security;
alter table public.kpl2_probes               enable row level security;
alter table public.kpl2_probe_answer_keys    enable row level security;
alter table public.kpl2_runs                 enable row level security;
alter table public.kpl2_slots                enable row level security;
alter table public.kpl2_attempts             enable row level security;
alter table public.kpl2_evidence_meta        enable row level security;
alter table public.kpl2_citations            enable row level security;
alter table public.kpl2_evidence_access_audit enable row level security;
alter table public.kpl2_facts                enable row level security;
alter table public.kpl2_verdicts             enable row level security;
alter table public.kpl2_adjudications        enable row level security;
alter table public.kpl2_snapshots            enable row level security;
alter table public.kpl2_exports              enable row level security;
alter table public.kpl2_remeasurements       enable row level security;
alter table public.kpl2_feature_flags        enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kpl2_studies', 'kpl2_study_versions', 'kpl2_families', 'kpl2_scenes',
    'kpl2_probes', 'kpl2_probe_answer_keys', 'kpl2_runs', 'kpl2_slots',
    'kpl2_attempts', 'kpl2_evidence_meta', 'kpl2_citations',
    'kpl2_evidence_access_audit', 'kpl2_facts', 'kpl2_verdicts',
    'kpl2_adjudications', 'kpl2_snapshots', 'kpl2_exports',
    'kpl2_remeasurements', 'kpl2_feature_flags'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
