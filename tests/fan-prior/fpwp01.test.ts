// tests/fan-prior/fpwp01.test.ts
// FPWP01 계약·방화벽 시험 스위트 (TC-FP-01~05, TC-FP-13, TC-FP-14, API 기능 플래그)
// 실행: pnpm run test:fan-prior

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { OriginIsolationError } from '../../lib/kplacelab2/origin-guard';
import {
  addKPlaceLabFrozenQuestions,
  assertNoForbiddenOutputKeys,
  assertNotPublicUnitRef,
  buildPerceptionProfilesFromKStar,
  buildQuestionAiPerceptionBundle,
  createInMemoryQuestionBankStore,
  exportQuestionBankForBundle,
  FanPriorFeatureDisabledError,
  FanPriorFirewallError,
  FanPriorValidationError,
  validateAndIngestDmomentQuestions,
  writeBundleToExchangeDir,
} from '../../lib/fan-prior';
import {
  handleFanPriorBundlePost,
  handleFanPriorQuestionsIngestPost,
} from '../../lib/fan-prior/route-handlers';
import {
  FIXTURE_ENTITY_GOVERNANCE,
  FIXTURE_FORBIDDEN_OUTPUT_KEYS,
  FIXTURE_FROZEN_QUESTIONS,
  FIXTURE_PUBLIC_UNIT_REFS,
  fixturePayloadHash,
  makeBundleWithPiiKeys,
  makeBundleWithPseudonymKey,
  makeMissingConditionObservation,
  makeNonLiveMixedObservations,
  makeSingleAndDuplicateRepObservations,
  makeValidDmomentIngestBundle,
  makeValidLiveObservations,
} from './fixtures/fpwp01-fixtures';

const ROOT = process.cwd();
const VALIDATOR_PY = path.resolve(ROOT, 'docs/fan-prior/reference/contracts/validate_bundles.py');

async function testTcFp01PseudonymAndPiiRejected() {
  const store = createInMemoryQuestionBankStore();

  await assert.rejects(
    () =>
      validateAndIngestDmomentQuestions(makeBundleWithPseudonymKey(), store, {
        featureEnabled: true,
      }),
    (err: unknown) => err instanceof FanPriorFirewallError
  );

  await assert.rejects(
    () =>
      validateAndIngestDmomentQuestions(makeBundleWithPiiKeys(), store, {
        featureEnabled: true,
      }),
    (err: unknown) => err instanceof FanPriorFirewallError
  );

  // 공공 단위 참조(lg-*, sz-*, nat-*, AG-*) 차단
  for (const ref of FIXTURE_PUBLIC_UNIT_REFS) {
    assert.throws(() => assertNotPublicUnitRef(ref), FanPriorFirewallError);
  }
}

async function testTcFp02QuestionMergeAndRumorIsolation() {
  const store = createInMemoryQuestionBankStore();

  const frozenAdded = await addKPlaceLabFrozenQuestions(FIXTURE_FROZEN_QUESTIONS, store);
  assert.equal(frozenAdded.inserted, 1);

  const ingest = await validateAndIngestDmomentQuestions(makeValidDmomentIngestBundle(), store, {
    featureEnabled: true,
  });
  assert.equal(ingest.mergedCount, 1); // dm-q-001 + dm-q-002 병합
  assert.equal(ingest.acceptedCount, 6);

  const rows = await store.listAll();
  const merged = rows.find((r) => r.canonicalText === 'What is the official debut year of Lumiel?');
  assert.ok(merged, '대표 문장이 원문 그대로 보존되어야 합니다');
  assert.equal(merged.frequency, 19); // 12 + 7
  assert.ok(merged.aliases.includes('  what is the official debut year of lumiel  '));

  const frozenOnly = rows.find((r) => r.questionId === 'kpl-fp-001');
  assert.ok(frozenOnly);
  assert.equal(frozenOnly.frequency, null);

  const rumorRow = rows.find((r) => r.kind === 'rumor');
  assert.ok(rumorRow);
  assert.equal(rumorRow.excludedFromElicitationAndPublic, true);

  // 동일 bundle_id 재전송 멱등성 (빈도 이중 합산 금지)
  const replay = await validateAndIngestDmomentQuestions(makeValidDmomentIngestBundle(), store, {
    featureEnabled: true,
  });
  assert.equal(replay.idempotentReplay, true);
  const rowsAfterReplay = await store.listAll();
  const mergedAfter = rowsAfterReplay.find((r) => r.canonicalText === 'What is the official debut year of Lumiel?');
  assert.equal(mergedAfter?.frequency, 19);
}

