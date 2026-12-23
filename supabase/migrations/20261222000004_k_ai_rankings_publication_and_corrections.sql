-- 20261222000004_k_ai_rankings_publication_and_corrections.sql
-- KRWP03 · FR-KR-07, FR-KR-09, FR-KR-10, FR-KR-11, FR-KR-13, FR-KR-14, FR-KR-19:
--   1) public.kr_approval_token_uses: 공동 계약 1.1 approval_token 1회 소진 원장
--   2) public.kr_prenotices: 사전 통지 대상·발송 시각·회신 정정 연결
--   3) public.kr_corrections: K-AI 순위 전용 정정 원장 (타 범위 정정과 분리)
--   4) public.kr_place_conflict_flags: K-POI 공공 예산 측정 장소 표시 및 고침 제안 차단 플래그
--   * 타 범위 테이블 FK/참조 0건, 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   drop table if exists public.kr_place_conflict_flags cascade;
--   drop table if exists public.kr_corrections cascade;
--   drop table if exists public.kr_prenotices cascade;
--   drop table if exists public.kr_approval_token_uses cascade;

-- ============================================================================
-- 1. 승인표 1회 소진 원장 (approval_token 1.1)
-- ============================================================================
create table if not exists public.kr_approval_token_uses (
  token_id              text primary key,
  record_id             text not null,
  decision_kind         text not null check (
    decision_kind in ('publish_chart', 'pass_gate', 'export_aggregate', 'release_persona_external')
  ),
  target_ref            text not null,
  target_sha256         text not null check (target_sha256 ~ '^[a-f0-9]{64}$'),
  paying_customer_count integer not null default 0 check (paying_customer_count >= 0),
  prenotice_recorded    boolean not null default false,
  legal_check           boolean not null default false,
  approvers             jsonb not null,
  consumed_at           timestamptz not null default now(),
  expires_at            timestamptz not null
);

create index if not exists idx_kr_approval_token_uses_target
  on public.kr_approval_token_uses (target_ref, consumed_at desc);

-- ============================================================================
-- 2. 사전 통지 기록 (타 대상 수치 미포함)
-- ============================================================================
create table if not exists public.kr_prenotices (
  prenotice_id        text primary key,
  cycle_id            text not null,
  ranking_kind        text not null check (ranking_kind in ('kpop', 'kbeauty', 'kpoi')),
  chart_id            text not null,
  entity_id           text not null,
  reason_code         text not null check (
    reason_code in ('non_overlapping_drop', 'article_low_value_mention', 'brand_accuracy_below_band')
  ),
  sent_at             timestamptz not null,
  reply_status        text not null default 'none' check (
    reply_status in ('none', 'replied_explanation', 'replied_correction_filed')
  ),
  reply_correction_id text
);

create index if not exists idx_kr_prenotices_cycle_chart
  on public.kr_prenotices (cycle_id, ranking_kind, chart_id);

-- ============================================================================
-- 3. K-AI 순위 전용 정정 원장
-- ============================================================================
create table if not exists public.kr_corrections (
  correction_id   text primary key,
  cycle_id        text not null,
  cycle_sequence  integer not null check (cycle_sequence >= 1),
  ranking_kind    text not null check (ranking_kind in ('kpop', 'kbeauty', 'kpoi')),
  chart_id        text not null,
  old_url         text not null,
  status          text not null default 'open' check (status in ('open', 'resolved', 'rejected')),
  reason          text not null,
  updated_summary text,
  resolved_at     timestamptz,
  created_at      timestamptz not null default now()
);

create index if not exists idx_kr_corrections_kind_status
  on public.kr_corrections (ranking_kind, status, cycle_sequence);

-- ============================================================================
-- 4. K-POI 공공 예산 측정 장소 이해충돌 플래그
-- ============================================================================
create table if not exists public.kr_place_conflict_flags (
  place_id                      text not null,
  budget_year                   integer not null check (budget_year >= 2020 and budget_year <= 2100),
  public_budget_measured        boolean not null,
  source_ref                    text not null,
  commercial_remediation_blocked boolean not null,
  recorded_at                   timestamptz not null default now(),
  primary key (place_id, budget_year)
);

-- ============================================================================
-- 5. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.kr_approval_token_uses  enable row level security;
alter table public.kr_prenotices           enable row level security;
alter table public.kr_corrections          enable row level security;
alter table public.kr_place_conflict_flags enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kr_approval_token_uses',
    'kr_prenotices',
    'kr_corrections',
    'kr_place_conflict_flags'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
