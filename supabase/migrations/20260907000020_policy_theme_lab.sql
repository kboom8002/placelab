-- supabase/migrations/20260907000020_policy_theme_lab.sql
-- Policy Theme Lab (PRD v3.0, FR-60 ~ FR-68, ADR-0037 namespace isolated as theme_questions)
-- 주민 질문·불편 수집에서 질문 지도, 정책 테마 발굴 및 진단 질문 연동을 위한 데이터 모델

-- 1. 수집 미션 대장 (FR-60)
create table if not exists collection_missions (
  id uuid primary key default gen_random_uuid(),
  unit_id text references units(id) on delete cascade,
  title text not null,
  life_task text not null,
  channels text[] not null default '{online}',
  period_start date,
  period_end date,
  scope_note text,
  status text not null default 'draft' check (status in ('draft', 'active', 'paused', 'completed')),
  created_at timestamptz not null default now()
);

-- 2. 주민 접수 원문 (FR-61, INV-6 원문 비공개 보호)
create table if not exists submissions (
  id uuid primary key default gen_random_uuid(),
  mission_id uuid references collection_missions(id) on delete set null,
  unit_id text references units(id) on delete set null,
  raw_text text not null,
  input_type text not null default 'question' check (input_type in ('question', 'experience', 'comparison', 'suggestion')),
  source_type text not null default 'citizen' check (source_type in ('citizen', 'facilitator', 'agency', 'researcher', 'ai', 'report')),
  is_real_experience boolean not null default true,
  consent_scope text not null default 'internal' check (consent_scope in ('internal', 'public_anonymized', 'research_only')),
  contact_email text,
  created_at timestamptz not null default now()
);

-- 3. 맥락 보완 정보 (FR-62)
create table if not exists submission_contexts (
  id uuid primary key default gen_random_uuid(),
  submission_id uuid not null references submissions(id) on delete cascade,
  intended_task text,
  blocked_at text,
  already_checked text,
  resolution_status text not null default 'unresolved' check (resolution_status in ('resolved', 'unresolved', 'partial', 'unknown')),
  followup_questions jsonb not null default '[]'::jsonb,
  confirmed_by_participant boolean not null default false,
  created_at timestamptz not null default now()
);

-- 4. 정제 질문 대장 (FR-63, ADR-0037: public.questions 와 충돌하지 않도록 theme_questions 사용)
create table if not exists theme_questions (
  id uuid primary key default gen_random_uuid(),
  unit_id text references units(id) on delete set null,
  submission_ids uuid[] not null default '{}',
  refined_text text not null,
  life_topic text not null check (life_topic in ('housing', 'care', 'mobility', 'work', 'environment', 'culture', 'civic_admin', 'other')),
  task_stage text not null check (task_stage in ('discovery', 'understanding', 'comparison', 'application', 'use', 'post_confirmation', 'unknown')),
  question_function text check (question_function in ('fact', 'condition', 'reason', 'procedure', 'alternative', 'criteria', 'other')),
  difficulty_candidate text check (difficulty_candidate in ('info_absence', 'contradiction', 'understanding_difficulty', 'access', 'procedure', 'supply', 'unknown')),
  source_type text not null default 'citizen' check (source_type in ('citizen', 'facilitator', 'agency', 'researcher', 'ai', 'report')),
  status text not null default 'draft' check (status in ('draft', 'reviewed', 'approved', 'archived')),
  created_at timestamptz not null default now()
);

-- 5. 질문 묶음 (FR-63, 군집 및 이견 보존)
create table if not exists question_clusters (
  id uuid primary key default gen_random_uuid(),
  unit_id text references units(id) on delete set null,
  title text not null,
  representative_question_id uuid references theme_questions(id) on delete set null,
  question_ids uuid[] not null default '{}',
  common_task text,
  observed_blockage text,
  merge_reason text,
  created_at timestamptz not null default now()
);

-- 6. 정책 테마 브리프 (FR-65)
create table if not exists policy_themes (
  id uuid primary key default gen_random_uuid(),
  unit_id text references units(id) on delete set null,
  theme_code text not null unique,
  title text not null,
  core_question text not null,
  cluster_ids uuid[] not null default '{}',
  target_audience text not null,
  observed_patterns text not null,
  unconfirmed_causes text not null,
  existing_solutions text,
  next_diagnostic_questions jsonb not null default '[]'::jsonb,
  next_citizen_questions jsonb not null default '[]'::jsonb,
  status text not null default 'candidate' check (status in ('candidate', 'context_enriched', 'citizen_confirmed', 'research_ready', 'suspended')),
  created_at timestamptz not null default now()
);

create index if not exists idx_collection_missions_unit_id on collection_missions(unit_id);
create index if not exists idx_submissions_mission_id on submissions(mission_id);
create index if not exists idx_submissions_unit_id on submissions(unit_id);
create index if not exists idx_theme_questions_unit_id on theme_questions(unit_id);
create index if not exists idx_theme_questions_topic_stage on theme_questions(life_topic, task_stage);
create index if not exists idx_policy_themes_unit_id on policy_themes(unit_id);

alter table collection_missions enable row level security;
alter table submissions enable row level security;
alter table submission_contexts enable row level security;
alter table theme_questions enable row level security;
alter table question_clusters enable row level security;
alter table policy_themes enable row level security;

create policy "allow_anon_submit" on submissions
  for insert to anon, authenticated
  with check (true);

create policy "service_role_all_submissions" on submissions
  for all to service_role
  using (true);

create policy "allow_anon_context_submit" on submission_contexts
  for insert to anon, authenticated
  with check (true);

create policy "service_role_all_contexts" on submission_contexts
  for all to service_role
  using (true);

create policy "allow_anon_read_missions" on collection_missions
  for select to anon, authenticated
  using (true);
create policy "service_role_all_missions" on collection_missions
  for all to service_role
  using (true);

create policy "allow_anon_read_theme_questions" on theme_questions
  for select to anon, authenticated
  using (status in ('reviewed', 'approved'));
create policy "service_role_all_theme_questions" on theme_questions
  for all to service_role
  using (true);

create policy "allow_anon_read_clusters" on question_clusters
  for select to anon, authenticated
  using (true);
create policy "service_role_all_clusters" on question_clusters
  for all to service_role
  using (true);

create policy "allow_anon_read_themes" on policy_themes
  for select to anon, authenticated
  using (true);
create policy "service_role_all_themes" on policy_themes
  for all to service_role
  using (true);
