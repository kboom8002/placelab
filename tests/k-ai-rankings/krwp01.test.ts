// tests/k-ai-rankings/krwp01.test.ts
// KRWP01 시험 스위트: KR-T01, KR-T02, KR-T04 (F01~F05), KR-T08 (F09, F15, F36), P08 잠금 회귀, API 계약
// 실행: pnpm run test:k-ai-rankings
// 공동 계약 1.1 정본 픽스처는 읽기 전용으로 로드한다.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { applyDualSignOff, buildServerAllowlistedExport, ExportPolicyError, type SealedSnapshotRecord } from '../../lib/kplacelab2/exports';
import { FileKpl2Store } from '../../lib/kplacelab2/store';
import { handleOpsKpl2Patch } from '../../lib/kplacelab2/route-handlers';
import type { Kpl2ActorContext } from '../../lib/kplacelab2/api-auth';
import {
  assertRankingOutputUnlocked,
  assertRankingScopeBoundary,
  assertSingleParcelSetRevision,
  buildPublicInputsManifest,
  ConsumerNotAllowedError,
  createInMemoryRankingStore,
  FreezeConflictError,
  guardPublicRankingFileGeneration,
  handleOpsRankingsInputsManifestPost,
  handleV1RankingsIngestPost,
  isKaiRankingOutputUnlocked,
  ParcelSetSchemaError,
  planSlotsForParcelSet,
  PublicInputContaminationError,
  PublicScopeLeakError,
  RankingPolicyLockedError,
  receiveSharedContractV11Record,
  RevisionMismatchError,
  type RankingParcelSetRecord,
} from '../../lib/kplacelab2/rankings';

const ROOT = process.cwd();
const V11_FIXTURES_PATH = 'C:/Users/User/bsw/docs/aeo-sdd/atlas-studio-shared-v1.1/shared/fixtures/v1_1_examples.json';

interface V11FixtureEntry {
  id: string;
  case: string;
  kind: string;
  record?: string;
  producer?: string;
  consumer?: string;
  expect?: string;
  data?: unknown;
  records?: unknown[];
}

function loadV11Fixtures(): Map<string, V11FixtureEntry> {
  const raw = JSON.parse(fs.readFileSync(V11_FIXTURES_PATH, 'utf8')) as { fixtures: V11FixtureEntry[] };
  return new Map(raw.fixtures.map((f) => [f.id, f]));
}

function makeDummySnapshot(overrides?: Partial<SealedSnapshotRecord>): SealedSnapshotRecord {
  const hash = 'a'.repeat(64);
  return {
    snapshotId: 'snap-krwp01-test',
    workspaceId: 'ws-demo',
    studyId: 'study-kpop-demo',
    revision: 1,
    vertical: 'A_STAR',
    origin: 'live',
    inputHash: hash,
    codeVersion: 'kplacelab-2.0',
    estimator: 'KPL2-STATS-1.0',
    packets: [
      {
        version: 'KPL2-1',
        study: 'study-kpop-demo',
        planSHA: hash,
        revision: '1',
        origin: 'live',
        audience: 'public',
        metric: 'A02',
        cell: 'en/US',
        planned: 6,
        valid: 6,
        unknown: 0,
        ineligible: 0,
        success: 2,
        failed: 4,
        estimate: 0.3333,
        unit: 'fraction',
        interval: [0.1, 0.7],
        evidence: ['ev-demo-1'],
        decision: 'DESCRIPTIVE',
        reasons: [],
      },
    ],
    decision: 'HOLD',
    holdReasons: ['AWAITING_HUMAN_REVIEW'],
    dmnReviewer: 'ops-lead-1',
    deskReviewer: null,
    rankingUnlockedByPolicy: false,
    publicEvidenceRefs: ['ev-demo-1'],
    internalAuditRefs: ['deliv-1'],
    retractedAt: null,
    retractionReason: null,
    supersededBySnapshotId: null,
    sealedAt: '2027-01-06T00:00:00Z',
    ...overrides,
  };
}

