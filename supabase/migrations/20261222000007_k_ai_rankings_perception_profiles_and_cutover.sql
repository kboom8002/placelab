-- 20261222000007_k_ai_rankings_perception_profiles_and_cutover.sql
-- KRWP06 · FR-KR-17 · 공동 계약 1.1 ai_perception_profile 저장 및 질문 은행 전환 설정:
--   1) public.kr_ai_perception_profiles: 대상 × 언어 × 모델 계열별 1.1 인식 프로필 원장 (합성 지수·개인정보 금지)
--   2) public.kr_question_bank_cutover: 옛 질문 경로 읽기 전용 플래그 및 설정값 전환일 (기본 null = 사람 결정 대기)
--   * 타 범위 테이블 FK/참조 0건, 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   drop table if exists public.kr_question_bank_cutover cascade;
--   drop table if exists public.kr_ai_perception_profiles cascade;

-- ============================================================================
-- 1. 공동 계약 1.1 AI 인식 프로필 원장
-- ============================================================================
create table if not exists public.kr_ai_perception_profiles (
  record_id              text primary key,
  correlation_id         text not null,
  scope_id               text not null,
  entity_ref             text not null,
  ranking_kind           text not null check (ranking_kind in ('kpop', 'kbeauty', 'kpoi')),
  cycle_id               text not null check (cycle_id ~ '^\d{4}-\d\d(-[a-z0-9]+)?$'),
  parcel_set_id          text not null,
  revision               integer not null check (revision >= 1),
  locale                 text not null,
  market                 text not null,
  model_family           text not null,
  model_version          text not null,
  data_origin            text not null check (data_origin in ('measured', 'computed')),
  profile_payload        jsonb not null,
  contains_personal_data boolean not null default false check (contains_personal_data = false),
  recorded_at            timestamptz not null default now()
);

create index if not exists idx_kr_ai_perception_profiles_lookup
  on public.kr_ai_perception_profiles (ranking_kind, cycle_id, entity_ref, locale);

-- ============================================================================
-- 2. 옛 질문 경로 전환일 설정 (사람이 정하는 설정값, 기본 null)
-- ============================================================================
create table if not exists public.kr_question_bank_cutover (
  config_key       text primary key,
  legacy_read_only boolean not null default true,
  cutover_date     date,
  decision_ref     text,
  updated_by       text not null default 'system',
  updated_at       timestamptz not null default now()
);

insert into public.kr_question_bank_cutover (
  config_key, legacy_read_only, cutover_date, decision_ref, updated_by
) values (
  'dmoment_direct_ingest', true, null, 'KRWP06-default-config', 'system'
) on conflict (config_key) do nothing;

-- ============================================================================
-- 3. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.kr_ai_perception_profiles enable row level security;
alter table public.kr_question_bank_cutover  enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kr_ai_perception_profiles',
    'kr_question_bank_cutover'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
