// tests/k-ai-rankings/krwp03.test.ts
// KRWP03 시험 스위트: KR-T09, KR-T10, KR-T11, KR-T13, KR-T14, KR-T15 (F23~F26), KR-T21, API/C08/라우트가드/범위분리
// 실행: pnpm run test:k-ai-rankings:krwp03
// 공동 계약 1.1 정본 픽스처는 읽기 전용으로 로드한다.

import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { authorize, policyFor } from '../../lib/auth/route-policy';
import {
  AgencyAccessForbiddenError,
  ApprovalTokenError,
  assertCustomerReadAllowed,
  assertNoCertificationOrAward,
  buildControlTowerPlaceRecord,
  buildPreLoginAgencyErrorCounts,
  buildPrenoticePayload,
  calculateRankingChart,
  canonicalizeApprovalTokenJson,
  CertificationOrAwardForbiddenError,
  computeChartTargetSha256,
  createInMemoryRankingStore,
  CustomerReadForbiddenError,
  fileRankingCorrection,
  generatePublicChartExportBundle,
  getAgencyPortalDiagnosis,
  handleOpsRankingsCustomersGet,
  handleOpsRankingsPublishPost,
  loadControlTowerPublicKeyRegistryFromEnv,
  markPublicBudgetMeasuredPlace,
  MinorIndividualRankingForbiddenError,
  parseControlTowerPublicKeyDescriptor,
  PrenoticeMissingError,
  RankingPolicyLockedError,
  recordPrenoticeReplyAsCorrection,
  resolveRankingCorrection,
  selectPrenoticeTargets,
  validateApprovalTokenV11,
  validateOpsEventV11,
  verifyAndConsumeApprovalToken,
  verifyControlTowerApprovalTokenSignature,
  type ApprovalTokenRecord,
  type CalculatedChartRecord,
  type ControlTowerPublicKeyDescriptor,
  type PublicChartMetadata,
} from '../../lib/kplacelab2/rankings';

const ROOT = process.cwd();
const V11_FIXTURES_PATH = 'C:/Users/User/bsw/docs/aeo-sdd/atlas-studio-shared-v1.1/shared/fixtures/v1_1_examples.json';
const FREEZE_HEX = 'acdb73ea65e9718e351442a9e26a1150d639c3761554232fd1efcf3f7e14b90f';

interface VirtualCtSigningKeyPair {
  descriptor: ControlTowerPublicKeyDescriptor;
  signingPem: string;
}

/**
 * 테스트 실행 중에만 생성하는 가상 Ed25519 키 쌍 (control-tower S36 규격).
 */
function makeVirtualCtKeyPair(keyRef = 'kms:ct-signing:demo'): VirtualCtSigningKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519', {
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    descriptor: {
      algorithm: 'Ed25519',
      signature_key_ref: keyRef,
      public_key_pem: publicKey,
    },
    signingPem: privateKey,
  };
}

function signTokenWithVirtualCtKey(token: ApprovalTokenRecord, signingPem: string): string {
  const data = Buffer.from(canonicalizeApprovalTokenJson(token), 'utf8');
  return crypto.sign(null, data, signingPem).toString('base64');
}

interface V11FixtureEntry {
  id: string;
  case: string;
  kind: string;
  record?: string;
  expect?: string;
  why?: string;
  data?: unknown;
  token?: ApprovalTokenRecord;
  uses?: Array<{ at: string; target: string; expect: 'accept' | 'reject' }>;
}

function loadV11Fixtures(): Map<string, V11FixtureEntry> {
  const raw = JSON.parse(fs.readFileSync(V11_FIXTURES_PATH, 'utf8')) as { fixtures: V11FixtureEntry[] };
  return new Map(raw.fixtures.map((f) => [f.id, f]));
}

function makeChartFixture(cycleId = '2027-02', chartId = 'AV02'): CalculatedChartRecord {
  const metadata: PublicChartMetadata = {
    cycleId,
    rankingKind: 'kpop',
    chartId,
    locale: 'ko',
    market: 'KR',
    parcelSetId: 'RPS-KPOP-2027-02',
    revision: 1,
    freezeSha256: FREEZE_HEX,
    definitionVersion: '1.0',
    dataKind: 'calculated',
    questionCount: 6,
    engines: ['engine-x', 'engine-y'],
    repeats: 3,
    periodStart: '2027-02-01',
    periodEnd: '2027-02-07',
    updatedAt: '2027-02-08T00:00:00+09:00',
    owner: '측정 책임자',
    nextAction: '승인표 확인 후 공개 파일 생성',
  };

  return calculateRankingChart({
    metadata,
    sortMetricId: 'mention_rate',
    observations: [
      {
        entityId: 'ent:virtual-group-a',
        entityName: '가상그룹A',
        parcelId: 'P-01',
        clusterId: 'CL-1',
        stratumId: 'ko/KR',
        engine: 'engine-x',
        modelVersion: 'x-2027-01',
        repeatNo: 1,
        numerator: 8,
        denominator: 10,
      },
      {
        entityId: 'ent:virtual-group-a',
        entityName: '가상그룹A',
        parcelId: 'P-02',
        clusterId: 'CL-2',
        stratumId: 'ko/KR',
        engine: 'engine-y',
        modelVersion: 'y-2027-01',
        repeatNo: 1,
        numerator: 7,
        denominator: 10,
      },
    ],
    seed: 20270201,
  });
}

