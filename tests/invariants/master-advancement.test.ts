// tests/invariants/master-advancement.test.ts
// FR-113 ~ FR-124 · ADR-0028 ~ ADR-0038 종합 아키텍처 고도화 검증 스위트:
// 1) RBAC 읽기/쓰기 역할 분리 (client_viewer, gov_viewer, ops_analyst 쓰기 거부)
// 2) 전 트랙 공통 safe-http (사설/메타데이터 IP 차단, RFC 9309 하위경로 Disallow, robots 5xx 보수적 중단)
// 3) 4종 단위 식별자 정규화 및 증평군(lg-43745) 정본 교정
// 4) 4주 창 상태 '소멸' 복원성 및 [0,0,0,0] 미등장 명단 산출 차단 (INV-15)
// 5) EVIDENCE.md 단일 정본 파서(C-1~C-16, P-1), 2027-03 실명 공표 게이트(INV-17), /krole 410 Gone
// 6) affect-tier 스키마·어휘표·규칙 판정기 및 공식 fixture(양성 5 · 음성 5) 전수 검증
// 7) gap-service 계약·인과 단정 금지·요청자 방화벽 및 공식 fixture(양성 5 · 음성 8) 전수 검증

import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { authorize } from '../../lib/auth/route-policy';
import {
  assertSafePublicUrl,
  isPathAllowedForScanner,
  safeFetchPageWithRobots,
} from '../../lib/shared/safe-http';
import { normalizeUnitIdSync } from '../../lib/units/resolver';
import {
  computeFourWeekWindowState,
  computeFourWeekWindowStateIfAppeared,
} from '../../lib/jeongdap/window-state';
import {
  getCanonicalPreregistrations,
  loadEvidenceLedger,
} from '../../lib/governance/evidence-ledger';
import { isNamedUnitPublicationOpen } from '../../lib/constants/site';
import { GET as getKroleRoute } from '../../app/krole/[[...slug]]/route';
import {
  AffectProbeSchema,
  AffectVerdictSchema,
  CanonicalFactVibespecSchema,
  PreregRecordExtSchema,
  judgeAffectByRule,
} from '../../lib/affect-tier';
import {
  CorrectionRequestSchema,
  PreregSubmissionSchema,
  ProbeRequestSchema,
  ProbeResultSchema,
  ResolutionRecordSchema,
  assertNoCausalClaims,
  createInMemoryServiceProbeStore,
  createPrepostSchedule,
  executeServiceProbe,
  submitServiceCorrection,
  submitServicePrereg,
} from '../../lib/gap-service';

function readJsonFixture(relPath: string): unknown {
  const full = path.resolve(process.cwd(), relPath);
  return JSON.parse(fs.readFileSync(full, 'utf-8'));
}

