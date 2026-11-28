-- 20261129000004_affect_tier_and_gap_service.sql
-- FR-123 · FR-124 · ADR-0028 ~ ADR-0033 · ADR-0037:
--   1) affect-tier: kb_* 및 kbl_local_* 전용 정동 프로브 Tier, 4분 규칙 판정(judged_by='rule'), vibespec L2/L3 정본 트리거
--   2) 공유 사전 등록 레지스트리(preregistrations 확장 및 frozen_at 불변 트리거) + aem_method_versions(C-15)
--   3) gap-service: svc_requests(30일 만료), prepost_schedules, prepost_series, svc_corrections(public.corrections와 네임스페이스 분리)
--   4) 모든 신규 테이블 RLS 활성화 및 공익 방화벽(public_unit 유입 차단, 도메인 테이블 내 requester_ref 비저장) 집행

-- ============================================================================
-- 1. affect-tier: K-Brand Lab (kb_*) 확장 (ADR-0028, ADR-0029)
-- ============================================================================
alter table public.kb_probe_sets
  add column if not exists tier text not null default 'fact'
    check (tier in ('fact', 'affect'));

alter table public.kb_probes
  add column if not exists domain text
    check (domain in ('space', 'product', 'content', 'alley', 'clinic_experience')),
  add column if not exists target_type text
    check (target_type in ('brand', 'product', 'poi', 'alley', 'content')),
  add column if not exists expected_axes jsonb,
  add column if not exists axis_schema_version text
    check (axis_schema_version is null or axis_schema_version ~ '^[0-9]+\.[0-9]+-(candidate|confirmed)-[0-9]+$'),
  add column if not exists linked_vibespec_refs text[];

alter table public.kb_answer_assessments
  add column if not exists judged_by text
    check (judged_by is null or judged_by = 'rule'),
  add column if not exists affect_result text
    check (affect_result in ('match', 'mismatch', 'unspecified', 'unmeasurable')),
  add column if not exists extracted_terms jsonb,
  add column if not exists axis_results jsonb,
  add column if not exists excluded_axes text[],
  add column if not exists lexicon_version text,
  add column if not exists axis_schema_version text,
  add column if not exists sealed_rule_version text,
  add column if not exists vibespec_ref text;

alter table public.kb_answer_assessments
  drop constraint if exists kb_aa_affect_unmeasurable_iff_no_ref;
alter table public.kb_answer_assessments
  add constraint kb_aa_affect_unmeasurable_iff_no_ref
    check (affect_result is null or ((affect_result = 'unmeasurable') = (vibespec_ref is null)));

alter table public.kb_answer_assessments
  drop constraint if exists kb_aa_affect_requires_rule;
alter table public.kb_answer_assessments
  add constraint kb_aa_affect_requires_rule
    check (affect_result is null or judged_by = 'rule');

alter table public.kb_canonical_revisions
  add column if not exists fact_type text not null default 'canonical_bundle'
    check (fact_type in ('canonical_bundle', 'vibespec')),
  add column if not exists payload jsonb;

create or replace function public.kb_vibespec_l2_only()
returns trigger
language plpgsql
as $$
begin
  if new.fact_type = 'vibespec' then
    if new.payload is null
       or coalesce(new.payload -> 'vector' ->> 'conformanceLevel', '') not in ('L2', 'L3') then
      raise exception 'vibespec canonical fact requires conformanceLevel L2 or L3 (ADR-0029)';
    end if;
    if coalesce(new.payload ->> 'measurement_ref', new.payload ->> 'measurementRef', '') = '' then
      raise exception 'vibespec canonical fact requires measurement_ref (ADR-0029)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_kb_vibespec_l2_only on public.kb_canonical_revisions;
create trigger trg_kb_vibespec_l2_only
  before insert or update on public.kb_canonical_revisions
  for each row execute function public.kb_vibespec_l2_only();