async function testKrT09MeasurementRoleCannotReadCustomers() {
  // 1) 역할 가드
  for (const role of ['ops_measure', 'ops_analyst', 'rater_independent'] as const) {
    assert.throws(() => assertCustomerReadAllowed([role]), CustomerReadForbiddenError);
  }
  assert.doesNotThrow(() => assertCustomerReadAllowed(['ops_admin']));

  // 2) HTTP API 경계
  for (const role of ['ops_measure', 'ops_analyst', 'rater_independent', 'gov_official'] as const) {
    const res = await handleOpsRankingsCustomersGet(
      new NextRequest('http://localhost/api/ops/rankings/customers'),
      { rolesOverride: [role] }
    );
    assert.equal(res.status, 403, `역할 ${role} 은 고객 조회가 403 차단되어야 합니다`);
  }

  // 3) KR-S03 화면 정적 검사
  const s03Client = fs.readFileSync(path.resolve(ROOT, 'components/rankings/CyclePrepClient.tsx'), 'utf8');
  assert.equal(/고객 명단|주문 번호|결제 금액|customer_list|order_id/.test(s03Client), false);
}

async function testKrT10PrenoticeAndMissingBlock() {
  const fx = loadV11Fixtures();
  const f24 = fx.get('F24')!.data as ApprovalTokenRecord;
  const store = createInMemoryRankingStore();

  // 1) 대상 추리기 (3개 조건 + 제외 1건)
  const selected = selectPrenoticeTargets([
    {
      entityId: 'ent:virtual-group-a',
      entityName: '가상그룹A',
      currentEstimate: 0.3,
      currentCiLow: 0.2,
      currentCiHigh: 0.4,
      previousCiLow: 0.6,
      previousCiHigh: 0.8,
      evidenceCaseCount: 9,
    },
    {
      entityId: 'ent:virtual-group-b',
      entityName: '가상그룹B',
      currentEstimate: 0.5,
      mentionedAsLowInArticle: true,
      evidenceCaseCount: 6,
    },
    {
      entityId: 'ent:virtual-brand-c',
      entityName: '가상브랜드C',
      currentEstimate: 0.45,
      brandAccuracyRate: 0.45,
      brandAccuracyBandMin: 0.6,
      evidenceCaseCount: 12,
    },
    {
      entityId: 'ent:virtual-group-ok',
      entityName: '가상그룹정상',
      currentEstimate: 0.55,
      currentCiLow: 0.45,
      currentCiHigh: 0.65,
      previousCiLow: 0.5,
      previousCiHigh: 0.7,
      evidenceCaseCount: 8,
    },
  ]);

  assert.equal(selected.length, 3);
  assert.equal(selected[0].reasonCode, 'non_overlapping_drop');
  assert.equal(selected[1].reasonCode, 'article_low_value_mention');
  assert.equal(selected[2].reasonCode, 'brand_accuracy_below_band');

  // 2) 개별 통지 페이로드에 타 대상 수치 미포함
  const payloadA = buildPrenoticePayload({
    target: selected[0],
    cycleId: '2027-02',
    rankingKind: 'kpop',
    chartId: 'AV02',
    correctionSubmitUrl: '/rankings/corrections',
    explanationGuide: '사실과 다른 근거 사례가 있으면 정정 자료를 제출해 주세요.',
  });
  const payloadJson = JSON.stringify(payloadA);
  assert.equal(payloadJson.includes('virtual-group-a'), true);
  assert.equal(payloadJson.includes('virtual-group-b'), false);
  assert.equal(payloadJson.includes('virtual-brand-c'), false);
  assert.equal(payloadA.evidenceCaseCount, 9);

  // 3) 사전 통지 기록이 없으면 공개 파일 생성 거부
  const chart = makeChartFixture('2027-02', 'AV02');
  const sha = computeChartTargetSha256(chart);
  const matchingToken: ApprovalTokenRecord = structuredClone(f24);
  matchingToken.payload.target_refs[0].sha256 = sha;

  await assert.rejects(
    () =>
      generatePublicChartExportBundle({
        chart,
        token: matchingToken,
        nowIso: '2027-02-02T16:00:00+09:00',
        store,
        policyOverride: true,
      }),
    PrenoticeMissingError
  );

  // 4) 통지 기록 저장 + 회신을 사실 정정으로 접수
  await store.savePrenotice({
    prenoticeId: 'pre-001',
    cycleId: '2027-02',
    rankingKind: 'kpop',
    chartId: 'AV02',
    entityId: 'ent:virtual-group-a',
    reasonCode: 'non_overlapping_drop',
    sentAt: '2027-02-01T09:00:00+09:00',
    replyStatus: 'none',
    replyCorrectionId: null,
  });

  const corr = await recordPrenoticeReplyAsCorrection({
    prenoticeId: 'pre-001',
    cycleId: '2027-02',
    rankingKind: 'kpop',
    chartId: 'AV02',
    cycleSequence: 1,
    oldUrl: '/rankings/kpop/2027-02',
    reason: '데뷔 연도 사실 불일치 정정 요청',
    store,
  });
  assert.equal(corr.status, 'open');
  const savedPrenotices = await store.listPrenotices('2027-02', 'AV02');
  assert.equal(savedPrenotices[0].replyStatus, 'replied_correction_filed');
  assert.equal(savedPrenotices[0].replyCorrectionId, corr.correctionId);
}

