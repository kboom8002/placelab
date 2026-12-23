-- 20261222000001_fan_prior_core.sql
-- FPWP01 · FR-FP-01 ~ FR-FP-03 · 제안 ADR-0043 (기능 플래그 OFF 기본):
--   1) public.fp_question_bank: 동결 질문 + D-MOMENT 팬 질문 은행 (원문 미개작, 별칭 보존, 가명 키·공공 단위 차단)
--   2) public.fp_question_ingest_log: D-MOMENT 반입 멱등성 원장 (개인정보·가명 키·수신자 식별자 컬럼 없음)
--   3) public.fp_perception_profiles: K-STAR 실측 기반 대상 × 언어 × 모델 AI 인식 프로필 (미성년 solo 차단)
--   4) public.kpl2_feature_flags 시드: fan_prior_export_enabled=false, fan_prior_dmoment_ingest_enabled=false
--   * 공공 측정 테이블(units, facts, probe_*, observations, item_results, verdicts, publications, corrections, citizen_reports, spec_*) 참조/FK 0건
--   * 받는 쪽(personalab)·테넌트·고객·순위·점수·원문 컬럼 0건
--   * 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   delete from public.kpl2_feature_flags
--    where flag_key in ('fan_prior_export_enabled', 'fan_prior_dmoment_ingest_enabled');
--   drop table if exists public.fp_perception_profiles cascade;
--   drop table if exists public.fp_question_ingest_log cascade;
--   drop table if exists public.fp_question_bank cascade;

-- ============================================================================
-- 1. 팬 질문 은행 (FR-FP-01 · FR-FP-02)
-- ============================================================================
create table if not exists public.fp_question_bank (
  question_id    text primary key,
  normalized_key text not null,
  canonical_text text not null,
  aliases        text[] not null default '{}',
  lang           text not null check (
    lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$' and char_length(lang) <= 15
  ),
  kind           text not null check (
    kind in ('intro', 'official', 'recent', 'photo', 'rumor', 'voice')
  ),
  entity_id      text check (
    entity_id is null or entity_id !~* '^(lg|sz|nat|ag)-'
  ),
  frequency      int check (frequency is null or frequency >= 0),
  source         text not null check (
    source in ('kplacelab_probe', 'dmoment_starpage', 'dmoment_zero_result', 'editor')
  ),
  ingest_channel text not null default 'kplacelab_probe' check (
    ingest_channel in ('dmoment_direct', 'bsw_parcel', 'kplacelab_probe', 'editor')
  ),
  bsw_parcel_id  text,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now(),
  unique (lang, normalized_key),
  constraint fp_question_bank_no_pseudonym_chk
    check (canonical_text !~* '\bpk_[a-z0-9]{16,64}\b')
);

create index if not exists idx_fp_question_bank_entity_lang
  on public.fp_question_bank (entity_id, lang);

-- ============================================================================
-- 2. D-MOMENT 팬 질문 반입 멱등성 원장 (수신자·개인정보·가명 키 없음)
-- ============================================================================
create table if not exists public.fp_question_ingest_log (
  bundle_id      text primary key,
  payload_sha256 text not null check (payload_sha256 ~ '^[a-f0-9]{64}$'),
  object_version int not null check (object_version >= 1),
  accepted_count int not null check (accepted_count >= 0),
  merged_count   int not null check (merged_count >= 0),
  status         text not null check (status in ('accepted', 'rejected')),
  ingested_at    timestamptz not null default now()
);

-- ============================================================================
-- 3. K-STAR 실측 기반 AI 인식 프로필 (FR-FP-03 · 미성년 solo 차단)
-- ============================================================================
create table if not exists public.fp_perception_profiles (
  profile_id      text primary key,
  entity_id       text not null check (entity_id !~* '^(lg|sz|nat|ag)-'),
  entity_type     text not null check (
    entity_type in ('group', 'solo', 'unit', 'work', 'brand', 'poi')
  ),
  is_minor_entity boolean not null default false,
  lang            text not null check (
    lang ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8}){0,2}$' and char_length(lang) <= 15
  ),
  model           text not null,
  model_family    text not null,
  prompt_version  text not null,
  search_enabled  boolean not null,
  observed_at     timestamptz not null,
  n_responses     int not null check (n_responses >= 1),
  verdict6        jsonb not null,
  stability       text not null check (
    stability in ('stable', 'unstable', 'undetermined')
  ),
  attributes      jsonb not null default '[]'::jsonb,
  source_origin   text not null check (source_origin = 'live'),
  object_version  int not null default 1 check (object_version >= 1),
  created_at      timestamptz not null default now(),
  constraint fp_profiles_no_minor_solo_chk
    check (not (is_minor_entity = true and entity_type = 'solo'))
);

create index if not exists idx_fp_perception_profiles_entity_lang_model
  on public.fp_perception_profiles (entity_id, lang, model, object_version);

-- ============================================================================
-- 4. 기능 플래그 시드 (ADR-0043 채택 전 기본 OFF)
-- ============================================================================
insert into public.kpl2_feature_flags (flag_key, enabled, updated_by)
values
  ('fan_prior_export_enabled', false, 'system'),
  ('fan_prior_dmoment_ingest_enabled', false, 'system')
on conflict (flag_key) do nothing;

-- ============================================================================
-- 5. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.fp_question_bank       enable row level security;
alter table public.fp_question_ingest_log enable row level security;
alter table public.fp_perception_profiles enable row level security;

drop policy if exists fp_question_bank_service_all on public.fp_question_bank;
create policy fp_question_bank_service_all on public.fp_question_bank
  for all using (auth.role() = 'service_role');

drop policy if exists fp_question_ingest_log_service_all on public.fp_question_ingest_log;
create policy fp_question_ingest_log_service_all on public.fp_question_ingest_log
  for all using (auth.role() = 'service_role');

drop policy if exists fp_perception_profiles_service_all on public.fp_perception_profiles;
create policy fp_perception_profiles_service_all on public.fp_perception_profiles
  for all using (auth.role() = 'service_role');
