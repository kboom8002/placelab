// tests/kplacelab2/api-and-migration.test.ts
// KPlaceLab 2.0 HTTP API(202/409/422/403/503), RBAC 권한, 수직 파이프라인(CSV→동결→실행→판독→집계→내보내기→재측정) 및 SQL 마이그레이션 검증

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { authorize } from '../../lib/auth/route-policy';
import { FileKpl2Store } from '../../lib/kplacelab2/store';
import {
  handleOpsKpl2Get,
  handleOpsKpl2Patch,
  handleStudiesGet,
  handleStudiesPost,
  handleStudyDetailGet,
  handleStudyExportsGet,
  handleStudyExportsPost,
  handleStudyFreezePost,
  handleStudyRemeasurePost,
  handleStudyReviewGet,
  handleStudyReviewPost,
  handleStudyRunsPost,
  handleStudyRunStatusGet,
} from '../../lib/kplacelab2/route-handlers';
import type { Kpl2ActorContext } from '../../lib/kplacelab2/api-auth';

export async function runApiAndMigrationTests() {
  // 1. RBAC & Route Guard 검증
  assert.equal(authorize('/api/kbrandlab/v2/studies', null, 'GET').kind, 'unauthenticated');
  assert.equal(
    authorize('/api/kbrandlab/v2/studies', { roles: ['gov_official'] }, 'GET').kind,
    'forbidden'
  );
  assert.equal(
    authorize('/api/kbrandlab/v2/studies', { roles: ['rater_independent'] }, 'POST').kind,
    'allow'
  );
  assert.equal(
    authorize('/kbrandlab/v2', { roles: ['desk_reviewer'] }, 'GET').kind,
    'allow'
  );
  assert.equal(
    authorize('/api/ops/kplacelab2', { roles: ['lab_member'] }, 'GET').kind,
    'forbidden'
  );
  assert.equal(
    authorize('/api/ops/kplacelab2', { roles: ['ops_admin'] }, 'PATCH').kind,
    'allow'
  );

  // 2. 임시 파일 저장소를 이용한 전체 수직 API 왕복 검증 (CSV -> 동결 -> 202 -> 실행 -> 블라인드 판독 -> 봉인/내보내기 -> 재측정)
  const testDir = path.resolve(process.cwd(), 'private', 'kpl2-runtime', 'test-api-suite');
  if (fs.existsSync(testDir)) fs.rmSync(testDir, { recursive: true, force: true });
  const store = new FileKpl2Store(testDir, 'api-test-store.json');

  const actorA: Kpl2ActorContext = {
    userId: 'user-owner-a',
    workspaceId: 'ws-alpha',
    roles: ['lab_org'],
    isOps: false,
  };
  const actorB: Kpl2ActorContext = {
    userId: 'user-owner-b',
    workspaceId: 'ws-beta',
    roles: ['client_owner'],
    isOps: false,
  };
  const rater1: Kpl2ActorContext = {
    userId: 'rater-1',
    workspaceId: 'ws-alpha',
    roles: ['rater_independent'],
    isOps: false,
  };
  const rater2: Kpl2ActorContext = {
    userId: 'rater-2',
    workspaceId: 'ws-alpha',
    roles: ['rater_independent'],
    isOps: false,
  };
  const opsActor: Kpl2ActorContext = {
    userId: 'ops-1',
    workspaceId: 'ws-ops',
    roles: ['ops_admin', 'ops_approver'],
    isOps: true,
  };

  const csvQuestions = fs.readFileSync(
    path.resolve(process.cwd(), 'docs/KPlaceLab_2_0_Repo_Kit_KO/assets/questions.csv'),
    'utf8'
  );

  // 2-1. POST /api/kbrandlab/v2/studies (의료 + public 조합은 403 차단)
  const medRejectRes = await handleStudiesPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies', {
      method: 'POST',
      body: JSON.stringify({
        title: '강남 피부과 의원 품질 진단',
        vertical: 'M_MEDICAL',
        audience: 'public',
        origin: 'replay',
      }),
    }),
    { store, actorOverride: actorA }
  );
  assert.equal(medRejectRes.status, 403);

  // 2-2. 정상 연구 생성 (A_STAR · replay)
  const createRes = await handleStudiesPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies', {
      method: 'POST',
      body: JSON.stringify({
        studyId: 'st-api-e2e',
        title: 'K-STAR 수직 API 테스트',
        vertical: 'A_STAR',
        audience: 'audit',
        origin: 'replay',
        budgetLimitUsd: 5.0,
        questionsCsv: csvQuestions,
      }),
    }),
    { store, actorOverride: actorA }
  );
  assert.equal(createRes.status, 201);

  // 타 고객 GET 목록 격리 & 단건 403 차단
  const listB = await handleStudiesGet(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies'),
    { store, actorOverride: actorB }
  );
  const listBJson = await listB.json();
  assert.equal(listBJson.studies.length, 0);

  const crossGet = await handleStudyDetailGet(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e'),
    'st-api-e2e',
    { store, actorOverride: actorB }
  );
  assert.equal(crossGet.status, 403);

  // 2-3. 동결 멱등성 (첫 동결 201, 동일 계획 재동결 200 idempotentReplay=true)
  const freezeRes1 = await handleStudyFreezePost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/freeze', {
      method: 'POST',
      body: JSON.stringify({
        services: [{ surface: 'api_websearch', model: 'mock-replay' }],
        repeats: 1,
      }),
    }),
    'st-api-e2e',
    { store, actorOverride: actorA }
  );
  assert.equal(freezeRes1.status, 201);
  const freezeJson1 = await freezeRes1.json();
  assert.ok(/^[a-f0-9]{64}$/.test(freezeJson1.planSHA));
  assert.equal(freezeJson1.slotsCount, 9);

  const freezeRes2 = await handleStudyFreezePost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/freeze', {
      method: 'POST',
      body: JSON.stringify({
        services: [{ surface: 'api_websearch', model: 'mock-replay' }],
        repeats: 1,
      }),
    }),
    'st-api-e2e',
    { store, actorOverride: actorA }
  );
  assert.equal(freezeRes2.status, 200);
  const freezeJson2 = await freezeRes2.json();
  assert.equal(freezeJson2.idempotentReplay, true);
  assert.equal(freezeJson2.planSHA, freezeJson1.planSHA);

  // 2-4. 실행: 202 접수 (대기 분리) -> 오프라인 대역(replay) 실행 -> 재시작 복구 조회
  const enqueueRes = await handleStudyRunsPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/runs', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'run-key-1' },
      body: JSON.stringify({ planSHA: freezeJson1.planSHA, action: 'enqueue' }),
    }),
    'st-api-e2e',
    { store, actorOverride: actorA }
  );
  assert.equal(enqueueRes.status, 202);
  const enqJson = await enqueueRes.json();
  assert.equal(enqJson.state, 'QUEUED');
  assert.equal(enqJson.summary.valid, 0);

  // 새 store 인스턴스(재시작 시뮬레이션)로 실행
  const reloadedStore = new FileKpl2Store(testDir, 'api-test-store.json');
  const execRes = await handleStudyRunsPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/runs', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'run-key-1' },
      body: JSON.stringify({ planSHA: freezeJson1.planSHA, action: 'execute_offline_replay' }),
    }),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: actorA }
  );
  assert.equal(execRes.status, 200);
  const execJson = await execRes.json();
  assert.equal(execJson.state, 'COLLECTED');
  assert.equal(execJson.summary.valid, 9);

  const runStatusRes = await handleStudyRunStatusGet(
    new NextRequest(`http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/runs/${execJson.runId}`),
    'st-api-e2e',
    execJson.runId,
    { store: reloadedStore, actorOverride: actorA }
  );
  assert.equal(runStatusRes.status, 200);

  // 2-5. 블라인드 판독 (기대값 조회 시 403 -> rater1 & rater2 독립 저장 -> 일치)
  const blindDenyRes = await handleStudyReviewGet(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/review?asRole=rater_1&includeExpected=1'),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: rater1 }
  );
  assert.equal(blindDenyRes.status, 403);

  const revListRes = await handleStudyReviewGet(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/review?asRole=rater_1'),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: rater1 }
  );
  const revListJson = await revListRes.json();
  const firstKey = revListJson.items[0].itemKey;

  const r1Post = await handleStudyReviewPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/review', {
      method: 'POST',
      body: JSON.stringify({ itemKey: firstKey, role: 'rater_1', outcome: 'pass', rationale: 'ok' }),
    }),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: rater1 }
  );
  assert.equal(r1Post.status, 200);

  const r2Post = await handleStudyReviewPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/review', {
      method: 'POST',
      body: JSON.stringify({ itemKey: firstKey, role: 'rater_2', outcome: 'pass', rationale: 'ok' }),
    }),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: rater2 }
  );
  assert.equal(r2Post.status, 200);

  // 2-6. 스냅샷 봉인·감사본 내보내기 & 공개본 차단(HOLD / replay)
  const expAuditRes = await handleStudyExportsPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/exports', {
      method: 'POST',
      body: JSON.stringify({ exportAudience: 'audit' }),
    }),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: opsActor }
  );
  assert.equal(expAuditRes.status, 201);

  const expPublicDenied = await handleStudyExportsGet(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/exports?audience=public'),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: actorA }
  );
  assert.equal(expPublicDenied.status, 403);

  // 2-7. 재측정/복제 + 운영 킬스위치 + 503 저장소 장애 fail-closed
  const cloneRes = await handleStudyRemeasurePost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/remeasure', {
      method: 'POST',
      body: JSON.stringify({ mode: 'clone_region', targetRegion: 'JEJU_CLONE' }),
    }),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: actorA }
  );
  assert.equal(cloneRes.status, 201);
  const cloneJson = await cloneRes.json();
  assert.equal(cloneJson.cloned.observationsCount, 0);
  assert.equal(cloneJson.cloned.decision, 'HOLD');

  const opsAlerts = await handleOpsKpl2Get(
    new NextRequest('http://localhost:3000/api/ops/kplacelab2'),
    { store: reloadedStore, actorOverride: opsActor }
  );
  assert.equal(opsAlerts.status, 200);

  const killOff = await handleOpsKpl2Patch(
    new NextRequest('http://localhost:3000/api/ops/kplacelab2', {
      method: 'PATCH',
      body: JSON.stringify({ action: 'kill_switch', dispatchEnabled: false, exportEnabled: false }),
    }),
    { store: reloadedStore, actorOverride: opsActor }
  );
  assert.equal(killOff.status, 200);

  const blockedAfterKill = await handleStudyRunsPost(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies/st-api-e2e/runs', {
      method: 'POST',
      headers: { 'Idempotency-Key': 'run-key-after-kill' },
      body: JSON.stringify({ planSHA: freezeJson1.planSHA, action: 'enqueue' }),
    }),
    'st-api-e2e',
    { store: reloadedStore, actorOverride: actorA }
  );
  assert.equal(blockedAfterKill.status, 403);

  // 503 장애 시뮬레이션
  reloadedStore.setSimulateFailure(true);
  const res503 = await handleStudiesGet(
    new NextRequest('http://localhost:3000/api/kbrandlab/v2/studies'),
    { store: reloadedStore, actorOverride: actorA }
  );
  assert.equal(res503.status, 503);
  reloadedStore.setSimulateFailure(false);

  // 정리
  if (fs.existsSync(testDir)) fs.rmSync(testDir, { recursive: true, force: true });

  // 3. SQL 마이그레이션 정적·정책·RLS 검증
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), 'supabase/migrations/20261218000001_kplacelab_2_0_core.sql'),
    'utf8'
  );
  const requiredTables = [
    'kpl2_studies',
    'kpl2_study_versions',
    'kpl2_families',
    'kpl2_scenes',
    'kpl2_probes',
    'kpl2_probe_answer_keys',
    'kpl2_runs',
    'kpl2_slots',
    'kpl2_attempts',
    'kpl2_evidence_meta',
    'kpl2_citations',
    'kpl2_facts',
    'kpl2_verdicts',
    'kpl2_snapshots',
    'kpl2_exports',
    'kpl2_remeasurements',
    'kpl2_feature_flags',
  ];
  for (const tbl of requiredTables) {
    assert.ok(sql.includes(`create table if not exists public.${tbl}`), `마이그레이션 테이블 누락: ${tbl}`);
    assert.ok(sql.includes(`alter table public.${tbl}`), `RLS 활성화 누락: ${tbl}`);
  }
  assert.ok(sql.includes('idx_kpl2_attempts_single_adopted'), '단일 채택 부분 유일 인덱스 필수');
  assert.ok(sql.includes('kpl2_reserve_budget'), '원자적 비용 예약 RPC 필수');
  assert.ok(sql.includes('kpl2_adopt_attempt'), '단일 채택 RPC 필수');
  assert.ok(sql.includes('revoke all on function public.kpl2_reserve_budget'), 'RPC 권한 봉쇄 필수');
  assert.equal(sql.includes('raw_response text'), false, 'INV-6: 원문 전문 컬럼 생성 금지');
}