async function testKrT11CorrectionsAndEarlyCycleBlock() {
  const store = createInMemoryRankingStore();
  const chart = makeChartFixture('2027-02', 'AV02');
  await store.saveChartCalculation(chart);

  // 정정 1건째 접수·확정 -> 옛 URL 철회 안내 전환, 건수 1, 아직 block 없음
  const c1 = await fileRankingCorrection(
    {
      correctionId: 'kr-corr-001',
      cycleId: '2027-02',
      cycleSequence: 1,
      rankingKind: 'kpop',
      chartId: 'AV02',
      oldUrl: '/rankings/kpop/2027-02',
      reason: '출처 링크 오기재',
    },
    store
  );
  const r1 = await resolveRankingCorrection({
    correctionId: c1.correctionId,
    updatedSummary: '출처 링크 정정 완료',
    occurredAt: '2027-02-10T10:00:00+09:00',
    correlationId: 'cyc-2027-02',
    scopeId: 'k-ai-rankings',
    store,
  });
  assert.equal(r1.resolvedCountInEarlyCycles, 1);
  assert.equal(r1.blockEvent, null);
  const updatedChart = await store.getLatestChartCalculation('kpop', '2027-02', 'AV02');
  assert.equal(updatedChart?.status, 'retracted');

  // 정정 2건째(첫 세 번 발표 이내) 확정 -> 건수 2, guardrail.violation(block) 자동 발행
  const c2 = await fileRankingCorrection(
    {
      correctionId: 'kr-corr-002',
      cycleId: '2027-03',
      cycleSequence: 2,
      rankingKind: 'kpop',
      chartId: 'AV02',
      oldUrl: '/rankings/kpop/2027-03',
      reason: '엔티티 오귀속',
    },
    store
  );
  const r2 = await resolveRankingCorrection({
    correctionId: c2.correctionId,
    updatedSummary: '귀속 오류 수정',
    occurredAt: '2027-03-10T10:00:00+09:00',
    correlationId: 'cyc-2027-03',
    scopeId: 'k-ai-rankings',
    store,
  });
  assert.equal(r2.resolvedCountInEarlyCycles, 2);
  assert.ok(r2.blockEvent !== null);
  const checked = validateOpsEventV11(r2.blockEvent);
  assert.equal(checked.payload.event_type, 'guardrail.violation');
  assert.equal(checked.payload.severity, 'block');
  assert.equal(checked.payload.message_code, 'early_cycle_corrections_limit');
}