async function testTcFp03OriginIsolationGuard() {
  for (const badOrigin of ['synthetic', 'replay'] as const) {
    assert.throws(
      () =>
        buildPerceptionProfilesFromKStar(
          makeNonLiveMixedObservations(badOrigin),
          FIXTURE_ENTITY_GOVERNANCE
        ),
      OriginIsolationError
    );
  }

  assert.throws(
    () =>
      buildPerceptionProfilesFromKStar(
        makeMissingConditionObservation(),
        FIXTURE_ENTITY_GOVERNANCE
      ),
    FanPriorValidationError
  );
}

async function testTcFp04StabilityGateAndNoSingleShot() {
  const res = buildPerceptionProfilesFromKStar(
    makeSingleAndDuplicateRepObservations(),
    FIXTURE_ENTITY_GOVERNANCE
  );
  assert.equal(res.profiles.length, 0);
  assert.ok(res.excluded.some((e) => e.reason === 'single_or_insufficient_reps'));

  const liveRes = buildPerceptionProfilesFromKStar(
    makeValidLiveObservations(),
    FIXTURE_ENTITY_GOVERNANCE
  );
  const lumiel = liveRes.profiles.find((p) => p.entity_id === 'ent-lumiel' && p.lang === 'ja');
  const solaris = liveRes.profiles.find((p) => p.entity_id === 'ent-solaris' && p.lang === 'en');
  assert.ok(lumiel);
  assert.equal(lumiel.stability, 'stable');
  assert.equal(lumiel.n_responses, 4);
  assert.equal(lumiel.verdict6?.correct, 3);
  assert.equal(lumiel.verdict6?.honest_unknown, 1);

  assert.ok(solaris);
  assert.equal(solaris.stability, 'unstable');
  assert.equal(solaris.n_responses, 4);
}

