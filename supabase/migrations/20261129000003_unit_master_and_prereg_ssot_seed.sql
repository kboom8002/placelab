-- 20261129000003_unit_master_and_prereg_ssot_seed.sql
-- FR-117 · FR-118 · FR-122 · AGENTS.md §7:
--   1) 표준 방법론 버전(v1.0, v1.1, v2.1) 보장
--   2) 자사 사이트(모두의 정답노트) 자체 측정 대상 단위 등록 (AGENTS.md §7)
--   3) 기존 units 행에서 unit_id_map 자동 백필(legacy_kplacelab, mois_sgg 및 증평군 과거 오타 별칭 호환)
--   4) EVIDENCE.md C-12 ~ C-16 사전 등록 정본 레코드 시드
--   5) MAPS 검증용 표준 민간 데모 테넌트·엔티티·속성·정본·간극 시드 (지자체 아님, A원칙 준수)

-- 1. 방법론 버전 보장
insert into public.method_versions (version, named_count, unnamed_count, effective_from, notes)
values
  ('v1.0', 20, 5, '2026-09-05', '모두의 정답노트 초기 표준 방법론'),
  ('v1.1', 20, 5, '2026-10-20', '출처 4단 판정 및 검색 증강 기본 조건 반영'),
  ('v2.1', 15, 5, '2026-09-06', '3-Tier 진단 호환 방법론')
on conflict (version) do nothing;

-- 2. 자사 사이트 자체 점검 단위 (AGENTS.md §7)
insert into public.units (
  id, population, unit_type, name, name_en, sgg_code, domain_form, active, unit_kind, admin_code
) values (
  'nat-jeongdap-self',
  'national',
  'other',
  '모두의 정답노트(자체 점검)',
  'Jeongdap Note Self-Audit',
  null,
  'A',
  true,
  'national',
  'SELF-000'
) on conflict (id) do nothing;

insert into public.unit_domains (unit_id, host, role, scannable, active)
values ('nat-jeongdap-self', 'placelab-navy.vercel.app', 'main', true, true)
on conflict (unit_id, host, role) do nothing;

-- 3. 기존 단위 마스터 unit_id_map 교차 매핑 백필
insert into public.unit_id_map (unit_id, scheme, external_id)
select u.id, 'legacy_kplacelab', u.id
from public.units u
on conflict (scheme, external_id) do nothing;

insert into public.unit_id_map (unit_id, scheme, external_id)
select u.id, 'mois_sgg', u.sgg_code
from public.units u
where u.sgg_code is not null and length(trim(u.sgg_code)) > 0
on conflict (scheme, external_id) do nothing;

-- 증평군 과거 오타 코드(lg-43770)가 들어와도 정본(lg-43745)으로 안전 해석되도록 매핑
insert into public.unit_id_map (unit_id, scheme, external_id)
select 'lg-43745', 'legacy_kplacelab', 'lg-43770'
where exists (select 1 from public.units where id = 'lg-43745')
on conflict (scheme, external_id) do nothing;

