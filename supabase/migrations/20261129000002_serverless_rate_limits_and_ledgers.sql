-- 20261129000002_serverless_rate_limits_and_ledgers.sql
-- FR-115 · ADR-0038: 서버리스 무상태 원자적 레이트리밋 버킷 및 결제 웹훅 멱등성 원장
-- 되돌리기:
--   drop function if exists public.consume_rate_limit(text, text, int, int);
--   drop table if exists public.maps_webhook_events;
--   drop table if exists public.api_rate_limit_buckets;

create table if not exists public.api_rate_limit_buckets (
  scope        text        not null,
  subject_hash text        not null,
  window_start timestamptz not null,
  hit_count    int         not null default 1 check (hit_count >= 1),
  updated_at   timestamptz not null default now(),
  primary key (scope, subject_hash, window_start)
);

create index if not exists idx_api_rate_limit_updated
  on public.api_rate_limit_buckets (updated_at);

alter table public.api_rate_limit_buckets enable row level security;

drop policy if exists api_rate_limit_service_only on public.api_rate_limit_buckets;
create policy api_rate_limit_service_only on public.api_rate_limit_buckets
  for all using (auth.role() = 'service_role');

create or replace function public.consume_rate_limit(
  p_scope text,
  p_subject_hash text,
  p_max_hits int,
  p_window_sec int
)
returns table (
  allowed boolean,
  current_hits int,
  retry_after_sec int
)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := clock_timestamp();
  v_epoch bigint := extract(epoch from v_now)::bigint;
  v_win_sec int := greatest(p_window_sec, 1);
  v_bucket_epoch bigint := (v_epoch / v_win_sec) * v_win_sec;
  v_window_start timestamptz := to_timestamp(v_bucket_epoch);
  v_hits int;
begin
  delete from public.api_rate_limit_buckets
  where updated_at < v_now - interval '2 days';

  insert into public.api_rate_limit_buckets (scope, subject_hash, window_start, hit_count, updated_at)
  values (p_scope, p_subject_hash, v_window_start, 1, v_now)
  on conflict (scope, subject_hash, window_start)
  do update set
    hit_count = public.api_rate_limit_buckets.hit_count + 1,
    updated_at = v_now
  returning hit_count into v_hits;

  return query
  select
    (v_hits <= p_max_hits) as allowed,
    v_hits as current_hits,
    greatest(((v_bucket_epoch + v_win_sec) - v_epoch)::int, 1) as retry_after_sec;
end;
$$;

revoke all on function public.consume_rate_limit(text, text, int, int) from public, anon, authenticated;
grant execute on function public.consume_rate_limit(text, text, int, int) to service_role;

create table if not exists public.maps_webhook_events (
  event_key      text        primary key,
  provider       text        not null default 'toss',
  payload_sha256 text        not null,
  order_id       text,
  received_at    timestamptz not null default now()
);

alter table public.maps_webhook_events enable row level security;

drop policy if exists maps_webhook_events_service_only on public.maps_webhook_events;
create policy maps_webhook_events_service_only on public.maps_webhook_events
  for all using (auth.role() = 'service_role');
