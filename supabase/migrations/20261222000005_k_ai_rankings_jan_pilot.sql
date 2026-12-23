-- 20261222000005_k_ai_rankings_jan_pilot.sql
-- KRWP04 · FR-KR-15 · 1월 시험 실행 준비 (실제 유료 호출 금지, 계획 슬롯·진단 원장 분리·관문 0 판정표):
--   1) public.kr_diagnostic_slots: 진단 시연 세트(66·90) 전용 슬롯 원장 (순위 계획 슬롯과 물리 분리)
--   2) public.kr_gate0_tables: 관문 0 판정표, 브랜드 인용 출처 도메인 집계, SHA-256 지문 및 gate.ready 참조
--   * 타 범위 테이블 FK/참조 0건, 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   drop table if exists public.kr_gate0_tables cascade;
--   drop table if exists public.kr_diagnostic_slots cascade;

-- ============================================================================
-- 1. 진단 시연 세트 전용 계획 슬롯 (순위 kr_planned_slots 와 분리)
-- ============================================================================
create table if not exists public.kr_diagnostic_slots (
  slot_id                 text primary key,
  diagnostic_set_id       text not null,
  question_id             text not null,
  engine                  text not null,
  requested_model_version text not null,
  responded_model_version text,
  repeat_no               integer not null check (repeat_no >= 1),
  locale_support          text not null default 'supported' check (
    locale_support in ('supported', 'not_supported')
  ),
  web_search_status       text not null default 'unknown' check (
    web_search_status in ('used', 'unused', 'unknown')
  ),
  status                  text not null default 'unattempted' check (
    status in ('unattempted', 'running', 'adopted', 'failed', 'cancelled')
  ),
  unattempted_reason      text,
  created_at              timestamptz not null default now()
);

create index if not exists idx_kr_diagnostic_slots_set
  on public.kr_diagnostic_slots (diagnostic_set_id, status);

-- ============================================================================
-- 2. 관문 0 판정표 원장
-- ============================================================================
create table if not exists public.kr_gate0_tables (
  table_id               text primary key,
  cycle_id               text not null,
  entries                jsonb not null,
  brand_citation_summary jsonb not null,
  table_sha256           text not null check (table_sha256 ~ '^[a-f0-9]{64}$'),
  gate_ready_event_id    text,
  created_at             timestamptz not null default now()
);

create index if not exists idx_kr_gate0_tables_cycle
  on public.kr_gate0_tables (cycle_id, created_at desc);

-- ============================================================================
-- 3. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.kr_diagnostic_slots enable row level security;
alter table public.kr_gate0_tables     enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kr_diagnostic_slots',
    'kr_gate0_tables'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
