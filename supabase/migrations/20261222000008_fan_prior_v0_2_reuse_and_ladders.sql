-- 20261222000008_fan_prior_v0_2_reuse_and_ladders.sql
-- FPWP06 · FR-FP-12 ~ FR-FP-16 · 제안 ADR-0049 (기본 OFF):
--   1) public.fp_perception_profiles 가산 컬럼: profile_source, parcel_set_id, parcel_set_revision, v11_export_eligible
--   2) 따로 측정한 프로필(separate_measurement)의 1.1 송신 DB 수준 차단 제약
--   3) public.kpl2_feature_flags 시드: fan_prior_reuse_ranking_runs=false (ADR-0049 채택 전 기본 OFF)
--   * 타 범위 테이블 FK/참조 0건
--
-- 되돌리는 법 (Down):
--   delete from public.kpl2_feature_flags where flag_key = 'fan_prior_reuse_ranking_runs';
--   alter table public.fp_perception_profiles
--     drop constraint if exists fp_profiles_separate_no_v11_chk,
--     drop column if exists v11_export_eligible,
--     drop column if exists parcel_set_revision,
--     drop column if exists parcel_set_id,
--     drop column if exists profile_source;

alter table public.fp_perception_profiles
  add column if not exists profile_source text not null default 'separate_measurement'
    check (profile_source in ('ranking_reuse', 'separate_measurement'));

alter table public.fp_perception_profiles
  add column if not exists parcel_set_id text;

alter table public.fp_perception_profiles
  add column if not exists parcel_set_revision int
    check (parcel_set_revision is null or parcel_set_revision >= 1);

alter table public.fp_perception_profiles
  add column if not exists v11_export_eligible boolean not null default false;

alter table public.fp_perception_profiles
  drop constraint if exists fp_profiles_separate_no_v11_chk;

alter table public.fp_perception_profiles
  add constraint fp_profiles_separate_no_v11_chk
    check (not (profile_source = 'separate_measurement' and v11_export_eligible = true));

insert into public.kpl2_feature_flags (flag_key, enabled, updated_by)
values ('fan_prior_reuse_ranking_runs', false, 'system')
on conflict (flag_key) do nothing;
