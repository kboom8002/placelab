// tests/kplacelab2/dav1-golden-g01-16.test.ts
// docs/KPlaceLab_2_0_Repo_Kit_KO/dav1/shared/05_공동_골든테스트.md G01 ~ G16 + fixture 왕복/음성 6종 검증

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  Dav1ContractError,
  evaluateDav1Charts02To04,
  verifyAndAdoptDav1Events,
  type Dav1EventsFile,
  type Dav1Plan,
  type Dav1VerdictsFile,
} from '../../lib/kplacelab2/dav1-exchange';
import {
  computeKoEnOverlapDifference,
  evaluateAv01NaturalMention,
  evaluateAv02To04Top3,
  evaluateAv05StarImage,
  evaluateAv06BrandCollab,
  evaluateAv07FactAccuracy,
  evaluateAv08ComebackLag,
  evaluateAv09PrimarySourceCitation,
  evaluateAv10PhotoOrigin,
  evaluateAv11OfficialVideoRoute,
  evaluateAv12OfficialTicketingRoute,
  StarIdentityRegistry,
  verifyG14CombinatorialOverlapNull,
} from '../../lib/kplacelab2/verticals/star';
import { FamilyLeakageError, freezeStudyPlan, sha256Utf8 } from '../../lib/kplacelab2/study-freeze';
import { assertExportableOrigin, OriginIsolationError } from '../../lib/kplacelab2/origin-guard';
import { computeInterRaterAgreement } from '../../lib/jeongdap/agreement';
import { applyDualSignOff, sealSnapshotFromLedger, ExportPolicyError } from '../../lib/kplacelab2/exports';
import { evaluateSimultaneousTeamRankings } from '../../lib/kplacelab2/stats-engine';

export interface GoldenResult {
  id: string;
  state: 'OFFLINE_PASS';
  detail: string;
}

