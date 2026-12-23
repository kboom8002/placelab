-- 20261222000006_k_ai_rankings_newcomer_proof.sql
-- KRWP05 · FR-KR-16 · 신인 증명(사다리 L0~L4·안전·해자, 8주 5짝·3시점 비교, R1~R3 판정):
--   1) public.kr_newcomer_studies: 사전 등록 참조 필수 연구 메타 및 R1~R3 판정
--   2) public.kr_newcomer_pairs: 처치군/비교군 짝 및 사유 필수 제외 원장
--   3) public.kr_newcomer_snapshots: 평가용(evaluation) 질문 풀 전용 시점별 사다리·안전·해자 스냅샷
--   * 타 범위 테이블 FK/참조 0건, 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   drop table if exists public.kr_newcomer_snapshots cascade;
--   drop table if exists public.kr_newcomer_pairs cascade;
--   drop table if exists public.kr_newcomer_studies cascade;

-- ============================================================================
-- 1. 신인 증명 연구 (사전 등록 참조 필수)
-- ============================================================================
create table if not exists public.kr_newcomer_studies (
  study_id                text primary key,
  prereg_ref              text not null check (length(trim(prereg_ref)) > 0),
  r1_verdict              text not null default 'pending' check (r1_verdict in ('pass', 'fail', 'pending')),
  r2_verdict              text not null default 'pending' check (r2_verdict in ('pass', 'fail', 'pending')),
  r3_verdict              text not null default 'pending' check (r3_verdict in ('pass', 'fail', 'pending')),
  launchpad_sell_eligible boolean not null default false,
  post_hoc_notes          jsonb not null default '[]'::jsonb,
  created_at              timestamptz not null default now()
);

-- ============================================================================
-- 2. 처치군/비교군 짝 (제외 시 사유 필수)
-- ============================================================================
create table if not exists public.kr_newcomer_pairs (
  study_id            text not null references public.kr_newcomer_studies(study_id) on delete cascade,
  pair_no             integer not null check (pair_no >= 1),
  treatment_entity_id text not null,
  control_entity_id   text not null,
  excluded            boolean not null default false,
  exclusion_reason    text,
  updated_at          timestamptz not null default now(),
  primary key (study_id, pair_no),
  check (excluded = false or (exclusion_reason is not null and length(trim(exclusion_reason)) > 0))
);

-- ============================================================================
-- 3. 시점별 평가 스냅샷 (개선용 질문 혼입 차단)
-- ============================================================================
create table if not exists public.kr_newcomer_snapshots (
  snapshot_id    text primary key,
  study_id       text not null references public.kr_newcomer_studies(study_id) on delete cascade,
  pair_no        integer not null check (pair_no >= 1),
  arm            text not null check (arm in ('treatment', 'control')),
  timepoint      text not null check (timepoint in ('t0', 't4w', 't8w')),
  question_pool  text not null check (question_pool = 'evaluation'),
  ladder_metrics jsonb not null,
  safety_metrics jsonb not null,
  moat_metrics   jsonb not null,
  measured_at    timestamptz not null default now()
);

create index if not exists idx_kr_newcomer_snapshots_study
  on public.kr_newcomer_snapshots (study_id, pair_no, timepoint);

-- ============================================================================
-- 4. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.kr_newcomer_studies   enable row level security;
alter table public.kr_newcomer_pairs     enable row level security;
alter table public.kr_newcomer_snapshots enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kr_newcomer_studies',
    'kr_newcomer_pairs',
    'kr_newcomer_snapshots'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