-- 4. 사전 등록 정본 시드 (docs/EVIDENCE.md C-12 ~ C-16 일치)
insert into public.preregistrations (
  id, title, claim_id, hypothesis, method_version, method_summary, criteria, falsification, stop_rule, status, published_at
) values
  (
    'PREREG-2026-C12',
    '모두의 정답노트 0단계 도구 검증 1차 사전 등록 (H1–H5)',
    'C-12',
    'H1 재검사 안정성 · H2 위약 거짓 양성 억제 · H3 4단 자동-사람 일치 · H4 검색 도구 효과 · H5 시민 확인단 일치',
    'v1.1',
    '구로·수원·화성 3곳 축소판 및 증평·광주 서구 파일럿 대상 독립 3일 블록 반복 측정',
    'H1 일치도 >= 0.80, H2 위약 거짓 양성 < 5%, H3 카파 >= 0.70, H4 검색 켬 > 끔, H5 확인단 일치율 >= 0.80',
    'H1 < 0.80 또는 H2 >= 5%(10% 이상 시 등장 판정 보류) 또는 H3 < 0.70 또는 H4 역전/무차이 또는 H5 < 0.80',
    '사전 지정 블록 회차 완료 전 중간 결과를 이유로 조기 종료하지 않으며 일 오류율 임계 초과 시에만 기술 중단',
    'published',
    '2026-10-20T00:00:00+09:00'
  ),
  (
    'PREREG-2026-C13',
    'MAPS 스튜디오 정본 정비·간극 처방 순효과 및 비용 효율 사전 등록 (MAPS-H1–H3)',
    'C-13',
    '개입군(treated)과 비개입 대조군 간 이중차분(DiD) 순효과 및 6단계 소거 처방의 간극 해소 유효성 검증',
    'v1.1',
    '비지자체 민간·준공공 코호트에서 모델 지문(canary) 구간 분리 하 개입 전후 재측정',
    'MAPS-H1 순효과 95% CI > 0, MAPS-H2 처방 이행군 간극 해소율 우위, MAPS-H3 메운 간극당 원가 감소',
    'MAPS-H1 순효과 95% CI가 0을 포함하거나 음수, MAPS-H2 무차이, MAPS-H3 원가 미감소',
    '코호트 최소 재측정 주기 도래 전 조기 판정 금지',
    'published',
    '2026-10-23T00:00:00+09:00'
  ),
  (
    'PREREG-2026-C14',
    'AnswerRay 렌즈 1 페이지 신호와 AI 답변 정본 일치·공식 인용 관련성 사전 등록 (ARAY-H1–H3)',
    'C-14',
    '정본 값의 HTML/JSON-LD 가독성 신호 및 robots 개방 선언과 AI 답변 정본 일치율·공식 인용률 간 관련성 검증',
    'v1.1',
    '승인된 민간 MAPS 테넌트 도메인에 SCANNER_UA 비헤드리스 수집 후 동시점 프로브 결과와 비교',
    'ARAY-H1 정본 일치율 차이 95% CI 비포함(0), ARAY-H2 배포 확인 속성 DiD > 0, ARAY-H3 인용률 차이 > 반복 잡음 바닥',
    'ARAY-H1/H2 95% CI가 0 포함 또는 ARAY-H3 차이가 반복 잡음 바닥 이하',
    '최소 민간 테넌트 코호트 확보 및 동결 프로브 세트 완료 시점까지 고정',
    'published',
    '2026-11-28T00:00:00+09:00'
  ),
  (
    'PREREG-2026-C15',
    '사계 장소 사진첩 10초 정동 평정 응답률 및 사실 후보 전환 초안 (AEM-F1, F3)',
    'C-15',
    '스토리 투어 완주자의 10초 정동 평정 응답률(F1) 및 검수 통과 한 줄의 가이드 재료 채택률(F3) 검증',
    null,
    'aem-rating-core@0.1 (5.0-candidate-1, 7칸 척도, 응답자 20명 미만 비공개, 사람·AI 비합산)',
    'F1 4주간 완주자 대비 평정 비율 >= 10%, F3 검수 통과 30건 중 채택 비율 >= 1/3',
    'F1 4주간 10% 미만 또는 F3 검수 통과 30건 시점 채택 비율 1/3 미만',
    'F1 개시 후 4주 마감, F3 검수 통과 30건 도달 시 마감 (중간 결과 기반 조기 중단 금지)',
    'draft',
    null
  ),
  (
    'PREREG-2026-C16',
    '소비자 로컬 탐색 정동 질의 비중 및 AI 정동 묘사 격차 초안 (H-P3, H-P2)',
    'C-16',
    '소비자 로컬·브랜드 탐색 코퍼스의 정동 어휘 비중(H-P3) 및 L2 vibespec 정본 대비 AI 묘사 격차(H-P2) 검증',
    null,
    'K-Brand Lab · 로컬레이다 전용 정동 프로브 Tier (공개 어휘표 v0.1, judged_by = rule, 공공 단위 제외)',
    'H-P3 사전 지정 정동 질의 비중 기준 충족, H-P2 mismatch+unspecified 비율이 반복 잡음 바닥 초과',
    'H-P3 기준 미달 또는 H-P2 격차 분포가 반복 측정 잡음 바닥과 구분되지 않음',
    'PAP 해시 동결 후 지정 200문항 × 50대상 완료 시 마감',
    'draft',
    null
  )