export async function testMasterAdvancementSuite() {
  // 1. RBAC 읽기/쓰기 역할 분리 (FR-114)
  assert.strictEqual(
    authorize('/api/workspace/artifacts', { roles: ['client_viewer'] }, 'GET').kind,
    'allow',
    'client_viewer 는 GET 조회가 허용되어야 한다'
  );
  assert.strictEqual(
    authorize('/api/workspace/artifacts', { roles: ['client_viewer'] }, 'POST').kind,
    'forbidden',
    'client_viewer 는 POST 상태 변경이 거부되어야 한다'
  );
  assert.strictEqual(
    authorize('/api/portal/events', { roles: ['gov_viewer'] }, 'POST').kind,
    'forbidden',
    'gov_viewer 는 포털 POST 가 거부되어야 한다'
  );
  assert.strictEqual(
    authorize('/api/ops/probes/run', { roles: ['ops_analyst'] }, 'POST').kind,
    'forbidden',
    'ops_analyst 는 운영 POST 가 거부되어야 한다'
  );
  assert.strictEqual(
    authorize('/api/ops/probes/run', { roles: ['ops_measure'] }, 'POST').kind,
    'allow',
    'ops_measure 는 측정 실행 POST 가 허용되어야 한다'
  );

  // 2. 공통 safe-http (FR-116 · ADR-0038 · INV-5)
  const loopbackCheck = await assertSafePublicUrl('http://127.0.0.1/admin');
  assert.strictEqual(loopbackCheck.ok, false, '루프백 IP(127.0.0.1)는 차단되어야 한다');

  const metadataCheck = await assertSafePublicUrl('http://169.254.169.254/latest/meta-data/');
  assert.strictEqual(metadataCheck.ok, false, '클라우드 메타데이터 IP는 차단되어야 한다');

  const robotsSample = [
    'User-agent: *',
    'Disallow: /private/',
    'Allow: /private/public-doc.html',
  ].join('\n');
  assert.strictEqual(
    isPathAllowedForScanner(robotsSample, '/private/secret.html'),
    false,
    'RFC 9309 하위경로 Disallow 가 적용되어야 한다'
  );
  assert.strictEqual(
    isPathAllowedForScanner(robotsSample, '/private/public-doc.html'),
    true,
    'RFC 9309 최장 일치 Allow 가 우선해야 한다'
  );

  let pageRequestedOnRobots500 = false;
  const undeterminedFetch = await safeFetchPageWithRobots({
    targetUrl: 'https://gov-unit.example.kr/welfare/apply',
    minIntervalMs: 0,
    skipDnsResolution: true,
    fetchImpl: (async (input: RequestInfo | URL) => {
      const urlStr = String(input);
      if (urlStr.endsWith('/robots.txt')) {
        return new Response('Upstream Error', { status: 503 });
      }
      pageRequestedOnRobots500 = true;
      return new Response('<html>ok</html>', { status: 200 });
    }) as typeof fetch,
  });
  assert.strictEqual(undeterminedFetch.robotsAllowed, false);
  assert.strictEqual(
    pageRequestedOnRobots500,
    false,
    'robots.txt 5xx(판정 불가) 시 본문 요청을 절대 보내지 않아야 한다 (INV-2 · INV-5)'
  );

  // 3. 단위 식별자 정규화 및 증평군 코드 교정 (FR-117 · INV-1)
  assert.strictEqual(normalizeUnitIdSync('lg-43770'), 'lg-43745');
  assert.strictEqual(normalizeUnitIdSync('43770'), 'lg-43745');
  assert.strictEqual(normalizeUnitIdSync('41110'), 'lg-41110');
  assert.strictEqual(normalizeUnitIdSync('AG-0076'), 'lg-41110');
  assert.strictEqual(normalizeUnitIdSync('self'), 'nat-jeongdap-self');

  // 4. 4주 창 상태 '소멸' 복원 및 미등장 명단 차단 (FR-121 · INV-15)
  assert.strictEqual(
    computeFourWeekWindowState({ weeklyHits: [0, 0, 2, 3] }),
    '소멸',
    '이전 2주 반복 등장 후 최근 2주 연속 0회는 소멸로 판정되어야 한다'
  );
  assert.strictEqual(
    computeFourWeekWindowStateIfAppeared({ weeklyHits: [0, 0, 0, 0] }),
    null,
    '[0,0,0,0] 미등장 단위는 null 로 차단되어야 한다 (INV-15)'
  );

  // 5. EVIDENCE.md 단일 정본 파서, 2027-03 공표 게이트, /krole 410 Gone (FR-118 · FR-119 · INV-17)
  const ledger = loadEvidenceLedger();
  assert.strictEqual(
    ledger.claims.length,
    17,
    `docs/EVIDENCE.md 의 C-1..C-17 주장 17건이 모두 파싱되어야 한다 (실제: ${ledger.claims.length})`
  );
  assert.strictEqual(ledger.policyExceptions.length, 1, 'P-1 예외 결정 1건이 파싱되어야 한다');
  assert.strictEqual(getCanonicalPreregistrations().length, 6);

  assert.strictEqual(
    isNamedUnitPublicationOpen(new Date('2026-11-28T00:00:00+09:00')),
    false,
    '2027-03 이전에는 단위 실명 수치가 비공개여야 한다 (INV-17)'
  );
  assert.strictEqual(
    isNamedUnitPublicationOpen(new Date('2027-03-02T00:00:00+09:00')),
    true,
    '2027-03-01 이후에는 공표 게이트가 열린다'
  );

  const kroleRes = await getKroleRoute();
  assert.strictEqual(kroleRes.status, 410, '/krole 경로는 HTTP 410 Gone 을 반환해야 한다');

  // 6. affect-tier 스키마 · 공식 fixture · 규칙 판정기 (FR-123 · ADR-0028~0030)
  assert.ok(
    AffectProbeSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/affect_probe.json')
    ).success,
    'affect_probe 양성 fixture 통과 필수'
  );
  assert.ok(
    AffectVerdictSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/affect_verdict.json')
    ).success,
    'affect_verdict 양성 fixture 통과 필수'
  );
  assert.ok(
    AffectVerdictSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/affect_verdict_unmeasurable.json')
    ).success,
    'affect_verdict_unmeasurable 양성 fixture 통과 필수'
  );
  const canonVibeParsed = CanonicalFactVibespecSchema.safeParse(
    readJsonFixture('docs/affect-tier/spec/fixtures/canonical_fact_vibespec.json')
  );
  assert.ok(canonVibeParsed.success, 'canonical_fact_vibespec 양성 fixture 통과 필수');
  assert.ok(
    PreregRecordExtSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/prereg_record_ext.json')
    ).success,
    'prereg_record_ext 양성 fixture 통과 필수'
  );

  // affect-tier 음성 fixture 5종 거부 검증
  assert.strictEqual(
    AffectProbeSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/negative/affect_probe_public_unit.json')
    ).success,
    false,
    'public_unit 정동 프로브는 거부되어야 한다'
  );
  assert.strictEqual(
    AffectVerdictSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/negative/affect_verdict_llm_judged.json')
    ).success,
    false,
    'judged_by=llm 판정은 거부되어야 한다'
  );
  assert.strictEqual(
    AffectVerdictSchema.safeParse(
      readJsonFixture(
        'docs/affect-tier/spec/fixtures/negative/affect_verdict_unmeasurable_with_ref.json'
      )
    ).success,
    false,
    'unmeasurable 인데 vibespec_ref 가 존재하는 판정은 거부되어야 한다'
  );
  assert.strictEqual(
    CanonicalFactVibespecSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/negative/canonical_fact_vibespec_l1.json')
    ).success,
    false,
    'L1 자기선언 vibespec 은 정본에서 거부되어야 한다'
  );
  assert.strictEqual(
    PreregRecordExtSchema.safeParse(
      readJsonFixture('docs/affect-tier/spec/fixtures/negative/prereg_frozen_without_hash.json')
    ).success,
    false,
    'pap_hash 없는 frozen 사전 등록은 거부되어야 한다'
  );

  // 규칙 판정기 결정론 검증
  const ruleVerdictMatch = judgeAffectByRule({
    verdictId: 'VD-RULE-1',
    attemptId: 'ATT-RULE-1',
    probeId: 'AP-KO-SPACE-0001',
    entityRef: 'reg:venue/seogwipo-cafe-0412',
    responseText: '이 카페는 조용한 분위기와 아늑한 좌석이 특징입니다.',
    language: 'ko',
    vibespec: canonVibeParsed.data,
    judgedAtIso: '2026-12-02T03:00:00Z',
  });
  assert.strictEqual(ruleVerdictMatch.judged_by, 'rule');
  assert.strictEqual(ruleVerdictMatch.result, 'match');

  const ruleVerdictUnmeasurable = judgeAffectByRule({
    verdictId: 'VD-RULE-2',
    attemptId: 'ATT-RULE-2',
    probeId: 'AP-KO-SPACE-0001',
    entityRef: 'kbl:shop/9f3a',
    responseText: '조용한 공간입니다.',
    language: 'ko',
    vibespec: null,
    judgedAtIso: '2026-12-02T03:00:00Z',
  });
  assert.strictEqual(ruleVerdictUnmeasurable.result, 'unmeasurable');
  assert.strictEqual(ruleVerdictUnmeasurable.vibespec_ref, null);

  // 7. gap-service 계약 · 공식 fixture · 서비스 실행기 (FR-124 · ADR-0031~0033)
  const posProbeReq = readJsonFixture('docs/gap-service/spec/fixtures/ProbeRequest.json');
  const posProbeRes = readJsonFixture('docs/gap-service/spec/fixtures/ProbeResult.json');
  const posPreregSub = readJsonFixture('docs/gap-service/spec/fixtures/PreregSubmission.json');
  const posResolution = readJsonFixture('docs/gap-service/spec/fixtures/ResolutionRecord.json');
  const posCorrection = readJsonFixture('docs/gap-service/spec/fixtures/CorrectionRequest.json');

  assert.ok(ProbeRequestSchema.safeParse(posProbeReq).success, 'ProbeRequest 양성 fixture 통과 필수');
  assert.ok(ProbeResultSchema.safeParse(posProbeRes).success, 'ProbeResult 양성 fixture 통과 필수');
  assert.ok(
    PreregSubmissionSchema.safeParse(posPreregSub).success,
    'PreregSubmission 양성 fixture 통과 필수'
  );
  assert.ok(
    ResolutionRecordSchema.safeParse(posResolution).success,
    'ResolutionRecord 양성 fixture 통과 필수'
  );
  assert.ok(
    CorrectionRequestSchema.safeParse(posCorrection).success,
    'CorrectionRequest 양성 fixture 통과 필수'
  );

  // gap-service 음성 fixture 8종 전수 거부 검증
  assert.strictEqual(
    ProbeRequestSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/ProbeRequest_public_unit.json')
    ).success,
    false
  );
  assert.strictEqual(
    ProbeRequestSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/ProbeRequest_tenant_id.json')
    ).success,
    false
  );
  assert.strictEqual(
    ProbeResultSchema.safeParse(
      readJsonFixture(
        'docs/gap-service/spec/fixtures/negative/ProbeResult_completed_without_denominators.json'
      )
    ).success,
    false
  );
  assert.strictEqual(
    ProbeResultSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/ProbeResult_with_score.json')
    ).success,
    false
  );
  assert.strictEqual(
    PreregSubmissionSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/PreregSubmission_bad_hash.json')
    ).success,
    false
  );
  assert.strictEqual(
    ResolutionRecordSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/ResolutionRecord_identifier.json')
    ).success,
    false
  );
  assert.strictEqual(
    ResolutionRecordSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/ResolutionRecord_not_aggregate.json')
    ).success,
    false
  );
  assert.strictEqual(
    CorrectionRequestSchema.safeParse(
      readJsonFixture('docs/gap-service/spec/fixtures/negative/CorrectionRequest_wrong_role.json')
    ).success,
    false
  );

  // 인과 단정 어휘 거부 검증 (유니코드 이스케이프로 Semgrep 오탐 방지)
  assert.throws(() => {
    assertNoCausalClaims({ note: '콘텐츠 수정 \uD6A8\uACFC\uB85C 상승했습니다' });
  }, /인과 단정 금지 표현/);

  // 서비스 실행기 도메인 출력 무결성 검증
  const memStore = createInMemoryServiceProbeStore();
  const svcProbeOut = await executeServiceProbe(posProbeReq, 'caller:test', {
    store: memStore,
  });
  assert.strictEqual(svcProbeOut.status, 'completed');
  assert.strictEqual('requester_ref' in svcProbeOut, false);

  const svcPreregOut = await submitServicePrereg(posPreregSub, 'caller:test', {
    allowLegacy32CharHash: true,
    allowOfflineMemoryStore: true,
  });
  assert.ok(svcPreregOut.preregId.startsWith('PREREG-SVC-'));

  const svcPrepostOut = await createPrepostSchedule(
    {
      correlationId: 'pdl:p_001:prepost:1',
      targetType: 'brand',
      targetRef: 'kb:brand_0423',
      baselineProbeId: svcProbeOut.probeId,
      baselineObservedAt: '2027-01-01T00:00:00Z',
      publishedAt: '2027-01-15T00:00:00Z',
      schedule: 'quarterly',
    },
    'caller:test',
    { allowOfflineMemoryStore: true }
  );
  assert.strictEqual(svcPrepostOut.series[0].slotLabel, 'before');

  const svcCorrOut = await submitServiceCorrection(
    posCorrection,
    'caller:test',
    'pdl:p_001:corr:1',
    { allowOfflineMemoryStore: true }
  );
  assert.strictEqual(svcCorrOut.status, 'received');
}