async function testKrT01RankingOutputLockedBeforeAdr0046() {
  // 1) 서버 측 기본 정책 플래그는 반드시 false
  assert.equal(isKaiRankingOutputUnlocked(), false, 'ADR-0046 미채택 시 기본 잠금(false)이어야 합니다');
  assert.throws(() => assertRankingOutputUnlocked(), RankingPolicyLockedError);

  const manifest = buildPublicInputsManifest({
    cycleId: '2027-01-test',
    parcelSetId: 'RPS-KPOP-2027-01',
    revision: 1,
    freezeSha256: 'acdb73ea65e9718e351442a9e26a1150d639c3761554232fd1efcf3f7e14b90f',
    entries: [
      { recordKind: 'observation_ledger_row', recordId: 'obs-1', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
    ],
  });

  // 2) 공개 파일 생성 차단
  assert.throws(() => guardPublicRankingFileGeneration({ manifest }), RankingPolicyLockedError);

  // 3) P08 허점 차단: rankingPolicyApproved=true 로 요청해도 서버 플래그 OFF 면 RANK_ELIGIBLE 전환 거부
  const snap = makeDummySnapshot();
  assert.throws(
    () =>
      applyDualSignOff({
        snapshot: snap,
        actorId: 'desk-1',
        actorRoles: ['desk_reviewer'],
        signOffAs: 'desk',
        targetDecision: 'RANK_ELIGIBLE',
        rankingPolicyApproved: true,
      }),
    (err: unknown) => err instanceof ExportPolicyError && err.code === 'RANKING_LOCKED_WITHOUT_POLICY'
  );

  // 4) 이미 RANK_ELIGIBLE 로 표시된 스냅샷이라도 서버 플래그 OFF 면 public export 차단
  const unlockedSnap = makeDummySnapshot({
    decision: 'RANK_ELIGIBLE',
    deskReviewer: 'desk-1',
    rankingUnlockedByPolicy: true,
  });
  assert.throws(
    () =>
      buildServerAllowlistedExport({
        snapshot: unlockedSnap,
        audience: 'public',
        actorWorkspaceId: 'ws-demo',
        actorRoles: ['ops_admin'],
      }),
    (err: unknown) => err instanceof ExportPolicyError && err.code === 'RANKING_LOCKED_WITHOUT_POLICY'
  );

  // 5) PATCH /api/ops/kplacelab2 에서도 바디 rankingPolicyApproved=true 만으로 잠금 해제 불가
  const tmpDir = path.resolve(ROOT, 'private', 'kpl2-runtime', 'test-krwp01-lock');
  if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  try {
    const kpl2Store = new FileKpl2Store(tmpDir, 'lock-test.json');
    const now = '2027-01-06T00:00:00Z';
    kpl2Store.saveStudy({
      workspaceId: 'ws-demo',
      studyId: 'study-kpop-demo',
      title: 'Virtual Group A Study',
      vertical: 'A_STAR',
      audience: 'public',
      origin: 'live',
      region: 'US',
      ownerId: 'owner-1',
      budgetLimitUsd: 10,
      currency: 'USD',
      pricingVersion: 'KPL2-PRICE-2026-12',
      preregHash: 'b'.repeat(64),
      policyHash: 'c'.repeat(64),
      targetDifferencePp: null,
      questions: [],
      identities: [],
      skus: [],
      fieldFacts: [],
      medicalApproval: null,
      versions: [],
      runs: [],
      facts: [],
      reviewItems: [],
      snapshots: [snap],
      createdAt: now,
      updatedAt: now,
    });
    const deskActor: Kpl2ActorContext = {
      userId: 'desk-1',
      workspaceId: 'ws-demo',
      roles: ['desk_reviewer'],
      isOps: false,
    };
    const req = new NextRequest('http://localhost/api/ops/kplacelab2', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'sign_off',
        studyId: 'study-kpop-demo',
        snapshotId: 'snap-krwp01-test',
        signOffAs: 'desk',
        targetDecision: 'RANK_ELIGIBLE',
        rankingPolicyApproved: true,
      }),
    });
    const res = await handleOpsKpl2Patch(req, { store: kpl2Store, actorOverride: deskActor });
    assert.equal(res.status, 403);
    const json = (await res.json()) as { code?: string };
    assert.equal(json.code, 'RANKING_LOCKED_WITHOUT_POLICY');
  } finally {
    if (fs.existsSync(tmpDir)) fs.rmSync(tmpDir, { recursive: true, force: true });
  }

  // 6) POST /api/ops/rankings/inputs-manifest 에서 requestPublicFile=true 시 403 잠금
  const krStore = createInMemoryRankingStore();
  const reqManifest = new NextRequest('http://localhost/api/ops/rankings/inputs-manifest', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      cycleId: '2027-01-test',
      parcelSetId: 'RPS-KPOP-2027-01',
      revision: 1,
      freezeSha256: 'acdb73ea65e9718e351442a9e26a1150d639c3761554232fd1efcf3f7e14b90f',
      entries: [
        { recordKind: 'observation_ledger_row', recordId: 'obs-1', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
      ],
      requestPublicFile: true,
    }),
  });
  const resManifest = await handleOpsRankingsInputsManifestPost(reqManifest, {
    rolesOverride: ['ops_measure'],
    store: krStore,
  });
  assert.equal(resManifest.status, 403);
  const manifestErr = (await resManifest.json()) as { code?: string };
  assert.equal(manifestErr.code, 'RANKING_OUTPUT_LOCKED_ADR0046');
}

