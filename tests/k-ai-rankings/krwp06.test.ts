// tests/k-ai-rankings/krwp06.test.ts
// KRWP06 시험 스위트: KR-T19 (ai_perception_profile 1.1 F10/F11, BSW 필지 번호 매핑, validate_bundles.py, 옛 질문 경로 읽기 전용 및 전환일)
// 실행: pnpm run test:k-ai-rankings:krwp06
// 공동 계약 1.1 정본 픽스처는 읽기 전용으로 로드한다.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import {
  buildQuestionAiPerceptionBundle,
  createInMemoryQuestionBankStore,
  type FanQuestionBankRow,
} from '../../lib/fan-prior';
import {
  handleFanPriorQuestionsIngestGet,
  handleFanPriorQuestionsIngestPost,
} from '../../lib/fan-prior/route-handlers';
import {
  AI_PERCEPTION_PROFILE_CONSUMERS,
  AiPerceptionProfileSchemaError,
  buildAiPerceptionProfileV11,
  CompositeScoreForbiddenError,
  createInMemoryRankingStore,
  evaluateLegacyQuestionPathAccess,
  exportBswParcelQuestionsForBundle,
  getQuestionBankCutoverConfig,
  handleOpsRankingsPerceptionProfilesGet,
  handleOpsRankingsPerceptionProfilesPost,
  LegacyQuestionPathReadOnlyError,
  listLegacyReadOnlyQuestions,
  PublicScopeLeakError,
  validateAiPerceptionProfileV11,
  type AiPerceptionProfileRecordV11,
} from '../../lib/kplacelab2/rankings';

const ROOT = process.cwd();
const V11_FIXTURES_PATH = 'C:/Users/User/bsw/docs/aeo-sdd/atlas-studio-shared-v1.1/shared/fixtures/v1_1_examples.json';
const VALIDATE_BUNDLES_SCRIPT = path.resolve(ROOT, 'docs/fan-prior/reference/contracts/validate_bundles.py');

interface V11FixtureEntry {
  id: string;
  case: string;
  kind: string;
  expect?: string;
  data?: unknown;
}

function loadV11Fixtures(): Map<string, V11FixtureEntry> {
  const raw = JSON.parse(fs.readFileSync(V11_FIXTURES_PATH, 'utf8')) as { fixtures: V11FixtureEntry[] };
  return new Map(raw.fixtures.map((f) => [f.id, f]));
}

async function testKrT19AiPerceptionProfileF10AndF11() {
  const fx = loadV11Fixtures();
  const f10 = fx.get('F10')!;
  const f11 = fx.get('F11')!;

  // F10 정상 통과
  assert.equal(f10.expect, 'valid');
  const valid = validateAiPerceptionProfileV11(f10.data);
  assert.equal(valid.contract_version, '1.1');
  assert.equal(valid.producer, 'kplacelab');
  assert.equal(valid.payload.contains_personal_data, false);

  // F11 (kaivi_index 합성 지수) 거부
  assert.equal(f11.expect, 'invalid');
  assert.throws(() => validateAiPerceptionProfileV11(f11.data), AiPerceptionProfileSchemaError);

  // metrics[].metric_id에 합성 지수 키 주입 거부
  const badMetric = structuredClone(f10.data) as AiPerceptionProfileRecordV11;
  badMetric.payload.metrics[0].metric_id = 'composite_score';
  assert.throws(() => validateAiPerceptionProfileV11(badMetric), CompositeScoreForbiddenError);

  // 공공기관 단위 참조 거부
  const badUnit = structuredClone(f10.data) as AiPerceptionProfileRecordV11;
  badUnit.payload.entity_ref = 'lg-41110';
  assert.throws(() => validateAiPerceptionProfileV11(badUnit), PublicScopeLeakError);

  // 생성기 결과도 1.1 스키마 통과 + 수신자 4곳
  const built = buildAiPerceptionProfileV11({
    correlationId: 'cyc-2027-01-test',
    scopeId: 'ws-demo',
    entityRef: 'kt:artist_group:virtual-a',
    rankingKind: 'kpop',
    cycleId: '2027-01-test',
    parcelSetId: 'RPS-KPOP-2027-01',
    revision: 1,
    locale: 'en',
    market: 'US',
    modelFamily: 'family-x',
    modelVersion: 'x-2026-12',
    metrics: [
      {
        metric_id: 'AV02_top3_slot_rate',
        numerator: 14,
        denominator: 60,
        estimate: 0.2333,
        ci_low: 0.14,
        ci_high: 0.35,
        method: 'bootstrap95_5000',
      },
    ],
    stability: {
      top1_flip_rate: 0.22,
      engine_overlap_top5: 3,
      repeats: 3,
    },
    measurementCondition: {
      prompt_version: 'kpop-q-r1',
      search_enabled: true,
      observed_from: '2027-01-06T00:00:00+09:00',
      observed_to: '2027-01-08T00:00:00+09:00',
    },
    dataOrigin: 'measured',
    recordedAt: '2027-01-08T00:05:00+09:00',
  });
  assert.doesNotThrow(() => validateAiPerceptionProfileV11(built.record));
  assert.deepEqual(built.consumers, [...AI_PERCEPTION_PROFILE_CONSUMERS]);
}

