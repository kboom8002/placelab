// tests/k-ai-rankings/krwp04.test.ts
// KRWP04 시험 스위트: KR-T16 (T=180 순위 슬롯, 66/90 진단 분리, 디스패치 도메인 집계, 관문 0 판정표, gate.ready, 비용 3배 경보)
// 실행: pnpm run test:k-ai-rankings:krwp04
// 가상 이름만 사용하며 실제 유료 AI 호출은 0건이다.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import {
  aggregateBrandCitationDomains,
  buildGate0DecisionTable,
  buildGate0ReadyOpsEvent,
  buildPublicInputsManifest,
  createInMemoryRankingStore,
  evaluatePilotCostGuard,
  getJanPilotReadinessChecklist,
  handleOpsRankingsJanPilotGet,
  handleOpsRankingsJanPilotPost,
  JanPilotPlanError,
  planDiagnosticPilotSlots,
  planJanPilotRankingSlots,
  PublicInputContaminationError,
  validateOpsEventV11,
  type KaiRankingKind,
  type RankingParcelSetRecord,
} from '../../lib/kplacelab2/rankings';

const ROOT = process.cwd();
const FREEZE_HEX = 'acdb73ea65e9718e351442a9e26a1150d639c3761554232fd1efcf3f7e14b90f';
const PANEL_HEX = '1'.repeat(64);
const Q_HEX = '2'.repeat(64);

function makePilotParcelSet(kind: KaiRankingKind, chartId: string, setId: string): RankingParcelSetRecord {
  const parcels = [];
  for (const locale of ['en', 'ja']) {
    for (let q = 1; q <= 5; q += 1) {
      parcels.push({
        parcel_id: `${kind}-${locale}-q${q}`,
        parcel_revision: 1,
        chart_id: chartId,
        locale,
        market: locale === 'en' ? 'US' : 'JP',
        question_fingerprint: Q_HEX,
      });
    }
  }
  return {
    record_id: `bsw-pilot-${kind}`,
    contract_version: '1.1',
    producer: 'bsw',
    correlation_id: 'pilot-2027-01',
    scope_id: 'ws-demo',
    effective_at: '2027-01-05T09:00:00+09:00',
    recorded_at: '2027-01-05T09:00:05+09:00',
    payload: {
      ranking_kind: kind,
      cycle_id: '2027-01-test',
      parcel_set_id: setId,
      revision: 1,
      parcels,
      panel_fingerprint: PANEL_HEX,
      freeze_sha256: FREEZE_HEX,
      frozen_at: '2027-01-05T09:00:00+09:00',
      prereg_ref: 'prereg-2027-01-test',
      minors_policy: 'group_only',
      contains_personal_data: false,
    },
  };
}

const PILOT_ENGINES = [
  { engine: 'openai_web', modelVersion: 'tbd-openai-model' },
  { engine: 'gemini_grounding', modelVersion: 'tbd-gemini-model' },
];

async function testKrT16RankingSlots180() {
  const kpop = makePilotParcelSet('kpop', 'AV02', 'RPS-KPOP-2027-01-test');
  const kbeauty = makePilotParcelSet('kbeauty', 'KB-01', 'RPS-KBEAUTY-2027-01-test');
  const kpoi = makePilotParcelSet('kpoi', 'KP-01', 'RPS-KPOI-2027-01-test');

  const slots = planJanPilotRankingSlots({
    parcelSets: [kpop, kbeauty, kpoi],
    engines: PILOT_ENGINES,
    repeats: 3,
  });

  // 3영역 × (5문항 × 2언어 = 10필지) × 2엔진 × 3반복 = 180
  assert.equal(slots.length, 180);
  assert.ok(slots.every((s) => s.status === 'unattempted'));
  assert.equal(slots.filter((s) => s.parcelSetId === 'RPS-KPOP-2027-01-test').length, 60);
  assert.equal(slots.filter((s) => s.parcelSetId === 'RPS-KBEAUTY-2027-01-test').length, 60);
  assert.equal(slots.filter((s) => s.parcelSetId === 'RPS-KPOI-2027-01-test').length, 60);

  // 누락 또는 중복 영역 거부
  assert.throws(
    () =>
      planJanPilotRankingSlots({
        parcelSets: [kpop, kbeauty],
        engines: PILOT_ENGINES,
        repeats: 3,
      }),
    JanPilotPlanError
  );
  assert.throws(
    () =>
      planJanPilotRankingSlots({
        parcelSets: [kpop, kpop, kpoi],
        engines: PILOT_ENGINES,
        repeats: 3,
      }),
    JanPilotPlanError
  );
}