on conflict (id) do nothing;

-- 5. MAPS 민간 데모 기준 시드 (지자체 아님 · A원칙 적격 검증 완료)
insert into public.maps_tenants (
  tenant_id, name, slug, org_type, eligibility_status, primary_domain, contact_email, active
) values (
  'tn_hanbit_clinic_demo',
  '[예시·모의] 한빛수면클리닉',
  'hanbit-sleep-demo',
  'hospital',
  'approved',
  'example.org',
  'ops-demo@example.org',
  true
) on conflict (tenant_id) do nothing;

insert into public.maps_entities (
  entity_id, tenant_id, entity_type, canonical_name, aliases, official_domains, primary_urls, active
) values (
  'ent_hanbit_main',
  'tn_hanbit_clinic_demo',
  'organization',
  '[예시·모의] 한빛수면클리닉 본원',
  array['한빛수면의원'],
  array['example.org'],
  array['https://example.org/'],
  true
) on conflict (entity_id) do nothing;

insert into public.maps_prop_dictionary (
  prop_key, sector, label_ko, value_type, risk_weight, volatility
) values
  ('weekday_hours', 'healthcare', '평일 진료시간', 'hours', 3.00, 'medium'),
  ('saturday_hours', 'healthcare', '토요일 진료시간', 'hours', 3.50, 'medium'),
  ('parking_fee_policy', 'healthcare', '외래 주차 지원 안내', 'text', 2.00, 'low')
on conflict (prop_key) do nothing;

insert into public.maps_fact_versions (
  fact_version_id, tenant_id, entity_id, prop_key, value_norm, value_raw,
  valid_from, source_url, confirm_level, confirmed_by, confirmed_at
) values
  (
    'fv_hanbit_weekday_v1',
    'tn_hanbit_clinic_demo',
    'ent_hanbit_main',
    'weekday_hours',
    '{"open":"09:00","close":"18:30","lunch":"13:00-14:00"}'::jsonb,
    '평일 09:00~18:30 (점심시간 13:00~14:00)',
    '2026-01-01T00:00:00+09:00',
    'https://example.org/',
    'doc_verified',
    'system_seed',
    now()
  ),
  (
    'fv_hanbit_saturday_v1',
    'tn_hanbit_clinic_demo',
    'ent_hanbit_main',
    'saturday_hours',
    '{"open":"09:00","close":"13:30","lunch":null}'::jsonb,
    '토요일 09:00~13:30 (점심시간 없이 진료, 일요일·공휴일 휴진)',
    '2026-01-01T00:00:00+09:00',
    'https://example.org/',
    'doc_verified',
    'system_seed',
    now()
  )
on conflict (fact_version_id) do nothing;

insert into public.maps_gap_tasks (
  gap_task_id, tenant_id, entity_id, prop_key, gap_type, diagnosis_stage, prescription_code,
  priority, demand_score, gap_score, harm_score, feasibility_score, cost_score, status, diagnosis_basis
) values (
  'gt_hanbit_saturday_01',
  'tn_hanbit_clinic_demo',
  'ent_hanbit_main',
  'saturday_hours',
  'G2_fact',
  'S4_parseability',
  'P4_html_table_jsonld',
  0.7800,
  0.8500,
  0.7500,
  0.8000,
  0.9000,
  0.6000,
  'open',
  'seed'
) on conflict (gap_task_id) do nothing;