async function testKrT02ScopeSeparationStaticAndRuntime() {
  // 1) 허용 범위(kpop, kbeauty, kpoi) 정상 통과
  for (const kind of ['kpop', 'kbeauty', 'kpoi'] as const) {
    assert.doesNotThrow(() => assertRankingScopeBoundary({ rankingKind: kind, entityRef: 'ent:virtual-group-a' }));
  }

  // 2) 공공 단위 및 미허용 범위 즉시 거부
  for (const badRef of ['lg-41110', 'sz-01', 'nat-kr', 'AG-0076', 'public_unit']) {
    assert.throws(() => assertRankingScopeBoundary({ rankingKind: 'kpop', entityRef: badRef }), PublicScopeLeakError);
  }
  assert.throws(() => assertRankingScopeBoundary({ rankingKind: 'local_gov' }), PublicScopeLeakError);

  const collectFiles = (target: string): string[] => {
    if (!fs.existsSync(target)) return [];
    const stat = fs.statSync(target);
    if (stat.isFile()) return [target];
    const out: string[] = [];
    for (const entry of fs.readdirSync(target, { withFileTypes: true })) {
      const full = path.join(target, entry.name);
      if (entry.isDirectory()) out.push(...collectFiles(full));
      else if (/\.(ts|tsx|sql)$/.test(entry.name)) out.push(full);
    }
    return out;
  };

  // 3) 공공 측정 화면·라이브러리에 K-AI 순위 참조 0건
  const publicTargets = [
    'app/(public)/measure',
    'app/(public)/report',
    'app/(public)/method',
    'app/(public)/cite',
    'app/(public)/selfcheck',
    'app/(public)/regions',
    'app/(public)/maps',
    'app/(public)/reports',
    'lib/jeongdap',
    'lib/reports',
  ].map((p) => path.resolve(ROOT, p));

  for (const file of publicTargets.flatMap(collectFiles)) {
    const rel = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(
      !/kplacelab2\/rankings|kr_parcel_sets|kr_planned_slots|kr_public_input_manifests/.test(content),
      `${rel}: 공공 측정 경로에 K-AI 순위 참조가 섞였습니다`
    );
  }

  // 4) K-AI 순위 모듈·API·마이그레이션에 공공 측정 테이블/모듈 참조 0건
  const publicTables = [
    'units',
    'facts',
    'probe_sets',
    'probe_instances',
    'probe_runs',
    'probe_answers',
    'probe_judgments',
    'observations',
    'item_results',
    'verdicts',
    'publications',
    'corrections',
    'citizen_reports',
    'spec_observations',
    'spec_verdicts',
    'spec_response_records',
  ];

  const rankingTargets = [
    'lib/kplacelab2/rankings',
    'app/api/v1/rankings',
    'app/api/ops/rankings',
    'supabase/migrations/20261222000002_k_ai_rankings_core.sql',
  ].map((p) => path.resolve(ROOT, p));

  const rankingFiles = rankingTargets.flatMap(collectFiles);
  assert.ok(rankingFiles.length >= 8, '검사 대상 K-AI 순위 파일이 있어야 합니다');

  for (const file of rankingFiles) {
    const rel = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!/lib\/jeongdap|@\/lib\/jeongdap|\.\.\/jeongdap/.test(content), `${rel}: 공공 측정 모듈 import 금지`);
    for (const tbl of publicTables) {
      const fromRe = new RegExp(`\\.from\\(\\s*['"]${tbl}['"]\\s*\\)`, 'i');
      assert.ok(!fromRe.test(content), `${rel}: 공공 테이블 .from('${tbl}') 참조 금지`);
      if (file.endsWith('.sql')) {
        const nonCommentSql = content
          .split('\n')
          .filter((l) => !l.trim().startsWith('--'))
          .join('\n');
        const sqlRefRe = new RegExp(`\\b(references|from|join|into)\\s+(public\\.)?${tbl}\\b`, 'i');
        assert.ok(!sqlRefRe.test(nonCommentSql), `${rel}: SQL 공공 테이블 ${tbl} 참조 금지`);
      }
    }
  }
}