async function testKrT16DiagnosticSlots66And90Separated() {
  const store = createInMemoryRankingStore();

  const kpop = makePilotParcelSet('kpop', 'AV02', 'RPS-KPOP-2027-01-test');
  const kbeauty = makePilotParcelSet('kbeauty', 'KB-01', 'RPS-KBEAUTY-2027-01-test');
  const kpoi = makePilotParcelSet('kpoi', 'KP-01', 'RPS-KPOI-2027-01-test');

  const rankingSlots = planJanPilotRankingSlots({
    parcelSets: [kpop, kbeauty, kpoi],
    engines: PILOT_ENGINES,
    repeats: 3,
  });
  await store.savePlannedSlots(rankingSlots);

  const diagA = planDiagnosticPilotSlots({
    diagnosticSetId: 'diag-virtual-brand-a',
    questionIds: Array.from({ length: 11 }, (_, i) => `Q-A-${i + 1}`),
    engines: PILOT_ENGINES,
    repeats: 3,
  });
  const diagB = planDiagnosticPilotSlots({
    diagnosticSetId: 'diag-virtual-brand-b',
    questionIds: Array.from({ length: 15 }, (_, i) => `Q-B-${i + 1}`),
    engines: PILOT_ENGINES,
    repeats: 3,
  });
  assert.equal(diagA.length, 66);
  assert.equal(diagB.length, 90);
  assert.ok(diagA.every((s) => s.status === 'unattempted' && s.respondedModelVersion === null));
  assert.ok(diagB.every((s) => s.status === 'unattempted' && s.webSearchStatus === 'unknown'));

  await store.saveDiagnosticSlots([...diagA, ...diagB]);

  const savedRankingKbeauty = await store.listPlannedSlots('RPS-KBEAUTY-2027-01-test', 1);
  const savedDiag = await store.listDiagnosticSlots();
  assert.equal(savedRankingKbeauty.length, 60);
  assert.equal(savedDiag.length, 156);
  assert.equal(rankingSlots.length + savedDiag.length, 336);
  assert.equal(savedRankingKbeauty.some((s) => s.parcelId.startsWith('Q-A-') || s.parcelId.startsWith('Q-B-')), false);

  // 공개 입력 목록(inputs.json)에 진단 슬롯 혼입 차단
  assert.throws(
    () =>
      buildPublicInputsManifest({
        cycleId: '2027-01-test',
        parcelSetId: 'RPS-KBEAUTY-2027-01-test',
        revision: 1,
        freezeSha256: FREEZE_HEX,
        entries: [
          {
            recordKind: 'diagnostic_slot',
            recordId: diagA[0].slotId,
            parcelSetId: 'RPS-KBEAUTY-2027-01-test',
            revision: 1,
          },
        ],
      }),
    PublicInputContaminationError
  );
}

async function testKrT16BrandCitationDispatchDomains() {
  const withoutDispatch = aggregateBrandCitationDomains({
    citationUrls: [
      'https://www.example-beauty-1.test/review',
      'https://example-beauty-2.test/ingredients',
      'https://www.example-beauty-1.test/faq',
    ],
  });
  assert.equal(withoutDispatch.totalCitations, 3);
  assert.equal(withoutDispatch.domainCounts['example-beauty-1.test'], 2);
  assert.equal(withoutDispatch.dispatchDomainCount, 0);
  assert.equal(withoutDispatch.dispatchCoBrandingAllowed, false);

  const withDispatch = aggregateBrandCitationDomains({
    citationUrls: [
      'https://www.dispatch.co.kr/news/12345',
      'https://koreadispatch.com/article/67890',
      'https://example-beauty-1.test/page',
    ],
  });
  assert.equal(withDispatch.totalCitations, 3);
  assert.equal(withDispatch.dispatchDomainCount, 2);
  assert.equal(withDispatch.dispatchCoBrandingAllowed, true);
}