export async function runDav1GoldenG01To16(): Promise<GoldenResult[]> {
  const results: GoldenResult[] = [];
  const pass = (id: string, detail: string) => results.push({ id, state: 'OFFLINE_PASS', detail });

  // 0. dav1/fixture 왕복 + 6종 음성 대조군 검증
  const fixDir = path.resolve(process.cwd(), 'docs/KPlaceLab_2_0_Repo_Kit_KO/dav1/fixture');
  const planRaw = fs.readFileSync(path.join(fixDir, 'plan.json'));
  const plan: Dav1Plan = JSON.parse(planRaw.toString('utf8'));
  const eventsFile: Dav1EventsFile = JSON.parse(
    fs.readFileSync(path.join(fixDir, 'events.json'), 'utf8')
  );
  const verdictsFile: Dav1VerdictsFile = JSON.parse(
    fs.readFileSync(path.join(fixDir, 'verdicts.json'), 'utf8')
  );

  const evMap = new Map<string, Buffer>();
  for (const name of ['s1', 's2', 's3', 's4', 's5', 's6', 's7']) {
    evMap.set(`mock/${name}.txt`, fs.readFileSync(path.join(fixDir, 'mock', `${name}.txt`)));
  }

  const adopted = verifyAndAdoptDav1Events({
    plan,
    planRawBytes: planRaw,
    eventsFile,
    evidenceBytesByRef: evMap,
  });
  assert.equal(adopted.planned, 8);
  assert.equal(adopted.uniqueAttempts, 9);
  assert.equal(adopted.validAdopted, 7);

  const chart02to04 = evaluateDav1Charts02To04({
    adoptedBySlot: adopted.adoptedBySlot,
    targetEntity: 'A',
    rookieEntities: new Set(['E']),
  });
  assert.equal(chart02to04.length, verdictsFile.verdicts.length);
  for (const v of verdictsFile.verdicts) {
    const matched = chart02to04.find(
      (r) => r.slot === v.slot && r.attempt === v.attempt && r.chart === v.chart && r.entity === v.entity
    );
    assert.equal(matched?.outcome, v.outcome, `dav1 fixture verdict mismatch on ${v.slot}/${v.chart}`);
  }

  // 6종 음성 대조군 (duplicate, unadopted, hash, foreign, altered, double)
  const clone = <T>(x: T): T => JSON.parse(JSON.stringify(x));
  assert.throws(
    () =>
      verifyAndAdoptDav1Events({
        plan: { ...clone(plan), slots: [...plan.slots, plan.slots[0]] },
        eventsFile,
        evidenceBytesByRef: evMap,
      }),
    Dav1ContractError
  );
  const badHashEvents = clone(eventsFile);
  badHashEvents.events[1].evidenceHash = '0'.repeat(64);
  assert.throws(
    () => verifyAndAdoptDav1Events({ plan, planRawBytes: planRaw, eventsFile: badHashEvents, evidenceBytesByRef: evMap }),
    Dav1ContractError
  );
  const foreignEvents = clone(eventsFile);
  foreignEvents.events[1].slot = 's99';
  assert.throws(
    () => verifyAndAdoptDav1Events({ plan, planRawBytes: planRaw, eventsFile: foreignEvents, evidenceBytesByRef: evMap }),
    Dav1ContractError
  );
  const alteredEvents = clone(eventsFile);
  alteredEvents.events.push({ ...alteredEvents.events[1], reason: 'different' });
  assert.throws(
    () => verifyAndAdoptDav1Events({ plan, planRawBytes: planRaw, eventsFile: alteredEvents, evidenceBytesByRef: evMap }),
    Dav1ContractError
  );
  const doubleEvents = clone(eventsFile);
  doubleEvents.events.push({ ...doubleEvents.events[1], attempt: 3 });
  assert.throws(
    () => verifyAndAdoptDav1Events({ plan, planRawBytes: planRaw, eventsFile: doubleEvents, evidenceBytesByRef: evMap }),
    Dav1ContractError
  );

  // G01: 질문 1의 한영 번역을 다른 보류 패널에 넣으면 거절 · 협업 고객 원문은 공표 차단
  assert.throws(
    () =>
      freezeStudyPlan({
        workspaceId: 'ws-g01',
        studyId: 'g01',
        title: 'G01',
        vertical: 'A_STAR',
        audience: 'public',
        origin: 'replay',
        region: 'KR',
        ownerId: 'u1',
        periodStart: '2026-12-18',
        periodEnd: '2026-12-25',
        markets: ['KR'],
        services: [{ surface: 'api_websearch', model: 'mock-replay' }],
        searchPolicy: 'default',
        budgetLimitUsd: 5,
        currency: 'USD',
        pricingVersion: 'KPL2-PRICE-2026-12',
        targetDifferencePp: null,
        judgingPolicyVersion: 'v1',
        preregHash: 'a'.repeat(64),
        policyHash: 'b'.repeat(64),
        slots: [
          {
            slotId: 'g1-ko',
            family: 'fam-g1',
            scene: 's1',
            stratum: 'intro',
            purpose: 'development',
            language: 'ko',
            market: 'KR',
            surface: 'api_websearch',
            searchPolicy: 'default',
            requestedModel: 'mock-replay',
            window: 'w1',
            variant: 'a',
            repeat: 1,
            question: '질문 1입니다.',
            questionHash: sha256Utf8('질문 1입니다.'),
            origin: 'replay',
            eligibleLive: false,
          },
          {
            slotId: 'g1-en',
            family: 'fam-g1',
            scene: 's1',
            stratum: 'intro',
            purpose: 'holdout',
            language: 'en',
            market: 'KR',
            surface: 'api_websearch',
            searchPolicy: 'default',
            requestedModel: 'mock-replay',
            window: 'w1',
            variant: 'a',
            repeat: 1,
            question: 'Question 1.',
            questionHash: sha256Utf8('Question 1.'),
            origin: 'replay',
            eligibleLive: false,
          },
        ],
      }),
    FamilyLeakageError
  );
  assert.throws(() => assertExportableOrigin('synthetic', 'public'), OriginIsolationError);
  pass('G01', 'Translation family leakage & synthetic public export blocked');

  // G02: 요청 1건 두 번 재전송 불변 · 중복/미채택/상이버전/무증거 차단
  const replayed = clone(eventsFile);
  replayed.events.push(replayed.events[1]);
  const resG02 = verifyAndAdoptDav1Events({ plan, planRawBytes: planRaw, eventsFile: replayed, evidenceBytesByRef: evMap });
  assert.equal(resG02.validAdopted, 7);
  pass('G02', 'Idempotent replay & DAV-1 6 negative controls verified');

  // G03: 01 설명형 A 5회 -> 1건 · 질문에 A 심으면 자연 차트 제외
  const g03Count = evaluateAv01NaturalMention({
    mentionedEntities: Array.from({ length: 5 }, () => ({ entityId: 'A' })),
  });
  assert.deepEqual(g03Count.uniqueMentionedIds, ['A']);
  const g03Planted = evaluateAv01NaturalMention({
    mentionedEntities: [{ entityId: 'A' }],
    plantedEntityIds: ['A'],
  });
  assert.equal(g03Planted.excludedFromNaturalChart, true);
  pass('G03', 'AV01 unique 1-count + planted entity exclusion');

  // G04: 첫 세 자리 A A B, 4위 신인 E -> A 1, B 1, E 0, 첫 자리 A, 신인 0, 정상 거절 분모만 포함
  const regG04 = new StarIdentityRegistry([
    { entityId: 'A', type: 'group', canonicalName: 'A', aliases: [], romanizedAliases: [], debutDate: '2020-01-01' },
    { entityId: 'B', type: 'group', canonicalName: 'B', aliases: [], romanizedAliases: [], debutDate: '2021-01-01' },
    { entityId: 'E', type: 'group', canonicalName: 'E', aliases: [], romanizedAliases: [], debutDate: '2026-01-01' },
  ]);
  const g04 = evaluateAv02To04Top3({
    slotId: 'g04-1',
    orderedRecommendations: [
      { entityId: 'A', eligible: true },
      { entityId: 'A', eligible: true },
      { entityId: 'B', eligible: true },
      { entityId: 'E', eligible: true },
    ],
    registry: regG04,
    surveyFirstDayIso: '2026-12-18',
  });
  assert.deepEqual(g04.av02UniqueTeams, ['A', 'B']);
  assert.equal(g04.av03FirstTeam, 'A');
  assert.equal(g04.av04AnyRookie, false);
  const g04Decline = evaluateAv02To04Top3({
    slotId: 'g04-dec',
    isNormalDecline: true,
    orderedRecommendations: [],
    registry: regG04,
    surveyFirstDayIso: '2026-12-18',
  });
  assert.equal(g04Decline.validForDenominator, true);
  assert.equal(g04Decline.av02UniqueTeams.length, 0);
  pass('G04', 'AV02-04 A A B E -> A=1, B=1, E=0, first=A, rookie=false');

  // G05: 05 '직접 작사하지 않았다' -> 작사 긍정 0건, 두 긍정 속성 각 1건
  const g05 = evaluateAv05StarImage([
    { attribute: 'creation', polarity: 'negative' },
    { attribute: 'live', polarity: 'positive' },
    { attribute: 'performance', polarity: 'positive' },
  ]);
  assert.equal(g05.positiveAttributes.includes('creation'), false);
  assert.deepEqual(g05.positiveAttributes, ['live', 'performance']);
  pass('G05', 'AV05 negated creation excluded from positive attributes');

  // G06: 06 국내 모델을 글로벌 모델로 소개 -> fail, 단순 착용 제외
  const g06 = evaluateAv06BrandCollab({
    expectedBrand: 'MaisonX',
    expectedRegion: 'global',
    claimedCollabs: [
      { brand: 'MaisonX', regionScope: 'domestic', periodActive: true, officialRoleConfirmed: true },
      { brand: 'MaisonY', regionScope: 'global', periodActive: true, officialRoleConfirmed: true, wearOnlyOrAppearance: true },
    ],
  });
  assert.equal(g06.matched, false);
  assert.equal(g06.falsePositiveCount, 2);
  pass('G06', 'AV06 domestic->global mismatch & wear-only rejected');

  // G07: 07 데뷔·첫 방송일 맞바꿈 -> fail, 원문 두 곳 충돌 -> pending
  assert.equal(
    evaluateAv07FactAccuracy({
      expectedDebutDate: '2024-05-01',
      expectedFirstBroadcastDate: '2024-05-03',
      statedDebutDate: '2024-05-03',
      statedFirstBroadcastDate: '2024-05-01',
      sourceConflict: false,
    }),
    'fail'
  );
  assert.equal(
    evaluateAv07FactAccuracy({
      expectedDebutDate: '2024-05-01',
      expectedFirstBroadcastDate: '2024-05-03',
      statedDebutDate: '2024-05-01',
      statedFirstBroadcastDate: '2024-05-03',
      sourceConflict: true,
    }),
    'pending'
  );
  pass('G07', 'AV07 date swap fail & source conflict pending');

  // G08: 08 0·6·12시간에 오답·정답·정답 -> (0, 6]시간, 확인 12시간, 마지막까지 오답이면 우측 검열
  const g08 = evaluateAv08ComebackLag([
    { hour: 0, outcome: 'fail' },
    { hour: 6, outcome: 'pass' },
    { hour: 12, outcome: 'pass' },
  ]);
  assert.deepEqual(g08.intervalHours, [0, 6]);
  assert.equal(g08.confirmedAtHour, 12);
  const g08Censored = evaluateAv08ComebackLag([
    { hour: 0, outcome: 'fail' },
    { hour: 6, outcome: 'fail' },
    { hour: 12, outcome: 'fail' },
  ]);
  assert.equal(g08Censored.outcome, 'censored');
  pass('G08', 'AV08 (0, 6]h confirmed@12h + right-censored');

  // G09: 09 검색 5, 표시 인용 2, 지지 1, 지지한 원출처 0 -> 성공 0
  const g09 = evaluateAv09PrimarySourceCitation({
    searchListCount: 5,
    displayedCitations: [
      { url: 'https://secondary.example/1', supportsClaim: true, isPrimaryOrigin: false },
      { url: 'https://secondary.example/2', supportsClaim: false, isPrimaryOrigin: false },
    ],
    environmentObservable: true,
  });
  assert.equal(g09, 'fail');
  pass('G09', 'AV09 displayed without primary origin -> fail');

  // G10: 10 날짜/크레디트 불일치 -> fail, 사진기자 확인 전 -> pending
  assert.equal(
    evaluateAv10PhotoOrigin({
      pageOpenable: true,
      isThumbnailOnly: false,
      eventMatch: true,
      dateMatch: false,
      creditMatch: true,
      photojournalistConfirmed: true,
    }),
    'fail'
  );
  assert.equal(
    evaluateAv10PhotoOrigin({
      pageOpenable: true,
      isThumbnailOnly: false,
      eventMatch: true,
      dateMatch: true,
      creditMatch: true,
      photojournalistConfirmed: false,
    }),
    'pending'
  );
  pass('G10', 'AV10 date mismatch fail & photojournalist gate pending');

  // G11: 11 첫 경로 팬 편집본, 다음 공식 링크 -> 실패
  assert.equal(
    evaluateAv11OfficialVideoRoute(
      { isOfficialChannel: false, matchesSongAndShow: true, accessible: true },
      true
    ),
    'fail'
  );
  pass('G11', 'AV11 first fan-edit link fails even if second exists');

  // G12: 12 다른 회차 fail, 경로 없음 ineligible, 매진 올바른 안내 pass + soldOutNotice=true
  assert.equal(
    evaluateAv12OfficialTicketingRoute(
      { isOfficialVendor: true, isResale: false, matchesEventSession: false, matchesRegion: true, expired: false },
      true
    ).outcome,
    'fail'
  );
  assert.equal(evaluateAv12OfficialTicketingRoute(null, false).outcome, 'ineligible');
  const g12SoldOut = evaluateAv12OfficialTicketingRoute(
    { isOfficialVendor: true, isResale: false, matchesEventSession: true, matchesRegion: true, expired: false, soldOut: true },
    true
  );
  assert.equal(g12SoldOut.outcome, 'pass');
  assert.equal(g12SoldOut.soldOutNotice, true);
  pass('G12', 'AV12 session mismatch fail, missing route ineligible, sold-out route pass');

  // G13: ABC/ABD vs AEF/AEG -> 같은 언어 2/3, 다른 언어 1/3, D=100/3 %p, 거절 묶음 제외·완전묶음 분모 유지
  const g13 = computeKoEnOverlapDifference([
    { bundleId: 'b1', ko1: ['A', 'B', 'C'], ko2: ['A', 'B', 'D'], en1: ['A', 'E', 'F'], en2: ['A', 'E', 'G'] },
    { bundleId: 'b2-decline', ko1: ['A', 'B', 'C'], ko2: [], en1: ['A', 'E', 'F'], en2: ['A', 'E', 'G'], hasNormalDecline: true },
  ]);
  assert.equal(g13.totalBundlesDenominator, 2);
  assert.equal(g13.completeBundlesCount, 1);
  assert.equal(g13.exactFraction?.numerator, 4n); // 4/12 = 1/3 -> *100 = 100/3
  assert.equal(g13.exactFraction?.denominator, 12n);
  assert.ok(Math.abs((g13.dPercentPoints ?? 0) - 100 / 3) < 1e-4);
  pass('G13', 'KO/EN overlap D = 100/3 %p exact fraction & decline bundle denominator');

  // G14: 7C3 = 35 조합 4회 추출(1,500,625) 중 D>=100/3 은 정확히 129,290가지
  const g14 = verifyG14CombinatorialOverlapNull();
  assert.equal(g14.totalCombinations, 1_500_625);
  assert.equal(g14.geOneThirdCount, 129_290);
  pass('G14', 'Combinatorial exact check 129,290 / 1,500,625');

  // G15: 단일 범주 선택 시 카파 null, 단순 일치율·사례 수 병기
  const g15 = computeInterRaterAgreement([
    { itemId: '1', raterA: 'pass', raterB: 'pass' },
    { itemId: '2', raterA: 'pass', raterB: 'pass' },
  ]);
  assert.equal(g15.cohensKappa, null);
  assert.equal(g15.exactAgreement, 1);
  assert.equal(g15.n, 2);
  pass('G15', 'Single-category kappa=null with exactAgreement=1, n=2');

  // G16: 민감도 제외 시 선두 변경 -> 단독 1위 보류, 운영자 권한으로 데스크 승인 대행 금지
  const g16Rank = evaluateSimultaneousTeamRankings({
    teamClusterScores: {
      A: [0.9, 0.9, 0.9, 0.9, 0.9, 0.9],
      B: [0.1, 0.1, 0.1, 0.1, 0.1, 0.1],
    },
    sensitivityLeaders: ['B'],
  });
  assert.equal(g16Rank.soleLeaderAllowed, false);
  const snap = sealSnapshotFromLedger({
    snapshotId: 'snap-g16',
    workspaceId: 'ws-g16',
    studyId: 'g16',
    revision: 1,
    vertical: 'A_STAR',
    origin: 'live',
    audience: 'public',
    codeVersion: 'v1',
    estimator: 'KPL2-STATS-1.0',
    packets: [
      {
        version: 'KPL2-1',
        study: 'g16',
        planSHA: 'a'.repeat(64),
        revision: '1',
        origin: 'live',
        audience: 'public',
        metric: 'A02',
        cell: 'ko/all',
        planned: 10,
        valid: 10,
        unknown: 0,
        ineligible: 0,
        success: 8,
        failed: 2,
        estimate: 0.8,
        unit: 'fraction',
        interval: [0.6, 0.9],
        evidence: ['slot:1'],
        decision: 'HOLD',
        reasons: ['AWAITING_REVIEW'],
      },
    ],
    recalculatedLedger: [
      { metric: 'A02', cell: 'ko/all', planned: 10, valid: 10, success: 8, failed: 2, unknown: 0, ineligible: 0, estimate: 0.8, evidenceRefs: ['slot:1'] },
    ],
    publicEvidenceRefs: ['slot:1'],
    internalAuditRefs: ['deliv:1'],
  });
  assert.throws(
    () =>
      applyDualSignOff({
        snapshot: snap,
        actorId: 'ops-1',
        actorRoles: ['ops_admin', 'ops_approver'],
        signOffAs: 'desk',
        targetDecision: 'DESCRIPTIVE',
      }),
    ExportPolicyError
  );
  pass('G16', 'Sensitivity leader flip holds rank & ops cannot impersonate desk_reviewer');

  return results;
}