async function testKrT13AndT14PayingCountSponsorAndNoAwards() {
  const fx = loadV11Fixtures();
  const f24 = fx.get('F24')!.data as ApprovalTokenRecord;
  const store = createInMemoryRankingStore();

  const chart = makeChartFixture('2027-02', 'AV02');
  const sha = computeChartTargetSha256(chart);
  const token: ApprovalTokenRecord = structuredClone(f24);
  token.payload.target_refs[0].sha256 = sha;
  const ctKey = makeVirtualCtKeyPair(token.payload.signature_key_ref);
  const tokenSig = signTokenWithVirtualCtKey(token, ctKey.signingPem);

  await store.savePrenotice({
    prenoticeId: 'pre-t13',
    cycleId: '2027-02',
    rankingKind: 'kpop',
    chartId: 'AV02',
    entityId: 'ent:virtual-group-a',
    reasonCode: 'article_low_value_mention',
    sentAt: '2027-02-01T09:00:00+09:00',
    replyStatus: 'none',
    replyCorrectionId: null,
  });

  // 인증 마크·상 요청 거부
  for (const badTag of ['certification_badge', 'verified_seal', 'award', 'trophy', 'best_award', 'endorsement_mark']) {
    assert.throws(() => assertNoCertificationOrAward(badTag), CertificationOrAwardForbiddenError);
    await assert.rejects(
      () =>
        generatePublicChartExportBundle({
          chart,
          token,
          signatureB64: tokenSig,
          publicKeys: ctKey.descriptor,
          nowIso: '2027-02-02T16:00:00+09:00',
          store,
          badgeOrAwardTag: badTag,
          policyOverride: true,
        }),
      CertificationOrAwardForbiddenError
    );
  }

  // 정상 공개 번들: 유료 고객 수 == 승인표 값, 고객명 없음, 스폰서는 차트 블록 밖 고정
  const result = await generatePublicChartExportBundle({
    chart,
    token,
    signatureB64: tokenSig,
    publicKeys: ctKey.descriptor,
    nowIso: '2027-02-02T16:00:00+09:00',
    store,
    sponsor: {
      sponsorLabel: '스폰서',
      sponsorName: '가상스폰서기업',
      disclosureText: '이 영역은 유료 스폰서이며 차트 측정·순위에 영향을 주지 않습니다.',
    },
    policyOverride: true,
  });

  assert.equal(result.bundle.payingCustomerCount, 1);
  assert.equal(result.bundle.sponsorBlock?.placement, 'outside_chart_block');
  assert.equal('sponsorBlock' in result.bundle.chartBlock, false);
  assert.equal('sponsorName' in result.bundle.chartBlock, false);
  const rawBundle = JSON.stringify(result.bundle);
  assert.equal(/customerNames|customer_list|customer_id/.test(rawBundle), false);
  const usedEv = validateOpsEventV11(result.approvalUsedEvent);
  assert.equal(usedEv.payload.event_type, 'approval.used');
  assert.equal(usedEv.payload.severity, 'info');
}

async function testKrT15ApprovalTokenFixturesF23ToF26() {
  const fx = loadV11Fixtures();
  const f23 = fx.get('F23')!;
  const f24 = fx.get('F24')!.data as ApprovalTokenRecord;
  const f25 = fx.get('F25')!.data as ApprovalTokenRecord;
  const f26 = fx.get('F26')!.data as ApprovalTokenRecord;

  // F24 스키마·역할 통과, 그러나 ADR-0046 미채택 기본 상태에서는 공개 파일 생성 잠금 유지
  assert.doesNotThrow(() => validateApprovalTokenV11(f24));
  const lockStore = createInMemoryRankingStore();
  const chart = makeChartFixture('2027-02', 'AV02');
  const sha = computeChartTargetSha256(chart);
  const lockToken: ApprovalTokenRecord = structuredClone(f24);
  lockToken.payload.target_refs[0].sha256 = sha;

  await assert.rejects(
    () =>
      generatePublicChartExportBundle({
        chart,
        token: lockToken,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: lockStore,
      }),
    RankingPolicyLockedError
  );

  // F25 (동일 승인자) / F26 (역할 불일치) 거부 + guardrail.violation
  const badStore = createInMemoryRankingStore();
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: f25,
        targetRef: f25.payload.target_refs[0].ref,
        targetSha256: f25.payload.target_refs[0].sha256,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: badStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'duplicate_approver_staff_ref'
  );
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: f26,
        targetRef: f26.payload.target_refs[0].ref,
        targetSha256: f26.payload.target_refs[0].sha256,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: badStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'invalid_approver_role'
  );

  // 대상 해시 불일치 거부 (서명은 정상 통과한 상태에서 해시 불일치 탐지)
  const ctKey = makeVirtualCtKeyPair(f24.payload.signature_key_ref);
  const f24Sig = signTokenWithVirtualCtKey(f24, ctKey.signingPem);
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: f24,
        signatureB64: f24Sig,
        publicKeys: ctKey.descriptor,
        targetRef: f24.payload.target_refs[0].ref,
        targetSha256: '0'.repeat(64),
        nowIso: '2027-02-02T16:00:00+09:00',
        store: badStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_target_hash_mismatch'
  );

  // F23: 1차 accept -> 2차 재사용 reject -> 3차 만료 reject
  const f23Store = createInMemoryRankingStore();
  const f23Token = f23.token!;
  const f23Sig = signTokenWithVirtualCtKey(f23Token, ctKey.signingPem);
  const targetSha = f23Token.payload.target_refs[0].sha256;
  const uses = f23.uses!;

  const use1 = await verifyAndConsumeApprovalToken({
    token: f23Token,
    signatureB64: f23Sig,
    publicKeys: ctKey.descriptor,
    targetRef: uses[0].target,
    targetSha256: targetSha,
    nowIso: uses[0].at,
    store: f23Store,
  });
  assert.equal(use1.approvalUsedEvent.payload.event_type, 'approval.used');

  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: f23Token,
        signatureB64: f23Sig,
        publicKeys: ctKey.descriptor,
        targetRef: uses[1].target,
        targetSha256: targetSha,
        nowIso: uses[1].at,
        store: f23Store,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_token_already_used'
  );

  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: f23Token,
        signatureB64: f23Sig,
        publicKeys: ctKey.descriptor,
        targetRef: uses[2].target,
        targetSha256: targetSha,
        nowIso: uses[2].at,
        store: f23Store,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_token_expired'
  );

  const openEvents = await f23Store.listOpenOpsEvents();
  assert.ok(openEvents.some((e) => e.record.payload.event_type === 'guardrail.violation'));
  assert.ok(openEvents.some((e) => e.record.payload.event_type === 'approval.used'));
}