async function testTcFp05BundleNoRankShareRawAndPythonValidator() {
  for (const bad of FIXTURE_FORBIDDEN_OUTPUT_KEYS) {
    assert.throws(() => assertNoForbiddenOutputKeys(bad), FanPriorFirewallError);
  }

  const store = createInMemoryQuestionBankStore();
  await addKPlaceLabFrozenQuestions(FIXTURE_FROZEN_QUESTIONS, store);
  await validateAndIngestDmomentQuestions(makeValidDmomentIngestBundle(), store, {
    featureEnabled: true,
  });
  const bankRows = await store.listAll();
  const questions = exportQuestionBankForBundle(bankRows);
  const { profiles } = buildPerceptionProfilesFromKStar(
    makeValidLiveObservations(),
    FIXTURE_ENTITY_GOVERNANCE
  );

  const bundle = buildQuestionAiPerceptionBundle({
    bundleId: 'b-fpwp01-20261222-0001',
    projectId: 'dmoment-persona-loop',
    objectVersion: 1,
    occurredFrom: '2026-12-15T00:00:00+09:00',
    occurredTo: '2026-12-21T23:59:59+09:00',
    availableAt: '2026-12-22T09:00:00+09:00',
    measurementCondition: {
      model: 'mock-model-alpha',
      model_family: 'family-alpha',
      language: 'ja',
      prompt_version: 'fp-q-0.1',
      search_enabled: true,
      observed_at: '2026-12-21T10:00:00+09:00',
    },
    questions,
    perceptionProfiles: profiles,
    featureEnabled: true,
  });

  assert.deepEqual(bundle.payload.ai_fan_prior, []);
  assert.equal(bundle.header.payload_sha256, fixturePayloadHash(bundle.payload));
  assertNoForbiddenOutputKeys(bundle.payload);

  // 임시 폴더에 견본 묶음 출력 후 정본 Python 검증기로 검증
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kpl-fpwp01-'));
  try {
    const written = writeBundleToExchangeDir(bundle, tmpDir);
    assert.ok(fs.existsSync(written.bundlePath));
    assert.ok(fs.existsSync(written.shaPath));
    const stdout = execFileSync('python', ['-X', 'utf8', VALIDATOR_PY, written.bundlePath], {
      encoding: 'utf8',
    });
    assert.match(stdout, /^OK\s+/m, `validate_bundles.py 통과 실패:\n${stdout}`);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function testTcFp13StaticPublicLayerFirewall() {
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

  const scanTargets = [
    path.resolve(ROOT, 'lib/fan-prior'),
    path.resolve(ROOT, 'app/api/ops/fan-prior'),
    path.resolve(ROOT, 'supabase/migrations/20261222000001_fan_prior_core.sql'),
  ];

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

  const files = scanTargets.flatMap(collectFiles);
  assert.ok(files.length >= 6, '검사 대상 fan-prior 파일이 있어야 합니다');

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');

    // 1) lib/jeongdap import 금지
    assert.ok(!/lib\/jeongdap|@\/lib\/jeongdap|\.\.\/jeongdap/.test(content), `${rel}: lib/jeongdap 참조 금지`);

    // 2) 공공 테이블 .from(...) / SQL references 금지
    for (const tbl of publicTables) {
      const fromRe = new RegExp(`\\.from\\(\\s*['"]${tbl}['"]\\s*\\)`, 'i');
      const sqlRefRe = new RegExp(`\\b(references|from|join|into)\\s+(public\\.)?${tbl}\\b`, 'i');
      assert.ok(!fromRe.test(content), `${rel}: 공공 테이블 .from('${tbl}') 참조 금지`);
      if (file.endsWith('.sql')) {
        // 주석 줄 제외
        const nonCommentSql = content
          .split('\n')
          .filter((l) => !l.trim().startsWith('--'))
          .join('\n');
        assert.ok(!sqlRefRe.test(nonCommentSql), `${rel}: SQL 공공 테이블 ${tbl} 참조 금지`);
      }
    }

    // 3) SQL 도메인 테이블에 수신자(personalab/recipient/tenant_id/customer_id) 컬럼 금지
    if (file.endsWith('.sql')) {
      const nonCommentSql = content
        .split('\n')
        .filter((l) => !l.trim().startsWith('--'))
        .join('\n');
      for (const col of ['personalab', 'recipient', 'tenant_id', 'customer_id', 'raw_text']) {
        const colRe = new RegExp(`\\b${col}\\b`, 'i');
        assert.ok(!colRe.test(nonCommentSql), `${rel}: 도메인 SQL에 금지 식별자/원문 '${col}' 컬럼 금지`);
      }
    }
  }
}

async function testTcFp14MinorSoloBlockedGroupAllowed() {
  const res = buildPerceptionProfilesFromKStar(
    makeValidLiveObservations(),
    FIXTURE_ENTITY_GOVERNANCE
  );

  assert.equal(
    res.profiles.some((p) => p.entity_id === 'ent-aether-minor'),
    false,
    '미성년 개인(solo) 프로필과 속성은 출력되면 안 됩니다'
  );
  assert.ok(
    res.excluded.some((e) => e.entityId === 'ent-aether-minor' && e.reason === 'minor_solo_blocked')
  );
  // 미성년 멤버 포함 그룹(group) 단위는 허용
  assert.equal(
    res.profiles.some((p) => p.entity_id === 'ent-lumiel' && p.entity_type === 'group'),
    true
  );
}

async function testFeatureFlagsDefaultOffAndApiHandlers() {
  const store = createInMemoryQuestionBankStore();
  await assert.rejects(
    () => validateAndIngestDmomentQuestions(makeValidDmomentIngestBundle(), store),
    FanPriorFeatureDisabledError
  );
  assert.throws(
    () =>
      buildQuestionAiPerceptionBundle({
        bundleId: 'b-fpwp01-off-0001',
        projectId: 'dmoment-persona-loop',
        objectVersion: 1,
        occurredFrom: '2026-12-15T00:00:00+09:00',
        occurredTo: '2026-12-21T23:59:59+09:00',
        availableAt: '2026-12-22T09:00:00+09:00',
        measurementCondition: null,
        questions: [],
        perceptionProfiles: [],
      }),
    FanPriorFeatureDisabledError
  );

  // API 핸들러 기본 플래그 OFF 시 503 차단
  const ingestReq = new NextRequest('http://localhost/api/ops/fan-prior/questions/ingest', {
    method: 'POST',
    body: JSON.stringify(makeValidDmomentIngestBundle()),
    headers: { 'content-type': 'application/json' },
  });
  const ingestResOff = await handleFanPriorQuestionsIngestPost(ingestReq, {
    rolesOverride: ['ops_measure'],
    store,
    ingestEnabled: false,
  });
  assert.equal(ingestResOff.status, 503);

  // API 권한 없음 403
  const ingestResDenied = await handleFanPriorQuestionsIngestPost(ingestReq, {
    rolesOverride: ['gov_official'],
    store,
    ingestEnabled: true,
  });
  assert.equal(ingestResDenied.status, 403);

  // API 플래그 ON + OPS_WRITE_ROLES 시 정상 201
  const ingestResOk = await handleFanPriorQuestionsIngestPost(ingestReq, {
    rolesOverride: ['ops_measure'],
    store,
    ingestEnabled: true,
  });
  assert.equal(ingestResOk.status, 201);

  const bundleReq = new NextRequest(
    'http://localhost/api/ops/fan-prior/bundles/question-ai-perception',
    {
      method: 'POST',
      body: JSON.stringify({
        bundleId: 'b-api-20261222-0001',
        projectId: 'dmoment-persona-loop',
        objectVersion: 1,
        occurredFrom: '2026-12-15T00:00:00+09:00',
        occurredTo: '2026-12-21T23:59:59+09:00',
        availableAt: '2026-12-22T09:00:00+09:00',
        observations: makeValidLiveObservations(),
        entityGovernance: FIXTURE_ENTITY_GOVERNANCE,
      }),
      headers: { 'content-type': 'application/json' },
    }
  );
  const bundleResOff = await handleFanPriorBundlePost(bundleReq, {
    rolesOverride: ['ops_measure'],
    store,
    exportEnabled: false,
  });
  assert.equal(bundleResOff.status, 503);

  const bundleResOk = await handleFanPriorBundlePost(bundleReq, {
    rolesOverride: ['ops_measure'],
    store,
    exportEnabled: true,
  });
  assert.equal(bundleResOk.status, 200);
  const body = (await bundleResOk.json()) as {
    ok: boolean;
    bundle: { payload: { ai_fan_prior: unknown[]; perception_profiles: Array<{ entity_id: string }> } };
  };
  assert.equal(body.ok, true);
  assert.deepEqual(body.bundle.payload.ai_fan_prior, []);
  assert.equal(
    body.bundle.payload.perception_profiles.some((p) => p.entity_id === 'ent-aether-minor'),
    false
  );
}

async function main() {
  console.log('====================================================');
  console.log('  FPWP01 fan-prior 계약 · 방화벽 시험 실행');
  console.log('====================================================');

  const tests = [
    { name: 'TC-FP-01: 가명 키(pk_) · R2 PII 금지 키 · 공공 단위 거부', fn: testTcFp01PseudonymAndPiiRejected },
    { name: 'TC-FP-02: 동일 뜻·언어 질문 병합 · 별칭 보존 · 건수 합산 · rumor 격리', fn: testTcFp02QuestionMergeAndRumorIsolation },
    { name: 'TC-FP-03: synthetic/replay 혼입 차단 및 측정 조건 검증', fn: testTcFp03OriginIsolationGuard },
    { name: 'TC-FP-04: 단발·중복 rep 제외 및 다회차 안정성 판정', fn: testTcFp04StabilityGateAndNoSingleShot },
    { name: 'TC-FP-05: 순위·점유율·원문 차단 + validate_bundles.py 통과', fn: testTcFp05BundleNoRankShareRawAndPythonValidator },
    { name: 'TC-FP-13: 공공 측정 층 비접촉 및 수신자 컬럼 0건 정적 검사', fn: testTcFp13StaticPublicLayerFirewall },
    { name: 'TC-FP-14: 미성년 개인(solo) 프로필·속성 차단 및 그룹 허용', fn: testTcFp14MinorSoloBlockedGroupAllowed },
    { name: 'FLAG/API: 기능 플래그 기본 OFF · RBAC · 엔드포인트 계약', fn: testFeatureFlagsDefaultOffAndApiHandlers },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (오프라인 가상 픽스처; 실측 대기)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] FPWP01 시험 실패:', err);
  process.exit(1);
});
