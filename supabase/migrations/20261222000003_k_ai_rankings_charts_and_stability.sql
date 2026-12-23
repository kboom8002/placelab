-- 20261222000003_k_ai_rankings_charts_and_stability.sql
-- KRWP02 · FR-KR-02, FR-KR-03, FR-KR-05, FR-KR-06, FR-KR-12 · 공동 계약 1.1 (ops_event):
--   1) public.kr_chart_calculations: 단일 정렬 지표 차트 계산 결과 및 보류/철회 상태 원장
--   2) public.kr_stability_reports: 문턱 0 안정성 검사 결과 (1위 뒤집힘률·엔진 상위5 겹침·요동 문항 앞 12자)
--   3) public.kr_ops_events: 공동 계약 1.1 운영 사건 원장 (message_code 정규식 강제, 개인정보 금지)
--   * 타 범위 테이블 FK/참조 0건, 전 테이블 RLS 활성화 + service_role 전용 정책
--
-- 되돌리는 법 (Down):
--   drop table if exists public.kr_ops_events cascade;
--   drop table if exists public.kr_stability_reports cascade;
--   drop table if exists public.kr_chart_calculations cascade;

-- ============================================================================
-- 1. 차트 계산 결과 (단일 정렬 지표·종합 점수 컬럼 없음)
-- ============================================================================
create table if not exists public.kr_chart_calculations (
  calculation_id         text primary key,
  cycle_id               text not null,
  ranking_kind           text not null check (ranking_kind in ('kpop', 'kbeauty', 'kpoi')),
  chart_id               text not null,
  parcel_set_id          text not null,
  revision               integer not null check (revision >= 1),
  locale                 text not null,
  market                 text not null,
  display_mode           text not null check (
    display_mode in ('combined_with_engine_tabs', 'split_by_engine', 'bucket_only')
  ),
  sort_metric_id         text not null,
  model_changed          boolean not null default false,
  mom_comparison_omitted boolean not null default false,
  status                 text not null check (status in ('draft', 'hold', 'published', 'retracted')),
  hold_reasons           jsonb not null default '[]'::jsonb,
  chart_payload          jsonb not null,
  created_at             timestamptz not null default now(),
  foreign key (parcel_set_id, revision)
    references public.kr_parcel_sets(parcel_set_id, revision) on delete restrict
);

create index if not exists idx_kr_chart_calculations_lookup
  on public.kr_chart_calculations (ranking_kind, cycle_id, chart_id, revision);

-- ============================================================================
-- 2. 문턱 0 안정성 보고 (요동 문항 전문 미저장, 식별자+앞 12자만 jsonb)
-- ============================================================================
create table if not exists public.kr_stability_reports (
  report_id             text primary key,
  cycle_id              text not null,
  ranking_kind          text not null check (ranking_kind in ('kpop', 'kbeauty', 'kpoi')),
  chart_id              text not null,
  parcel_set_id         text not null,
  revision              integer not null check (revision >= 1),
  locale                text not null,
  market                text not null,
  top1_flip_rate        numeric(6,4) not null check (top1_flip_rate >= 0 and top1_flip_rate <= 1),
  engine_overlap_top5   integer not null check (engine_overlap_top5 >= 0 and engine_overlap_top5 <= 5),
  repeats               integer not null check (repeats >= 1),
  format_recommendation text not null check (
    format_recommendation in ('ranking_eligible', 'bucket_and_5_repeats', 'split_by_engine')
  ),
  volatile_questions    jsonb not null default '[]'::jsonb,
  block_event_id        text,
  created_at            timestamptz not null default now(),
  foreign key (parcel_set_id, revision)
    references public.kr_parcel_sets(parcel_set_id, revision) on delete restrict
);

create index if not exists idx_kr_stability_reports_lookup
  on public.kr_stability_reports (cycle_id, ranking_kind, chart_id);

-- ============================================================================
-- 3. 공동 계약 1.1 운영 사건 (ops_event · 자유 문장·개인정보 금지)
-- ============================================================================
create table if not exists public.kr_ops_events (
  record_id              text primary key,
  correlation_id         text not null,
  scope_id               text not null,
  event_type             text not null,
  severity               text not null check (severity in ('info', 'warn', 'block')),
  subject_refs           text[] not null check (array_length(subject_refs, 1) >= 1),
  metric                 jsonb not null default '{}'::jsonb,
  message_code           text not null check (message_code ~ '^[a-z0-9_]{3,64}$'),
  status                 text not null default 'open' check (status in ('open', 'closed')),
  occurred_at            timestamptz not null,
  recorded_at            timestamptz not null default now(),
  contains_personal_data boolean not null default false check (contains_personal_data = false)
);

create index if not exists idx_kr_ops_events_open_block
  on public.kr_ops_events (status, severity, event_type);

-- ============================================================================
-- 4. 전 테이블 100% RLS 활성화 (service_role 전용)
-- ============================================================================
alter table public.kr_chart_calculations enable row level security;
alter table public.kr_stability_reports  enable row level security;
alter table public.kr_ops_events         enable row level security;

do $$
declare
  tbl text;
begin
  foreach tbl in array array[
    'kr_chart_calculations',
    'kr_stability_reports',
    'kr_ops_events'
  ] loop
    execute format('drop policy if exists %I on public.%I', tbl || '_service_all', tbl);
    execute format(
      'create policy %I on public.%I for all using (auth.role() = ''service_role'')',
      tbl || '_service_all', tbl
    );
  end loop;
end $$;