async function testKrT16Gate0TableReadyEventAndCostGuard() {
  const citationSummary = aggregateBrandCitationDomains({
    citationUrls: ['https://example-source.test/a'],
  });

  const table = buildGate0DecisionTable({
    cycleId: '2027-01-test',
    areas: [
      { rankingKind: 'kpop', top1FlipRate: 0.15, engineOverlapTop5: 4 },
      { rankingKind: 'kbeauty', top1FlipRate: 0.35, engineOverlapTop5: 4 },
      { rankingKind: 'kpoi', top1FlipRate: 0.2, engineOverlapTop5: 2 },
    ],
    brandCitationSummary: citationSummary,
    occurredAt: '2027-01-25T10:00:00+09:00',
  });

  assert.match(table.tableSha256, /^[a-f0-9]{64}$/);
  assert.equal(table.entries.length, 3);
  assert.equal(table.entries.find((e) => e.rankingKind === 'kpop')?.publicFormatLabel, '순위');
  assert.equal(table.entries.find((e) => e.rankingKind === 'kbeauty')?.publicFormatLabel, '묶음(반복 5번)');
  assert.equal(table.entries.find((e) => e.rankingKind === 'kpoi')?.publicFormatLabel, '엔진별');

  const gateReadyEv = buildGate0ReadyOpsEvent({
    table,
    correlationId: 'pilot-2027-01',
    scopeId: 'ws-demo',
    occurredAt: '2027-01-25T10:00:05+09:00',
  });
  const validGateEv = validateOpsEventV11(gateReadyEv);
  assert.equal(validGateEv.payload.event_type, 'gate.ready');
  assert.equal(validGateEv.payload.severity, 'info');
  assert.equal(validGateEv.payload.message_code, 'gate0_table_ready');

  // 비용 가드: 70원 기준 3배(210원) 초과 시에만 cost.threshold(warn)
  assert.equal(
    evaluatePilotCostGuard({
      actualUnitCostKrw: 150,
      correlationId: 'pilot-2027-01',
      scopeId: 'ws-demo',
      subjectRef: 'pilot:2027-01-test',
      occurredAt: '2027-01-20T10:00:00+09:00',
    }),
    null
  );
  const costWarn = evaluatePilotCostGuard({
    actualUnitCostKrw: 220,
    correlationId: 'pilot-2027-01',
    scopeId: 'ws-demo',
    subjectRef: 'pilot:2027-01-test',
    occurredAt: '2027-01-20T10:00:00+09:00',
  });
  assert.ok(costWarn !== null);
  const validCostEv = validateOpsEventV11(costWarn);
  assert.equal(validCostEv.payload.event_type, 'cost.threshold');
  assert.equal(validCostEv.payload.severity, 'warn');
  assert.equal(validCostEv.payload.message_code, 'unit_cost_over_3x_estimate');
}