async function testKrT04ParcelSetFixturesF01ToF05() {
  const fx = loadV11Fixtures();
  const f01 = fx.get('F01')!.data as RankingParcelSetRecord;
  const f02 = fx.get('F02')!.data as RankingParcelSetRecord;
  const f03Records = fx.get('F03')!.records as RankingParcelSetRecord[];
  const f04Records = fx.get('F04')!.records as RankingParcelSetRecord[];
  const f05 = fx.get('F05')!.data;

  const store = createInMemoryRankingStore();

  // F01 (rev 1) 수신 -> created
  const r1 = await receiveSharedContractV11Record({
    recordKind: 'ranking_parcel_set',
    record: f01,
    requestId: 'req-f01-1',
    store,
  });
  assert.equal(r1.outcome, 'created');
  assert.equal(r1.record?.payload.revision, 1);

  // 동일 F01 재수신 -> idempotent replay
  const r1Replay = await receiveSharedContractV11Record({
    recordKind: 'ranking_parcel_set',
    record: f01,
    requestId: 'req-f01-2',
    store,
  });
  assert.equal(r1Replay.outcome, 'replayed');

  // 판본 1 계획 슬롯 생성 (6 parcels * 2 engines * 3 repeats = 36, 모두 unattempted)
  const slotsRev1 = planSlotsForParcelSet({
    parcelSet: r1.record!,
    engines: [
      { engine: 'engine-x', modelVersion: 'x-2026-12' },
      { engine: 'engine-y', modelVersion: 'y-2026-12' },
    ],
    repeats: 3,
  });
  assert.equal(slotsRev1.length, 36);
  assert.ok(slotsRev1.every((s) => s.status === 'unattempted' && s.revision === 1));
  await store.savePlannedSlots(slotsRev1);

  // F03: 동일 (parcel_set_id, revision=1) + 다른 freeze_sha256 -> 충돌 격리 (두 지문 기록)
  await assert.rejects(
    () =>
      receiveSharedContractV11Record({
        recordKind: 'ranking_parcel_set',
        record: f03Records[1],
        requestId: 'req-f03-conflict',
        store,
      }),
    FreezeConflictError
  );
  const conflicts = await store.listFreezeConflicts();
  assert.equal(conflicts.length, 1);
  assert.equal(conflicts[0].existingFreezeSha256, f03Records[0].payload.freeze_sha256);
  assert.equal(conflicts[0].incomingFreezeSha256, f03Records[1].payload.freeze_sha256);

  // F02 / F04: revision=2 는 충돌 없이 별도 판본으로 수용
  const r2 = await receiveSharedContractV11Record({
    recordKind: 'ranking_parcel_set',
    record: f02,
    requestId: 'req-f02-rev2',
    store,
  });
  assert.equal(r2.outcome, 'created');
  assert.equal(r2.record?.payload.revision, f04Records[1].payload.revision);

  const slotsRev2 = planSlotsForParcelSet({
    parcelSet: r2.record!,
    engines: [{ engine: 'engine-x', modelVersion: 'x-2026-12' }],
    repeats: 3,
  });
  assert.equal(slotsRev2.length, 18);
  assert.ok(slotsRev2.every((s) => s.revision === 2 && s.status === 'unattempted'));
  await store.savePlannedSlots(slotsRev2);

  // 판본 1 + 판본 2 관측 합산 금지
  assert.throws(
    () =>
      assertSingleParcelSetRevision([
        { parcelSetId: 'RPS-KPOP-2027-01', revision: 1, freezeSha256: f01.payload.freeze_sha256 },
        { parcelSetId: 'RPS-KPOP-2027-01', revision: 2, freezeSha256: f02.payload.freeze_sha256 },
      ]),
    RevisionMismatchError
  );

  // F05: 고객 필드(customer_id) 포함 시 스키마 거부
  await assert.rejects(
    () =>
      receiveSharedContractV11Record({
        recordKind: 'ranking_parcel_set',
        record: f05,
        requestId: 'req-f05-customer',
        store,
      }),
    ParcelSetSchemaError
  );
}

