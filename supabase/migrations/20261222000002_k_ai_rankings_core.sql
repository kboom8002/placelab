-- 20261222000002_k_ai_rankings_core.sql
-- KRWP01 · FR-KR-01, FR-KR-04, FR-KR-08 · 공동 계약 1.1 (KPL-3) · 제안 ADR-0046 (순위 출력 기본 잠금):
--   1) public.kr_parcel_sets / public.kr_parcel_items: BSW 동결 ranking_parcel_set 불변 저장 (고객·주문·팬 컬럼 0건)
--   2) public.kr_freeze_conflicts: 동일 (parcel_set_id, revision) 다른 freeze_sha256 충돌 격리 (두 지문 보존)
--   3) public.kr_rejected_deliveries: 소비자 허용 목록 밖 수신 거부 로그 (payload 컬럼 없음)
--   4) public.kr_planned_slots: 판본별 계획 슬롯 (미시도 unattempted 보존)
--   5) public.kr_public_input_manifests: 회차·판본별 공개 계산 입력 목록(inputs.json)
--   6) public.kpl2_snapshots 보강: ranking_unlocked_by_policy 컬럼 및 RANK_ELIGIBLE 정책 제약
--   7) public.kpl2_feature_flags 시드: k_ai_ranking_output_unlocked=false
--   * 공공 측정 테이블 FK/참조 0건, 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   delete from public.kpl2_feature_flags where flag_key = 'k_ai_ranking_output_unlocked';
--   alter table public.kpl2_snapshots drop constraint if exists kpl2_snapshots_ranking_policy_chk;
--   alter table public.kpl2_snapshots drop column if exists ranking_unlocked_by_policy;
--   drop table if exists public.kr_public_input_manifests cascade;
--   drop table if exists public.kr_planned_slots cascade;
--   drop table if exists public.kr_rejected_deliveries cascade;
--   drop table if exists public.kr_freeze_conflicts cascade;
--   drop table if exists public.kr_parcel_items cascade;
--   drop table if exists public.kr_parcel_sets cascade;

-- ============================================================================
-- 1. 동결 필지 세트 (ranking_parcel_set, 고객·주문·팬 컬럼 0건)
-- ============================================================================
create table if not exists public.kr_parcel_sets (
  parcel_set_id          text not null,
  revision               int not null check (revision >= 1),
  record_id              text not null,
  correlation_id         text not null,
  scope_id               text not null,
  ranking_kind           text not null check (ranking_kind in ('kpop', 'kbeauty', 'kpoi')),
  cycle_id               text not null check (cycle_id ~ '^\d{4}-\d\d(-[a-z0-9]+)?$'),
  panel_fingerprint      text not null check (panel_fingerprint ~ '^[a-f0-9]{64}$'),
  freeze_sha256          text not null check (freeze_sha256 ~ '^[a-f0-9]{64}$'),
  frozen_at              timestamptz not null,
  prereg_ref             text not null,
  minors_policy          text not null check (minors_policy = 'group_only'),
  contains_personal_data boolean not null check (contains_personal_data = false),
  received_at            timestamptz not null default now(),
  primary key (parcel_set_id, revision)
);

create table if not exists public.kr_parcel_items (
  parcel_set_id        text not null,
  revision             int not null,
  parcel_id            text not null,
  parcel_revision      int not null check (parcel_revision >= 1),
  chart_id             text not null check (chart_id ~ '^(AV(0[1-9]|1[0-2])|KB-[A-Z0-9-]+|KP-[A-Z0-9-]+)$'),
  locale               text not null,
  market               text not null,
  question_fingerprint text not null check (question_fingerprint ~ '^[a-f0-9]{64}$'),
  primary key (parcel_set_id, revision, parcel_id),
  foreign key (parcel_set_id, revision)
    references public.kr_parcel_sets(parcel_set_id, revision) on delete restrict
);