async function testReadinessChecklistAndApiAndStaticIsolation() {
  const checklist = getJanPilotReadinessChecklist();
  assert.equal(checklist.liveExecutionAllowed, false);
  assert.equal(checklist.totalPlannedCalls, 336);
  assert.ok(checklist.items.length >= 7);

  const store = createInMemoryRankingStore();

  // GET RBAC
  const resGetForbidden = await handleOpsRankingsJanPilotGet(
    new NextRequest('http://localhost/api/ops/rankings/jan-pilot'),
    { store, rolesOverride: ['gov_official'] }
  );
  assert.equal(resGetForbidden.status, 403);

  const resGetOk = await handleOpsRankingsJanPilotGet(
    new NextRequest('http://localhost/api/ops/rankings/jan-pilot'),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resGetOk.status, 200);
  const getBody = (await resGetOk.json()) as { ok: boolean; checklist: { liveExecutionAllowed: boolean } };
  assert.equal(getBody.ok, true);
  assert.equal(getBody.checklist.liveExecutionAllowed, false);

  // POST 계획 생성 (실제 AI 호출 0건)
  const kpop = makePilotParcelSet('kpop', 'AV02', 'RPS-KPOP-2027-01-test');
  const kbeauty = makePilotParcelSet('kbeauty', 'KB-01', 'RPS-KBEAUTY-2027-01-test');
  const kpoi = makePilotParcelSet('kpoi', 'KP-01', 'RPS-KPOI-2027-01-test');

  const resPostForbidden = await handleOpsRankingsJanPilotPost(
    new NextRequest('http://localhost/api/ops/rankings/jan-pilot', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'plan' }),
    }),
    { store, rolesOverride: ['gov_official'] }
  );
  assert.equal(resPostForbidden.status, 403);

  const resPostOk = await handleOpsRankingsJanPilotPost(
    new NextRequest('http://localhost/api/ops/rankings/jan-pilot', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        action: 'plan',
        parcelSets: [kpop, kbeauty, kpoi],
        engines: PILOT_ENGINES,
        repeats: 3,
        diagnostics: [
          {
            diagnosticSetId: 'diag-virtual-brand-a',
            questionIds: Array.from({ length: 11 }, (_, i) => `Q-A-${i + 1}`),
          },
          {
            diagnosticSetId: 'diag-virtual-brand-b',
            questionIds: Array.from({ length: 15 }, (_, i) => `Q-B-${i + 1}`),
          },
        ],
      }),
    }),
    { store, rolesOverride: ['ops_measure'] }
  );
  assert.equal(resPostOk.status, 201);
  const postBody = (await resPostOk.json()) as {
    ok: boolean;
    rankingSlotsCount: number;
    diagnosticSlotsCount: number;
    totalPlannedSlots: number;
    liveApiCallsExecuted: number;
  };
  assert.equal(postBody.rankingSlotsCount, 180);
  assert.equal(postBody.diagnosticSlotsCount, 156);
  assert.equal(postBody.totalPlannedSlots, 336);
  assert.equal(postBody.liveApiCallsExecuted, 0);

  // 정적 분리 및 일상어('재다' 금지) 검사
  const files = [
    'lib/kplacelab2/rankings/jan-pilot.ts',
    'app/api/ops/rankings/jan-pilot/route.ts',
    'supabase/migrations/20261222000005_k_ai_rankings_jan_pilot.sql',
    'components/rankings/StabilityBoardClient.tsx',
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
  const stabSrc = fs.readFileSync(path.resolve(ROOT, 'components/rankings/StabilityBoardClient.tsx'), 'utf8');
  assert.equal(/고객 명단|주문 번호|결제 금액|customer_list|order_id/.test(stabSrc), false);
}

async function main() {
  console.log('====================================================');
  console.log('  KRWP04 1월 시험 실행 준비 · 관문 0 판정표 시험');
  console.log('====================================================');

  const tests = [
    { name: 'KR-T16 (1): 세 영역 동결 세트 3개 → 계획 슬롯 T=180 (미시도 포함)', fn: testKrT16RankingSlots180 },
    { name: 'KR-T16 (2): 진단 세트 66/90 별도 원장 격리 · 총 336 · inputs.json 혼입 차단', fn: testKrT16DiagnosticSlots66And90Separated },
    { name: 'KR-T16 (3): 브랜드 질문 출처 디스패치 도메인 건수 집계', fn: testKrT16BrandCitationDispatchDomains },
    { name: 'KR-T16 (4): 관문 0 판정표 · gate.ready · 비용 3배 cost.threshold 경보', fn: testKrT16Gate0TableReadyEventAndCostGuard },
    { name: '실행 준비 체크리스트 · API RBAC · 실측 0건 · 정적 분리', fn: testReadinessChecklistAndApiAndStaticIsolation },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (가상 데이터, 실제 유료 호출 0건)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] KRWP04 시험 실패:', err);
  process.exit(1);
});