async function testKrT21PublicBudgetPlaceConflictFlag() {
  const store = createInMemoryRankingStore();

  const flagYes = await markPublicBudgetMeasuredPlace(
    {
      placeId: 'ent:virtual-place-d',
      budgetYear: 2027,
      publicBudgetMeasured: true,
      sourceRef: 'gov-budget-2027-demo',
    },
    store
  );
  const syncYes = buildControlTowerPlaceRecord(flagYes);
  assert.equal(syncYes.public_budget_measured, true);
  assert.equal(syncYes.budget_year, 2027);
  assert.equal(syncYes.commercial_remediation_blocked, true);

  const flagNo = await markPublicBudgetMeasuredPlace(
    {
      placeId: 'ent:virtual-place-e',
      budgetYear: 2027,
      publicBudgetMeasured: false,
      sourceRef: 'private-contract-demo',
    },
    store
  );
  const syncNo = buildControlTowerPlaceRecord(flagNo);
  assert.equal(syncNo.public_budget_measured, false);
  assert.equal(syncNo.commercial_remediation_blocked, false);
}

async function testApiRouteGuardAgencyPortalAndStaticIsolation() {
  // 1) POST /api/ops/rankings/publish ADR-0046 미채택 시 403 잠금
  const fx = loadV11Fixtures();
  const f24 = fx.get('F24')!.data as ApprovalTokenRecord;
  const store = createInMemoryRankingStore();
  const chart = makeChartFixture('2027-02', 'AV02');

  const resLocked = await handleOpsRankingsPublishPost(
    new NextRequest('http://localhost/api/ops/rankings/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chart,
        token: f24,
        nowIso: '2027-02-02T16:00:00+09:00',
      }),
    }),
    { store, rolesOverride: ['ops_approver'] }
  );
  assert.equal(resLocked.status, 403);
  assert.equal(((await resLocked.json()) as { code?: string }).code, 'RANKING_OUTPUT_LOCKED_ADR0046');

  // 2) Route guard 검증
  assert.equal(authorize('/rankings/cycles/2027-02', { roles: ['ops_measure'] }).kind, 'allow');
  assert.equal(authorize('/rankings/cycles/2027-02', { roles: ['rater_independent'] }).kind, 'forbidden');
  assert.equal(authorize('/rankings/cycles/2027-02', { roles: ['gov_official'] }).kind, 'forbidden');
  assert.equal(authorize('/portal/rankings/agency', { roles: ['client_owner'] }).kind, 'allow');
  assert.equal(authorize('/portal/rankings/agency', { roles: ['gov_official'] }).kind, 'forbidden');
  assert.equal(authorize('/portal/rankings/agency', { roles: ['ops_measure'] }).kind, 'forbidden');
  assert.equal(policyFor('/rankings/agency-diagnostics'), null);
  assert.equal(policyFor('/rankings/corrections'), null);

  // 3) KR-S05 기획사 격리 + 로그인 전 건수만
  const preLogin = buildPreLoginAgencyErrorCounts({
    cycleId: '2027-02',
    locale: 'ko',
    errorTypeCounts: { fact_mismatch: 4, source_missing: 2 },
  });
  assert.equal('cases' in preLogin, false);
  assert.equal('rawText' in preLogin, false);
  assert.equal(preLogin.totalErrors, 6);

  assert.throws(
    () =>
      getAgencyPortalDiagnosis({
        actorAgencyId: 'org:virtual-agency-b',
        targetAgencyId: 'org:virtual-agency-a',
        cycleId: '2027-02',
        entityId: 'ent:virtual-group-a',
        entityType: 'group',
        isMinor: false,
        hasMinorMember: false,
        cases: [],
      }),
    AgencyAccessForbiddenError
  );

  assert.throws(
    () =>
      getAgencyPortalDiagnosis({
        actorAgencyId: 'org:virtual-agency-a',
        targetAgencyId: 'org:virtual-agency-a',
        cycleId: '2027-02',
        entityId: 'ent:virtual-minor-solo',
        entityType: 'solo',
        isMinor: true,
        hasMinorMember: false,
        cases: [],
      }),
    MinorIndividualRankingForbiddenError
  );

  // 4) 화면 배선 확인
  const s03Page = fs.readFileSync(path.resolve(ROOT, 'app/(admin)/rankings/cycles/[cycle]/page.tsx'), 'utf8');
  const s05PubPage = fs.readFileSync(path.resolve(ROOT, 'app/(public)/rankings/agency-diagnostics/page.tsx'), 'utf8');
  const corrPubPage = fs.readFileSync(path.resolve(ROOT, 'app/(public)/rankings/corrections/page.tsx'), 'utf8');
  assert.ok(s03Page.includes('OpsSubNav'), 'KR-S03 에 OpsSubNav 누락');
  assert.ok(s05PubPage.includes('JsonLd'), 'KR-S05 공개 페이지에 JsonLd 누락');
  assert.ok(corrPubPage.includes('JsonLd'), '공개 정정 페이지에 JsonLd 누락');

  // 5) 정적 범위 분리 & 일상어('재다' 금지) 전수 검사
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

  const krwp03Files = [
    'lib/kplacelab2/rankings',
    'app/api/ops/rankings',
    'app/(public)/rankings',
    'app/(admin)/rankings',
    'app/(org)/portal/rankings',
    'components/rankings',
    'supabase/migrations/20261222000004_k_ai_rankings_publication_and_corrections.sql',
  ]
    .map((p) => path.resolve(ROOT, p))
    .flatMap(collectFiles);

  assert.ok(krwp03Files.length >= 26, '검사 대상 KRWP03 파일이 있어야 합니다');

  for (const file of krwp03Files) {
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

async function testS36ControlTowerPublicKeyVerification() {
  const fx = loadV11Fixtures();
  const f24 = fx.get('F24')!.data as ApprovalTokenRecord;
  const f23 = fx.get('F23')!.token!;

  const activeKey = makeVirtualCtKeyPair('kms:ct-signing:demo');
  const wrongKey = makeVirtualCtKeyPair('kms:ct-signing:other');

  // 1) 관제 공개 키 응답(GET /api/approvals/public-key) 형식 파싱·검증
  const parsed = parseControlTowerPublicKeyDescriptor(activeKey.descriptor);
  assert.equal(parsed.algorithm, 'Ed25519');
  assert.equal(parsed.signature_key_ref, 'kms:ct-signing:demo');
  assert.throws(
    () =>
      parseControlTowerPublicKeyDescriptor({
        algorithm: 'RSA',
        signature_key_ref: 'kms:ct-signing:bad',
        public_key_pem: activeKey.descriptor.public_key_pem,
      }),
    ApprovalTokenError
  );
  assert.throws(
    () =>
      parseControlTowerPublicKeyDescriptor({
        algorithm: 'Ed25519',
        signature_key_ref: 'kms:ct-signing:bad',
        public_key_pem: activeKey.signingPem,
      }),
    ApprovalTokenError
  );

  // 2) 환경 변수 로더 (\n 이스케이프 포함) 검증 및 원복
  const prevRef = process.env.CT_SIGNING_KEY_REF;
  const prevPem = process.env.CT_SIGNING_PUBLIC_KEY_PEM;
  const prevMulti = process.env.CT_SIGNING_PUBLIC_KEYS_JSON;
  try {
    process.env.CT_SIGNING_KEY_REF = activeKey.descriptor.signature_key_ref;
    process.env.CT_SIGNING_PUBLIC_KEY_PEM = activeKey.descriptor.public_key_pem.replace(/\n/g, '\\n');
    delete process.env.CT_SIGNING_PUBLIC_KEYS_JSON;
    const envReg = loadControlTowerPublicKeyRegistryFromEnv();
    assert.equal(envReg.size, 1);
    assert.ok(envReg.has('kms:ct-signing:demo'));
    const envSig = signTokenWithVirtualCtKey(f24, activeKey.signingPem);
    const envRes = verifyControlTowerApprovalTokenSignature({ token: f24, signatureB64: envSig });
    assert.equal(envRes.ok, true);
  } finally {
    if (prevRef === undefined) delete process.env.CT_SIGNING_KEY_REF;
    else process.env.CT_SIGNING_KEY_REF = prevRef;
    if (prevPem === undefined) delete process.env.CT_SIGNING_PUBLIC_KEY_PEM;
    else process.env.CT_SIGNING_PUBLIC_KEY_PEM = prevPem;
    if (prevMulti === undefined) delete process.env.CT_SIGNING_PUBLIC_KEYS_JSON;
    else process.env.CT_SIGNING_PUBLIC_KEYS_JSON = prevMulti;
  }

  // 3) 서명 누락 / 공개 키 미설정 / 키 참조 불일치 / 변조 / 다른 키 서명 -> 전부 거부 + guardrail.violation
  const chart = makeChartFixture('2027-02', 'AV02');
  const sha = computeChartTargetSha256(chart);
  const token: ApprovalTokenRecord = structuredClone(f24);
  token.payload.target_refs[0].sha256 = sha;
  const validSig = signTokenWithVirtualCtKey(token, activeKey.signingPem);
  const wrongKeySig = signTokenWithVirtualCtKey(token, wrongKey.signingPem);

  const errStore = createInMemoryRankingStore();
  await errStore.savePrenotice({
    prenoticeId: 'pre-s36',
    cycleId: '2027-02',
    rankingKind: 'kpop',
    chartId: 'AV02',
    entityId: 'ent:virtual-group-a',
    reasonCode: 'article_low_value_mention',
    sentAt: '2027-02-01T09:00:00+09:00',
    replyStatus: 'none',
    replyCorrectionId: null,
  });

  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token,
        publicKeys: activeKey.descriptor,
        targetRef: token.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_signature_missing'
  );

  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token,
        signatureB64: validSig,
        publicKeys: new Map<string, string>(),
        targetRef: token.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) =>
      err instanceof ApprovalTokenError && err.violationCode === 'approval_public_key_not_configured'
  );

  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token,
        signatureB64: validSig,
        publicKeys: wrongKey.descriptor,
        targetRef: token.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) =>
      err instanceof ApprovalTokenError && err.violationCode === 'approval_signature_key_ref_unknown'
  );

  const tamperedToken: ApprovalTokenRecord = structuredClone(token);
  tamperedToken.payload.conditions.paying_customer_count = 99;
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: tamperedToken,
        signatureB64: validSig,
        publicKeys: activeKey.descriptor,
        targetRef: tamperedToken.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_signature_invalid'
  );

  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token,
        signatureB64: wrongKeySig,
        publicKeys: activeKey.descriptor,
        targetRef: token.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_signature_invalid'
  );

  // 4) 잘못된 target_system / decision_kind / 철회된 승인표 차단
  const f23Sig = signTokenWithVirtualCtKey(f23, activeKey.signingPem);
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: f23,
        signatureB64: f23Sig,
        publicKeys: activeKey.descriptor,
        expectedTargetSystem: 'kplacelab',
        expectedDecisionKind: 'publish_chart',
        targetRef: f23.payload.target_refs[0].ref,
        targetSha256: f23.payload.target_refs[0].sha256,
        nowIso: '2027-02-10T12:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_target_system_mismatch'
  );

  const wrongKindToken: ApprovalTokenRecord = structuredClone(token);
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token: wrongKindToken,
        signatureB64: validSig,
        publicKeys: activeKey.descriptor,
        expectedTargetSystem: 'kplacelab',
        expectedDecisionKind: 'pass_gate',
        targetRef: wrongKindToken.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: errStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_decision_kind_mismatch'
  );

  const revokedStore = createInMemoryRankingStore();
  await revokedStore.saveOpsEvent(
    validateOpsEventV11({
      record_id: 'ct-tok-rev-s36-01',
      contract_version: '1.1',
      producer: 'control-tower',
      correlation_id: token.correlation_id,
      scope_id: 'kplacelab',
      effective_at: '2027-02-02T15:30:00+09:00',
      recorded_at: '2027-02-02T15:30:00+09:00',
      payload: {
        event_type: 'approval.revoked',
        severity: 'info',
        subject_refs: [token.payload.token_id],
        message_code: 'approval_revoked',
        occurred_at: '2027-02-02T15:30:00+09:00',
        contains_personal_data: false,
      },
    }),
    'open'
  );
  await assert.rejects(
    () =>
      verifyAndConsumeApprovalToken({
        token,
        signatureB64: validSig,
        publicKeys: activeKey.descriptor,
        expectedTargetSystem: 'kplacelab',
        expectedDecisionKind: 'publish_chart',
        targetRef: token.payload.target_refs[0].ref,
        targetSha256: sha,
        nowIso: '2027-02-02T16:00:00+09:00',
        store: revokedStore,
      }),
    (err: unknown) => err instanceof ApprovalTokenError && err.violationCode === 'approval_token_revoked'
  );

  const violationCodes = new Set(
    (await errStore.listOpenOpsEvents())
      .filter((e) => e.record.payload.event_type === 'guardrail.violation' && e.record.payload.severity === 'block')
      .map((e) => e.record.payload.message_code)
  );
  for (const expectedCode of [
    'approval_signature_missing',
    'approval_public_key_not_configured',
    'approval_signature_key_ref_unknown',
    'approval_signature_invalid',
    'approval_target_system_mismatch',
    'approval_decision_kind_mismatch',
  ]) {
    assert.ok(violationCodes.has(expectedCode), `guardrail.violation(${expectedCode}) 누락`);
  }

  // 5) POST /api/ops/rankings/publish HTTP 경계 (x-ct-approval-signature 헤더 + policyOverride)
  const httpStore = createInMemoryRankingStore();
  await httpStore.savePrenotice({
    prenoticeId: 'pre-s36-http',
    cycleId: '2027-02',
    rankingKind: 'kpop',
    chartId: 'AV02',
    entityId: 'ent:virtual-group-a',
    reasonCode: 'article_low_value_mention',
    sentAt: '2027-02-01T09:00:00+09:00',
    replyStatus: 'none',
    replyCorrectionId: null,
  });

  const resMissingSig = await handleOpsRankingsPublishPost(
    new NextRequest('http://localhost/api/ops/rankings/publish', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        chart,
        token,
        nowIso: '2027-02-02T16:00:00+09:00',
      }),
    }),
    {
      store: httpStore,
      rolesOverride: ['ops_approver'],
      policyOverride: true,
      approvalPublicKeys: activeKey.descriptor,
    }
  );
  assert.equal(resMissingSig.status, 403);
  assert.equal(
    ((await resMissingSig.json()) as { violationCode?: string }).violationCode,
    'approval_signature_missing'
  );

  const resOk = await handleOpsRankingsPublishPost(
    new NextRequest('http://localhost/api/ops/rankings/publish', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-ct-approval-signature': validSig,
      },
      body: JSON.stringify({
        chart,
        token,
        nowIso: '2027-02-02T16:00:00+09:00',
      }),
    }),
    {
      store: httpStore,
      rolesOverride: ['ops_approver'],
      policyOverride: true,
      approvalPublicKeys: activeKey.descriptor,
    }
  );
  assert.equal(resOk.status, 201);
  const okBody = (await resOk.json()) as {
    ok: boolean;
    bundle: { approvalTokenId: string };
    approvalUsedEvent: { payload: { event_type: string } };
  };
  assert.equal(okBody.ok, true);
  assert.equal(okBody.bundle.approvalTokenId, token.payload.token_id);
  assert.equal(okBody.approvalUsedEvent.payload.event_type, 'approval.used');
}

