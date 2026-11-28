-- affect_tier 초안 · 스테이징 전용 · 운영 반영은 ADR 채택 후 별도 승인
-- 1) 프로브 Tier
alter table kb_probe_sets add column if not exists tier text default 'fact' check (tier in ('fact','affect'));
alter table kb_probes add column if not exists domain text check (domain in ('space','product','content','alley','clinic_experience'));
alter table kb_probes add column if not exists target_type text check (target_type in ('brand','product','poi','alley','content'));  -- public_unit 없음 (ADR-0028)
alter table kb_probes add column if not exists expected_axes jsonb;
alter table kb_probes add column if not exists axis_schema_version text check (axis_schema_version is null or axis_schema_version ~ '^[0-9]+\.[0-9]+-(candidate|confirmed)-[0-9]+$');
alter table kb_probes add column if not exists linked_vibespec_refs text[];
-- 2) 정동 판정 (기존 answer_assessments 확장; judged_by는 rule만)
alter table kb_answer_assessments add column if not exists affect_result text check (affect_result in ('match','mismatch','unspecified','unmeasurable'));
alter table kb_answer_assessments add column if not exists extracted_terms jsonb;
alter table kb_answer_assessments add column if not exists axis_results jsonb;
alter table kb_answer_assessments add column if not exists excluded_axes text[];
alter table kb_answer_assessments add column if not exists lexicon_version text;
alter table kb_answer_assessments add column if not exists axis_schema_version text;
alter table kb_answer_assessments add column if not exists sealed_rule_version text;
alter table kb_answer_assessments add column if not exists vibespec_ref text;
alter table kb_answer_assessments drop constraint if exists kb_aa_affect_unmeasurable_iff_no_ref;
alter table kb_answer_assessments add constraint kb_aa_affect_unmeasurable_iff_no_ref
  check (affect_result is null or ((affect_result = 'unmeasurable') = (vibespec_ref is null)));
-- judged_by 제약은 기존 것을 유지(rule만). 있는지 확인 후 없으면:
-- alter table kb_answer_assessments add constraint kb_aa_judged_by_rule check (judged_by = 'rule');
-- 3) 정본 vibespec (ADR-0029)
-- kb_canonical_revisions.fact_type 이 enum/check 라면 'vibespec' 추가; L1 거부는 트리거로
create or replace function kb_vibespec_l2_only() returns trigger language plpgsql as $$
begin
  if new.fact_type = 'vibespec' then
    if coalesce(new.payload->'vector'->>'conformanceLevel','') not in ('L2','L3') then
      raise exception 'vibespec canonical fact requires conformanceLevel L2/L3 (ADR-0029)';
    end if;
    if new.payload->>'measurement_ref' is null then raise exception 'vibespec requires measurement_ref'; end if;
  end if;
  return new;
end $$;
drop trigger if exists trg_kb_vibespec_l2_only on kb_canonical_revisions;
create trigger trg_kb_vibespec_l2_only before insert or update on kb_canonical_revisions
  for each row execute function kb_vibespec_l2_only();
-- 4) 로컬레이다 연결 (ADR-0025 방화벽 유지: 공익 테이블 참조 없음)
alter table public.kbl_local_shops add column if not exists vibespec_ref text;
alter table public.kbl_local_cohorts add column if not exists alley_ref text;
alter table public.kbl_local_cohorts add column if not exists alley_segments jsonb;
alter table public.kbl_local_discovery_probes add column if not exists tier text default 'fact' check (tier in ('fact','affect'));
alter table public.kbl_local_discovery_mentions add column if not exists affect_result text check (affect_result in ('match','mismatch','unspecified','unmeasurable'));
-- 5) 사전 등록 확장 (ADR-0030) — 실제 테이블명은 …013 마이그레이션 확인 후 치환
-- alter table prereg add column if not exists hypothesis_id text, add column if not exists owner_system text
--   check (owner_system in ('jeongdap','kbrandlab','localradar','aem-b2l','aem-vbti','aem-vf','aem-core')),
--   add column if not exists axis_schema_version text, add column if not exists pap_uri text, add column if not exists pap_hash text,
--   add column if not exists frozen_at timestamptz, add column if not exists status text default 'draft' check (status in ('draft','frozen','collecting','reported')),
--   add column if not exists report_uri text;
-- 동결 후 변경 거부 트리거: status in ('frozen','collecting','reported') 이면 hypothesis/primary_outcome/pap_hash 변경 시 raise
