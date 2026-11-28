-- 20261017000000_population_type_bridge.sql
-- ADR-0037: 20261017000002_jeongdap_phase1_core.sql 실행을 위한 population_type 호환 브리지 및 units 제약 확장
-- 되돌리기:
--   alter table units drop constraint if exists units_sgg_only_local;
--   alter table units add constraint units_sgg_only_local check (population = 'local_gov' or sgg_code is null);
--   drop type if exists population_type;

do $$ begin
  create type population_type as enum ('local_gov', 'special_zone', 'national', 'emd');
exception
  when duplicate_object then null;
end $$;

alter type population add value if not exists 'metro';
alter type population add value if not exists 'basic';
alter type population add value if not exists 'national';
alter type population add value if not exists 'emd';

alter table units drop constraint if exists units_sgg_only_local;
alter table units add constraint units_sgg_only_local
  check (population::text in ('local_gov', 'metro', 'basic') or sgg_code is null);