async function testKrT08ConsumerAllowlistAndInputsManifest() {
  const fx = loadV11Fixtures();
  const store = createInMemoryRankingStore();

  // F09 (fan_question_demand), F15 (fan_aggregate), F36 (order_experiment) -> consumer_not_allowed
  for (const id of ['F09', 'F15', 'F36'] as const) {
    const entry = fx.get(id)!;
    assert.equal(entry.consumer, 'kplacelab');
    assert.equal(entry.expect, 'reject');

    await assert.rejects(
      () =>
        receiveSharedContractV11Record({
          recordKind: entry.record!,
          record: { secret_fan_payload_should_not_store: true },
          requestId: `req-${id}`,
          producer: entry.producer,
          store,
        }),
      (err: unknown) => err instanceof ConsumerNotAllowedError && err.code === 'consumer_not_allowed'
    );
  }

  const rejections = await store.listRejections();
  assert.equal(rejections.length, 3);
  for (const rej of rejections) {
    assert.equal(rej.rejectionCode, 'consumer_not_allowed');
    // payload 컬럼 자체가 없어야 함
    assert.equal('payload' in rej, false);
    assert.equal('record' in rej, false);
  }

  // HTTP API 엔드포인트 검증 (F15 거부 403, F01 201, F03 409, F05 422)
  const f01 = fx.get('F01')!.data as RankingParcelSetRecord;
  const f03Second = (fx.get('F03')!.records as RankingParcelSetRecord[])[1];
  const f05 = fx.get('F05')!.data;
  const apiStore = createInMemoryRankingStore();

  const resFan = await handleV1RankingsIngestPost(
    new NextRequest('http://localhost/api/v1/rankings/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-atlas-record-kind': 'fan_aggregate' },
      body: JSON.stringify({ record_kind: 'fan_aggregate', producer: 'd-moment' }),
    }),
    { store: apiStore, skipAuthForTest: true, skipRateLimitForTest: true }
  );
  assert.equal(resFan.status, 403);
  assert.equal(((await resFan.json()) as { code?: string }).code, 'consumer_not_allowed');

  const resF01 = await handleV1RankingsIngestPost(
    new NextRequest('http://localhost/api/v1/rankings/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-atlas-record-kind': 'ranking_parcel_set' },
      body: JSON.stringify(f01),
    }),
    { store: apiStore, skipAuthForTest: true, skipRateLimitForTest: true }
  );
  assert.equal(resF01.status, 201);

  const resF01Replay = await handleV1RankingsIngestPost(
    new NextRequest('http://localhost/api/v1/rankings/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-atlas-record-kind': 'ranking_parcel_set' },
      body: JSON.stringify(f01),
    }),
    { store: apiStore, skipAuthForTest: true, skipRateLimitForTest: true }
  );
  assert.equal(resF01Replay.status, 200);

  const resF03 = await handleV1RankingsIngestPost(
    new NextRequest('http://localhost/api/v1/rankings/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-atlas-record-kind': 'ranking_parcel_set' },
      body: JSON.stringify(f03Second),
    }),
    { store: apiStore, skipAuthForTest: true, skipRateLimitForTest: true }
  );
  assert.equal(resF03.status, 409);

  const resF05 = await handleV1RankingsIngestPost(
    new NextRequest('http://localhost/api/v1/rankings/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-atlas-record-kind': 'ranking_parcel_set' },
      body: JSON.stringify(f05),
    }),
    { store: apiStore, skipAuthForTest: true, skipRateLimitForTest: true }
  );
  assert.equal(resF05.status, 422);

  // inputs.json 정상 생성 (observation_ledger_row + judgment_record 만 허용)
  const manifest = buildPublicInputsManifest({
    cycleId: '2027-01-test',
    parcelSetId: 'RPS-KPOP-2027-01',
    revision: 1,
    freezeSha256: f01.payload.freeze_sha256,
    entries: [
      { recordKind: 'observation_ledger_row', recordId: 'obs-001', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
      { recordKind: 'judgment_record', recordId: 'jdg-001', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
    ],
  });
  assert.equal(manifest.entries.length, 2);
  assert.match(manifest.manifestSha256, /^[a-f0-9]{64}$/);

  // inputs.json 오염 차단
  for (const badKind of ['fan_aggregate', 'order_experiment', 'fan_question_demand', 'ai_entity_persona', 'customer_record']) {
    assert.throws(
      () =>
        buildPublicInputsManifest({
          cycleId: '2027-01-test',
          parcelSetId: 'RPS-KPOP-2027-01',
          revision: 1,
          freezeSha256: f01.payload.freeze_sha256,
          entries: [
            { recordKind: 'observation_ledger_row', recordId: 'obs-001', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
            { recordKind: badKind, recordId: 'bad-001', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
          ],
        }),
      PublicInputContaminationError
    );
  }

  // inputs.json 타 판본 혼입 차단
  assert.throws(
    () =>
      buildPublicInputsManifest({
        cycleId: '2027-01-test',
        parcelSetId: 'RPS-KPOP-2027-01',
        revision: 1,
        freezeSha256: f01.payload.freeze_sha256,
        entries: [
          { recordKind: 'observation_ledger_row', recordId: 'obs-rev2', parcelSetId: 'RPS-KPOP-2027-01', revision: 2 },
        ],
      }),
    RevisionMismatchError
  );

  // Ops inputs-manifest API 정상(공개 파일 요청 없음) -> 201
  const resManifestOk = await handleOpsRankingsInputsManifestPost(
    new NextRequest('http://localhost/api/ops/rankings/inputs-manifest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        cycleId: '2027-01-test',
        parcelSetId: 'RPS-KPOP-2027-01',
        revision: 1,
        freezeSha256: f01.payload.freeze_sha256,
        entries: [
          { recordKind: 'observation_ledger_row', recordId: 'obs-001', parcelSetId: 'RPS-KPOP-2027-01', revision: 1 },
        ],
        requestPublicFile: false,
      }),
    }),
    { rolesOverride: ['ops_measure'], store: apiStore }
  );
  assert.equal(resManifestOk.status, 201);
}

async function main() {
  console.log('====================================================');
  console.log('  KRWP01 K-AI 순위 범위 분리 · 1.1 수신 시험 실행');
  console.log('====================================================');

  const tests = [
    { name: 'KR-T01: ADR-0046 미채택 시 순위 출력·P08 잠금 해제·공개 파일 차단', fn: testKrT01RankingOutputLockedBeforeAdr0046 },
    { name: 'KR-T02: 공공 측정과 K-AI 순위 코드·표·단위 완전 분리', fn: testKrT02ScopeSeparationStaticAndRuntime },
    { name: 'KR-T04: F01~F05 동결 세트 수신 · 충돌 격리 · 판본별 슬롯 분리', fn: testKrT04ParcelSetFixturesF01ToF05 },
    { name: 'KR-T08: F09/F15/F36 수신 거부 · 공개 입력 목록(inputs.json) 검증 · API 계약', fn: testKrT08ConsumerAllowlistAndInputsManifest },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (공동 계약 1.1 F01~F05, F09, F15, F36 사용)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] KRWP01 시험 실패:', err);
  process.exit(1);
});