-- ============================================================================
-- 2. affect-tier: LocalRadar (kbl_local_*) 확장 (ADR-0025 방화벽 유지)
-- ============================================================================
alter table public.kbl_local_shops
  add column if not exists vibespec_ref text;

alter table public.kbl_local_cohorts
  add column if not exists alley_ref text,
  add column if not exists alley_segments jsonb;

alter table public.kbl_local_discovery_probes
  add column if not exists tier text not null default 'fact'
    check (tier in ('fact', 'affect'));

alter table public.kbl_local_discovery_mentions
  add column if not exists affect_result text
    check (affect_result in ('match', 'mismatch', 'unspecified', 'unmeasurable'));

-- ============================================================================
-- 3. 공유 사전 등록 레지스트리 확장 (ADR-0030, ADR-0032) 및 AEM 방법 버전 (C-15)
-- ============================================================================
alter table public.preregistrations
  add column if not exists hypothesis_id text,
  add column if not exists owner_system text not null default 'jeongdap'
    check (owner_system in ('jeongdap', 'kbrandlab', 'localradar', 'aem-b2l', 'aem-vbti', 'aem-vf', 'aem-core', 'maps')),
  add column if not exists axis_schema_version text,
  add column if not exists pap_uri text,
  add column if not exists pap_hash text
    check (pap_hash is null or pap_hash ~ '^[a-f0-9]{64}$'),
  add column if not exists frozen_at timestamptz,
  add column if not exists report_uri text,
  add column if not exists resolution_payload jsonb;

create or replace function public.prereg_frozen_guard()
returns trigger
language plpgsql
as $$
begin
  if old.frozen_at is not null then
    if new.hypothesis is distinct from old.hypothesis
       or new.criteria is distinct from old.criteria
       or new.falsification is distinct from old.falsification
       or new.stop_rule is distinct from old.stop_rule
       or new.pap_hash is distinct from old.pap_hash
       or new.frozen_at is distinct from old.frozen_at then
      raise exception 'prereg frozen: immutable after frozen_at (INV-11, ADR-0030)';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_prereg_frozen_guard on public.preregistrations;
create trigger trg_prereg_frozen_guard
  before update on public.preregistrations
  for each row execute function public.prereg_frozen_guard();

update public.preregistrations set owner_system = 'maps' where id in ('PREREG-2026-C13', 'PREREG-2026-C14');
update public.preregistrations set owner_system = 'aem-vbti', axis_schema_version = '5.0-candidate-1', hypothesis_id = 'AEM-F1-F3' where id = 'PREREG-2026-C15';
update public.preregistrations set owner_system = 'kbrandlab', axis_schema_version = '5.0-candidate-1', hypothesis_id = 'H-P3-P2' where id = 'PREREG-2026-C16';

create table if not exists public.aem_method_versions (
  version              text primary key,
  axis_schema_version  text not null,
  stimulus_domains     text[] not null default '{photo,text,music}',
  min_group_n          int not null default 20 check (min_group_n >= 20),
  scale_description    text not null,
  notes                text,
  effective_from       date not null default current_date,
  created_at           timestamptz not null default now()
);

alter table public.aem_method_versions enable row level security;

drop policy if exists aem_method_versions_public_read on public.aem_method_versions;
create policy aem_method_versions_public_read on public.aem_method_versions
  for select to anon, authenticated
  using (true);

drop policy if exists aem_method_versions_service_all on public.aem_method_versions;
create policy aem_method_versions_service_all on public.aem_method_versions
  for all using (auth.role() = 'service_role');

insert into public.aem_method_versions (
  version, axis_schema_version, stimulus_domains, min_group_n, scale_description, notes, effective_from
) values (
  'aem-rating-core@0.1',
  '5.0-candidate-1',
  array['photo', 'text', 'music'],
  20,
  '7칸 양극 척도(-1..+1, 중립 0) + 잘 모르겠어요 분리 집계; 묶음당 응답자 20명 미만 비공개; 사람·AI 비합산',
  'docs/aem-rating-core/README.md KP-01 정본 초안 반영 (C-15)',
  '2026-11-14'
) on conflict (version) do nothing;