-- ============================================================================
-- 2. 동결 충돌 격리 (F03 · 두 지문 모두 보존)
-- ============================================================================
create table if not exists public.kr_freeze_conflicts (
  conflict_id            text primary key,
  parcel_set_id          text not null,
  revision               int not null check (revision >= 1),
  existing_freeze_sha256 text not null check (existing_freeze_sha256 ~ '^[a-f0-9]{64}$'),
  incoming_freeze_sha256 text not null check (incoming_freeze_sha256 ~ '^[a-f0-9]{64}$'),
  incoming_record_id     text not null,
  detected_at            timestamptz not null default now()
);

create index if not exists idx_kr_freeze_conflicts_parcel_rev
  on public.kr_freeze_conflicts (parcel_set_id, revision);

-- ============================================================================
-- 3. 소비자 허용 목록 밖 수신 거부 로그 (F09/F15/F36 · payload 비저장)
-- ============================================================================
create table if not exists public.kr_rejected_deliveries (
  rejection_id   text primary key,
  request_id     text not null,
  record_kind    text not null,
  producer       text not null,
  rejection_code text not null check (rejection_code = 'consumer_not_allowed'),
  rejected_at    timestamptz not null default now()
);

create index if not exists idx_kr_rejected_deliveries_request
  on public.kr_rejected_deliveries (request_id);

-- ============================================================================
-- 4. 판본별 계획 슬롯 (미시도 unattempted 보존)
-- ============================================================================
create table if not exists public.kr_planned_slots (
  slot_id            text primary key,
  parcel_set_id      text not null,
  revision           int not null,
  freeze_sha256      text not null check (freeze_sha256 ~ '^[a-f0-9]{64}$'),
  parcel_id          text not null,
  chart_id           text not null,
  locale             text not null,
  market             text not null,
  engine             text not null,
  model_version      text not null,
  repeat_no          int not null check (repeat_no >= 1),
  status             text not null default 'unattempted' check (
    status in ('unattempted', 'running', 'adopted', 'failed', 'cancelled')
  ),
  unattempted_reason text,
  created_at         timestamptz not null default now(),
  foreign key (parcel_set_id, revision)
    references public.kr_parcel_sets(parcel_set_id, revision) on delete restrict,
  unique (parcel_set_id, revision, parcel_id, engine, model_version, repeat_no)
);

-- ============================================================================
-- 5. 공개 계산 입력 목록 (inputs.json · 관측/판독 외 혼입 금지)
-- ============================================================================
create table if not exists public.kr_public_input_manifests (
  cycle_id        text not null,
  parcel_set_id   text not null,
  revision        int not null,
  freeze_sha256   text not null check (freeze_sha256 ~ '^[a-f0-9]{64}$'),
  manifest_sha256 text not null check (manifest_sha256 ~ '^[a-f0-9]{64}$'),
  entries         jsonb not null,
  generated_at    timestamptz not null default now(),
  primary key (cycle_id, parcel_set_id, revision),
  foreign key (parcel_set_id, revision)
    references public.kr_parcel_sets(parcel_set_id, revision) on delete restrict
);

-- ============================================================================
-- 6. P08 순위 출력 잠금 DB 보강 (kpl2_snapshots + 기능 플래그)
-- ============================================================================
alter table public.kpl2_snapshots
  add column if not exists ranking_unlocked_by_policy boolean not null default false;

alter table public.kpl2_snapshots
  drop constraint if exists kpl2_snapshots_ranking_policy_chk;

alter table public.kpl2_snapshots
  add constraint kpl2_snapshots_ranking_policy_chk
    check (not (decision = 'RANK_ELIGIBLE' and ranking_unlocked_by_policy = false));

insert into public.kpl2_feature_flags (flag_key, enabled, updated_by)
values ('k_ai_ranking_output_unlocked', false, 'system')
on conflict (flag_key) do nothing;

-- ============================================================================
-- 7. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.kr_parcel_sets            enable row level security;
alter table public.kr_parcel_items           enable row level security;
alter table public.kr_freeze_conflicts       enable row level security;
alter table public.kr_rejected_deliveries    enable row level security;
alter table public.kr_planned_slots          enable row level security;
alter table public.kr_public_input_manifests enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kr_parcel_sets',
    'kr_parcel_items',
    'kr_freeze_conflicts',
    'kr_rejected_deliveries',
    'kr_planned_slots',
    'kr_public_input_manifests'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