async function main() {
  console.log('====================================================');
  console.log('  KRWP03 K-AI 순위 발표 장치 · 승인표 · 정정 시험');
  console.log('====================================================');

  const tests = [
    { name: 'KR-T09: 측정 역할 고객 조회 차단 · KR-S03 고객 명단 비노출', fn: testKrT09MeasurementRoleCannotReadCustomers },
    { name: 'KR-T10: 사전 통지 추리기 · 타 대상 비노출 · 누락 차단 · 회신 정정 접수', fn: testKrT10PrenoticeAndMissingBlock },
    { name: 'KR-T11: 정정 확정 · 옛 URL 전환 · 첫 3회 발표 2건 block 경보', fn: testKrT11CorrectionsAndEarlyCycleBlock },
    { name: 'KR-T13/T14: 유료 고객 수 일치 · 고객명 0건 · 스폰서 외부 고정 · 인증/상 금지', fn: testKrT13AndT14PayingCountSponsorAndNoAwards },
    { name: 'KR-T15: 승인표 F23~F26 대조 · 재사용/만료/역할/해시 차단 · ADR-0046 잠금', fn: testKrT15ApprovalTokenFixturesF23ToF26 },
    { name: 'S36: 관제 Ed25519 공개 키 서명 대조 · 키/서명/변조/철회 차단 · HTTP 경계', fn: testS36ControlTowerPublicKeyVerification },
    { name: 'KR-T21: 공공 예산 측정 장소 표시 및 관제 고침 제안 차단 기록', fn: testKrT21PublicBudgetPlaceConflictFlag },
    { name: 'API/RouteGuard/KR-S05/범위분리: 권한 · 기획사 격리 · 정적 분리', fn: testApiRouteGuardAgencyPortalAndStaticIsolation },
  ];

  for (const t of tests) {
    await t.fn();
    console.log(`✅ [PASS] ${t.name}`);
  }
  console.log('----------------------------------------------------');
  console.log(`결과: 총 ${tests.length}개 테스트 모두 통과 (공동 계약 1.1 F23~F26 사용)`);
}

main().catch((err) => {
  console.error('❌ [FAIL] KRWP03 시험 실패:', err);
  process.exit(1);
});