-- ============================================================================
-- 4. gap-service 외부 서비스 테이블 (ADR-0031 ~ ADR-0033, ADR-0037)
-- ============================================================================
create table if not exists public.svc_requests (
  request_id      text primary key,
  requester_ref   text not null,
  kind            text not null check (kind in ('probe', 'prereg', 'prepost', 'correction')),
  correlation_id  text not null,
  domain_ref      text not null,
  created_at      timestamptz not null default now(),
  expires_at      timestamptz not null default (now() + interval '30 days')
);

create or replace function public.svc_requests_set_expiry()
returns trigger
language plpgsql
as $$
begin
  if new.created_at is null then
    new.created_at := now();
  end if;
  new.expires_at := new.created_at + interval '30 days';
  return new;
end;
$$;

drop trigger if exists trg_svc_requests_set_expiry on public.svc_requests;
create trigger trg_svc_requests_set_expiry
  before insert on public.svc_requests
  for each row execute function public.svc_requests_set_expiry();

create index if not exists idx_svc_requests_expires
  on public.svc_requests (expires_at);

create table if not exists public.prepost_schedules (
  prepost_id         text primary key,
  target_type        text not null check (target_type in ('brand', 'product', 'poi', 'content_set', 'alley')),
  target_ref         text not null,
  baseline_probe_id  text not null,
  published_at       timestamptz not null,
  schedule           text not null check (schedule in ('quarterly', 'monthly')),
  active             boolean not null default true,
  created_at         timestamptz not null default now()
);

create table if not exists public.prepost_series (
  prepost_id    text not null references public.prepost_schedules(prepost_id) on delete cascade,
  at            timestamptz not null,
  slot_label    text not null default 'before',
  probe_id      text not null,
  bands         jsonb not null,
  verdict_dist  jsonb not null,
  denominators  jsonb not null default '{}'::jsonb,
  created_at    timestamptz not null default now(),
  primary key (prepost_id, at)
);

create table if not exists public.svc_corrections (
  correction_id   text primary key,
  target_ref      text not null,
  claim           text not null,
  evidence_ref    text,
  requester_role  text not null check (requester_role = 'brand_owner'),
  status          text not null default 'received'
                    check (status in ('received', 'reviewing', 'accepted', 'rejected', 'published')),
  submitted_at    timestamptz not null default now(),
  decided_at      timestamptz
);

alter table public.svc_requests      enable row level security;
alter table public.prepost_schedules enable row level security;
alter table public.prepost_series    enable row level security;
alter table public.svc_corrections   enable row level security;

drop policy if exists svc_requests_service_only on public.svc_requests;
create policy svc_requests_service_only on public.svc_requests
  for all using (auth.role() = 'service_role');

drop policy if exists prepost_schedules_service_all on public.prepost_schedules;
create policy prepost_schedules_service_all on public.prepost_schedules
  for all using (auth.role() = 'service_role');

drop policy if exists prepost_schedules_ops_read on public.prepost_schedules;
create policy prepost_schedules_ops_read on public.prepost_schedules
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst', 'lab_org', 'lab_member']));

drop policy if exists prepost_series_service_all on public.prepost_series;
create policy prepost_series_service_all on public.prepost_series
  for all using (auth.role() = 'service_role');

drop policy if exists prepost_series_ops_read on public.prepost_series;
create policy prepost_series_ops_read on public.prepost_series
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst', 'lab_org', 'lab_member']));

drop policy if exists svc_corrections_service_all on public.svc_corrections;
create policy svc_corrections_service_all on public.svc_corrections
  for all using (auth.role() = 'service_role');

drop policy if exists svc_corrections_ops_read on public.svc_corrections;
create policy svc_corrections_ops_read on public.svc_corrections
  for select to authenticated
  using (public.has_any_app_role(array['ops_admin', 'ops_analyst']));