async function testKrT19BswParcelQuestionMappingAndBundleValidator() {
  const now = '2027-01-10T00:00:00Z';
  const rows: FanQuestionBankRow[] = [
    {
      questionId: 'internal-q-001',
      normalizedKey: 'en::virtual-a::intro::who is virtual group a',
      canonicalText: 'Who is virtual group A?',
      aliases: [],
      lang: 'en',
      kind: 'intro',
      entityId: 'ent:virtual-group-a',
      frequency: 42,
      source: 'dmoment_starpage',
      ingestChannel: 'bsw_parcel',
      bswParcelId: 'BSW-PARCEL-KPOP-001',
      excludedFromElicitationAndPublic: false,
      createdAt: now,
      updatedAt: now,
    },
    {
      questionId: 'legacy-dm-001',
      normalizedKey: 'en::virtual-a::official::legacy question',
      canonicalText: 'Where is virtual group A official link?',
      aliases: [],
      lang: 'en',
      kind: 'official',
      entityId: 'ent:virtual-group-a',
      frequency: 15,
      source: 'dmoment_starpage',
      ingestChannel: 'dmoment_direct',
      bswParcelId: null,
      excludedFromElicitationAndPublic: false,
      createdAt: now,
      updatedAt: now,
    },
  ];

  // 새 묶음에는 BSW 필지 번호 행만 실리며 옛 직접 반입 행은 합치지 않음
  const exported = exportBswParcelQuestionsForBundle(rows);
  assert.equal(exported.length, 1);
  assert.equal(exported[0].question_id, 'BSW-PARCEL-KPOP-001');
  assert.equal(exported[0].source, 'dmoment_starpage');
  assert.equal(exported[0].frequency, 42);

  // 옛 경로 질문은 읽기 전용 목록으로만 분리 조회
  const legacyOnly = listLegacyReadOnlyQuestions(rows);
  assert.equal(legacyOnly.length, 1);
  assert.equal(legacyOnly[0].questionId, 'legacy-dm-001');
  assert.equal(legacyOnly[0].readOnly, true);

  // 묶음 계약 v0.1 validate_bundles.py 검증
  const bundle = buildQuestionAiPerceptionBundle({
    bundleId: 'kpl-qap-20270110-krwp06',
    projectId: 'dmoment-persona-loop',
    objectVersion: 1,
    occurredFrom: '2027-01-01T00:00:00Z',
    occurredTo: '2027-01-08T00:00:00Z',
    availableAt: '2027-01-10T00:00:00Z',
    measurementCondition: null,
    questions: exported,
    perceptionProfiles: [],
    featureEnabled: true,
  });

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'krwp06-bundle-'));
  const tmpFile = path.join(tmpDir, `${bundle.header.bundle_id}.json`);
  try {
    fs.writeFileSync(tmpFile, JSON.stringify(bundle, null, 2), 'utf8');
    const pyOut = execFileSync('python', [VALIDATE_BUNDLES_SCRIPT, tmpFile], { encoding: 'utf8' });
    assert.ok(pyOut.length >= 0);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

async function testKrT19LegacyPathReadOnlyAndConfigurableCutover() {
  // 기본 설정값: cutoverDate 는 null (사람이 정함)
  const defaultCfg = getQuestionBankCutoverConfig({
    envCutoverDate: undefined,
    envLegacyReadOnly: undefined,
  });
  assert.equal(defaultCfg.cutoverDate, null);

  // 읽기 전용 모드: GET 허용, POST 차단
  const roCfg = getQuestionBankCutoverConfig({
    legacyReadOnly: true,
    cutoverDate: null,
  });
  assert.equal(
    evaluateLegacyQuestionPathAccess({ method: 'GET', config: roCfg, nowIso: '2027-01-15T00:00:00Z' }).allowed,
    true
  );
  const roPost = evaluateLegacyQuestionPathAccess({ method: 'POST', config: roCfg, nowIso: '2027-01-15T00:00:00Z' });
  assert.equal(roPost.allowed, false);
  assert.equal(roPost.reason, 'legacy_read_only');

  // 설정된 전환일 전/후 판정
  const dateCfg = getQuestionBankCutoverConfig({
    legacyReadOnly: false,
    cutoverDate: '2027-02-01',
  });
  assert.equal(
    evaluateLegacyQuestionPathAccess({ method: 'POST', config: dateCfg, nowIso: '2027-01-31T23:59:59Z' }).allowed,
    true
  );
  const afterCutover = evaluateLegacyQuestionPathAccess({
    method: 'POST',
    config: dateCfg,
    nowIso: '2027-02-01T00:00:00Z',
  });
  assert.equal(afterCutover.allowed, false);
  assert.equal(afterCutover.reason, 'cutover_date_reached');

  // 기존 옛 질문 경로 HTTP 핸들러: GET 읽기 전용 200, POST 읽기 전용/전환일 이후 410
  const fpStore = createInMemoryQuestionBankStore();
  await fpStore.upsertRow({
    questionId: 'legacy-q-1',
    normalizedKey: 'en::a::intro::legacy',
    canonicalText: 'Legacy sample question?',
    aliases: [],
    lang: 'en',
    kind: 'intro',
    entityId: 'ent:virtual-group-a',
    frequency: 10,
    source: 'dmoment_starpage',
    ingestChannel: 'dmoment_direct',
    bswParcelId: null,
    excludedFromElicitationAndPublic: false,
    createdAt: '2027-01-01T00:00:00Z',
    updatedAt: '2027-01-01T00:00:00Z',
  });

  const resGet = await handleFanPriorQuestionsIngestGet(
    new NextRequest('http://localhost/api/ops/fan-prior/questions/ingest'),
    { store: fpStore, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resGet.status, 200);
  const getJson = (await resGet.json()) as {
    ok: boolean;
    readOnly: boolean;
    items: Array<{ questionId: string }>;
  };
  assert.equal(getJson.ok, true);
  assert.equal(getJson.readOnly, true);
  assert.equal(getJson.items.length, 1);
  assert.equal(getJson.items[0].questionId, 'legacy-q-1');

  const resPostRo = await handleFanPriorQuestionsIngestPost(
    new NextRequest('http://localhost/api/ops/fan-prior/questions/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    }),
    {
      store: fpStore,
      rolesOverride: ['ops_measure'],
      ingestEnabled: true,
      legacyReadOnlyOverride: true,
    }
  );
  assert.equal(resPostRo.status, 410);
  assert.equal(
    ((await resPostRo.json()) as { code?: string }).code,
    new LegacyQuestionPathReadOnlyError('legacy_read_only').code
  );

  const resPostCutover = await handleFanPriorQuestionsIngestPost(
    new NextRequest('http://localhost/api/ops/fan-prior/questions/ingest', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({}),
    }),
    {
      store: fpStore,
      rolesOverride: ['ops_measure'],
      ingestEnabled: true,
      legacyReadOnlyOverride: false,
      cutoverDateOverride: '2027-02-01',
      nowIsoOverride: '2027-02-02T00:00:00Z',
    }
  );
  assert.equal(resPostCutover.status, 410);
}

async function testApiRbacAndStaticIsolation() {
  const fx = loadV11Fixtures();
  const f10 = fx.get('F10')!.data as AiPerceptionProfileRecordV11;
  const store = createInMemoryRankingStore();

  const resForbidden = await handleOpsRankingsPerceptionProfilesGet(
    new NextRequest('http://localhost/api/ops/rankings/perception-profiles'),
    { store, rolesOverride: ['gov_official'] }
  );
  assert.equal(resForbidden.status, 403);

  const resSetCutover = await handleOpsRankingsPerceptionProfilesPost(
    new NextRequest('http://localhost/api/ops/rankings/perception-profiles', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'set_cutover',
        cutoverDate: '2027-02-15',
        legacyReadOnly: true,
        decisionRef: 'DEC-CUTOVER-DEMO',
      }),
    }),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resSetCutover.status, 200);

  const resEmit = await handleOpsRankingsPerceptionProfilesPost(
    new NextRequest('http://localhost/api/ops/rankings/perception-profiles', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'emit_profile',
        profile: f10,
      }),
    }),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resEmit.status, 201);

  const resGet = await handleOpsRankingsPerceptionProfilesGet(
    new NextRequest('http://localhost/api/ops/rankings/perception-profiles'),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resGet.status, 200);
  const body = (await resGet.json()) as {
    ok: boolean;
    profiles: unknown[];
    cutover: { cutoverDate: string | null; legacyReadOnly: boolean };
  };
  assert.equal(body.ok, true);
  assert.equal(body.profiles.length, 1);
  assert.equal(body.cutover.cutoverDate, '2027-02-15');
  assert.equal(body.cutover.legacyReadOnly, true);

  // 정적 분리 및 일상어('재다' 금지) 검사
  const files = [
    'lib/kplacelab2/rankings/ai-perception-profile.ts',
    'lib/kplacelab2/rankings/question-bank-cutover.ts',
    'app/api/ops/rankings/perception-profiles/route.ts',
    'supabase/migrations/20261222000007_k_ai_rankings_perception_profiles_and_cutover.sql',
  ].map((p) => path.resolve(ROOT, p));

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

  for (const file of files) {
    const rel = path.relative(ROOT, file);
    const content = fs.readFileSync(file, 'utf8');
    assert.ok(!/lib\/jeongdap|@\/lib\/jeongdap|\.\.\/jeongdap/.test(content), `${rel}: 공공 측정 모듈 참조 금지`);
    assert.equal(content.includes('재다'), false, `${rel}: C08 일상어 위반('재다' 대신 '측정하다' 사용)`);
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

async function main() {
  console.log('====================================================');
  console.log('  KRWP06 AI 인식 프로필 · 질문 은행 전환 시험 실행');
  console.log('====================================================');

  const tests = [
    { name: 'KR-T19 (1): ai_perception_profile 1.1 F10 통과 / F11 거부 · 생성기', fn: testKrT19AiPerceptionProfileF10AndF11 },
    { name: 'KR-T19 (2): BSW 필지 번호 매핑 · 옛 질문 미합산 · validate_bundles.py', fn: testKrT19BswParcelQuestionMappingAndBundleValidator },
    { name: 'KR-T19 (3): 옛 질문 경로 읽기 전용 GET · 설정값 전환일 410 차단', fn: testKrT19LegacyPathReadOnlyAndConfigurableCutover },
    { name: 'API/RBAC/범위분리: 인식 프로필·전환일 API · 정적 분리', fn: testApiRbacAndStaticIsolation },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (공동 계약 1.1 F10/F11 사용)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] KRWP06 시험 실패:', err);
  process.exit(1);
});
