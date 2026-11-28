// tests/invariants/answerray-signals.test.ts
// ADR-0034 ~ 0036 · FR-107 ~ 112: AnswerRay 페이지 신호(ARAY-INV-01 ~ 09) 종합 불변식 검증 스위트 (G-A1 ~ G-A5)

import fs from 'fs';
import path from 'path';
import { SCANNER_UA } from '../../lib/constants/scanner';
import {
  buildMapsWorkspaceSnapshot,
  MAPS_SEED_OBSERVATIONS,
  type MapsJudgment,
} from '../../lib/maps/core';
import { isBlockedIpAddress } from '../../lib/maps/signals/address-guard';
import {
  ArtifactValidationError,
  evaluateDeploymentVerification,
  generateP2RobotsArtifact,
  generateP4FactsArtifact,
  validateAndHashP4Html,
  type ArtifactLedgerFact,
} from '../../lib/maps/signals/artifacts';
import {
  ARAY_LENS1_METHOD_VERSION,
  CauseSignalTri,
  Diagnosis,
  FactResult,
  PageSignal,
} from '../../lib/maps/signals/contract';
import {
  checkAndIncrementDailyHostLimit,
  collectPageSignalWithLens1,
  executeStudioFreeCheck,
  Lens1PreCollectError,
  resetFreeCheckRequesterLimits,
  resetLens1HostDailyCounters,
  type Lens1FetchFn,
} from '../../lib/maps/signals/fetcher';
import { assemblePageSignal } from '../../lib/maps/signals/lens1';
import { buildProofLinkFromVerifiedSignals } from '../../lib/maps/signals/proof-link';
import { isAllowed, parseRobots } from '../../lib/maps/signals/robots';
import {
  diagnoseFromCauseSignalTri,
  toCauseSignal,
} from '../../lib/maps/signals/to-cause-signal';

const ROOT = process.cwd();
const SPEC_DIR = path.join(ROOT, 'docs/answerray/spec');

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function deepEqual(a: unknown, b: unknown): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function walkTsFiles(dir: string, out: string[] = []): string[] {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkTsFiles(full, out);
    } else if (/\.(ts|tsx|js|mjs)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function makeMockResponse(
  status: number,
  body: string,
  headers: Record<string, string> = {
    'content-type': 'text/html; charset=utf-8',
  }
) {
  const lower = Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v])
  );
  const buf = Buffer.from(body, 'utf8');
  return {
    status,
    headers: {
      get(name: string) {
        return lower[name.toLowerCase()] ?? null;
      },
    },
    async arrayBuffer() {
      return buf.buffer.slice(
        buf.byteOffset,
        buf.byteOffset + buf.byteLength
      );
    },
  };
}

export async function testAnswerRaySignals() {
  // =========================================================================
  // 1. 스키마 반례 15건 — Zod 계약이 전수 거절해야 한다 (G-A1)
  // =========================================================================
  const negDir = path.join(SPEC_DIR, 'fixtures/negative');
  const negFiles = fs
    .readdirSync(negDir)
    .filter((f) => f.endsWith('.json'))
    .sort();

  assert(
    negFiles.length === 15,
    `반례 픽스처 수는 15건이어야 합니다 (실제: ${negFiles.length})`
  );

  const schemaMap = {
    PageSignal,
    FactResult,
    CauseSignalTri,
    Diagnosis,
  } as const;

  for (const file of negFiles) {
    const prefix = file.split('_')[0] as keyof typeof schemaMap;
    const schema = schemaMap[prefix];
    assert(schema, `알 수 없는 반례 스키마 접두사: ${file}`);
    const payload = JSON.parse(
      fs.readFileSync(path.join(negDir, file), 'utf-8')
    );
    const parsed = schema.safeParse(payload);
    assert(
      !parsed.success,
      `반례 ${file} 가 거절되지 않고 통과했습니다 (ARAY-INV 위반)`
    );
  }

  // =========================================================================
  // 2. 사례 11건 — page_signal · fact_results · cause_signal · diagnosis 완전 일치 (G-A2 · G-A3)
  // =========================================================================
  const casesDir = path.join(SPEC_DIR, 'fixtures/cases');
  const caseDirs = fs
    .readdirSync(casesDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  assert(
    caseDirs.length === 11,
    `긍정 사례 수는 11건이어야 합니다 (실제: ${caseDirs.length})`
  );

  for (const dirName of caseDirs) {
    const dirFull = path.join(casesDir, dirName);
    const caseInput = JSON.parse(
      fs.readFileSync(path.join(dirFull, 'case.json'), 'utf-8')
    );
    const htmlInput = fs.existsSync(path.join(dirFull, 'input.html'))
      ? fs.readFileSync(path.join(dirFull, 'input.html'), 'utf-8')
      : '';
    const robotsInput = fs.existsSync(path.join(dirFull, 'robots.txt'))
      ? fs.readFileSync(path.join(dirFull, 'robots.txt'), 'utf-8')
      : null;
    const expected = JSON.parse(
      fs.readFileSync(path.join(dirFull, 'expected.json'), 'utf-8')
    );

    const actual = assemblePageSignal({
      targetUrl: caseInput.target_url,
      collectedAt: caseInput.collected_at,
      robotsStatus: caseInput.robots_status ?? null,
      robotsText: robotsInput,
      httpStatus: caseInput.http_status ?? null,
      fetchError: caseInput.fetch_error ?? null,
      htmlBody: htmlInput,
      xRobotsTag: caseInput.x_robots_tag ?? null,
      facts: caseInput.facts ?? [],
    });

    assert(
      deepEqual(actual.pageSignal, expected.page_signal),
      `사례 ${dirName} 의 page_signal 불일치:\n실제: ${JSON.stringify(actual.pageSignal)}\n기대: ${JSON.stringify(expected.page_signal)}`
    );
    assert(
      deepEqual(actual.factResults, expected.fact_results),
      `사례 ${dirName} 의 fact_results 불일치:\n실제: ${JSON.stringify(actual.factResults)}\n기대: ${JSON.stringify(expected.fact_results)}`
    );

    const causeTri = toCauseSignal(
      actual.pageSignal,
      actual.factResults,
      caseInput.observed_capture ?? 'unknown'
    );
    assert(
      deepEqual(causeTri, expected.cause_signal),
      `사례 ${dirName} 의 cause_signal 불일치:\n실제: ${JSON.stringify(causeTri)}\n기대: ${JSON.stringify(expected.cause_signal)}`
    );

    const { summary: diagSummary } = diagnoseFromCauseSignalTri(
      causeTri,
      caseInput.sample_verdict
    );
    assert(
      deepEqual(diagSummary, expected.diagnosis),
      `사례 ${dirName} 의 diagnosis 불일치:\n실제: ${JSON.stringify(diagSummary)}\n기대: ${JSON.stringify(expected.diagnosis)}`
    );
  }

  // 시드 경로 간극 작업이 diagnosisBasis === 'seed' 로 표시되는지 확인 (G-A3)
  const seedSnap = buildMapsWorkspaceSnapshot('ten-seoulmiso');
  assert(
    seedSnap.gapTasks.length > 0 &&
      seedSnap.gapTasks.every((t) => t.diagnosisBasis === 'seed'),
    '시드 스냅샷의 간극 작업에는 diagnosisBasis = seed 가 표시되어야 합니다 (G-A3)'
  );

  // =========================================================================
  // 3. robots.txt 해석 사례 10건 및 사전 거절 사례(gov_domain) 검증 (G-A2)
  // =========================================================================
  const robotsCases = JSON.parse(
    fs.readFileSync(path.join(SPEC_DIR, 'fixtures/robots/cases.json'), 'utf-8')
  ) as Array<{
    name: string;
    robots_txt: string;
    checks: Array<{ ua: string; path: string; allowed: boolean }>;
  }>;
  assert(robotsCases.length === 10, 'robots 사례 수는 10건이어야 합니다');

  for (const rc of robotsCases) {
    const { groups } = parseRobots(rc.robots_txt);
    for (const chk of rc.checks) {
      const got = isAllowed(groups, chk.ua, chk.path);
      assert(
        got === chk.allowed,
        `robots 사례 ${rc.name} (${chk.ua} ${chk.path}) 실패: 기대 ${chk.allowed}, 실제 ${got}`
      );
    }
  }

  const govCase = JSON.parse(
    fs.readFileSync(
      path.join(SPEC_DIR, 'fixtures/negative_cases/gov_domain/case.json'),
      'utf-8'
    )
  );
  let govRejected = false;
  try {
    assemblePageSignal({
      targetUrl: govCase.target_url,
      collectedAt: govCase.collected_at,
      robotsStatus: govCase.robots_status,
      httpStatus: govCase.http_status,
    });
  } catch (err) {
    govRejected = String(err).includes(govCase.expect_error);
  }
  assert(
    govRejected,
    'gov_domain 사전 거절 사례가 BLOCKED_PUBLIC_DOMAIN_SUFFIX 로 걸리지 않았습니다'
  );

  // =========================================================================
  // 4. 수집기 I/O 요청 0건 5대 게이트 & SCANNER_UA & 호스트 상한 검증 (G-A2)
  // =========================================================================
  const publicLookup = async () => [
    { address: '93.184.216.34', family: 4 as const },
  ];

  resetLens1HostDailyCounters();
  let reqCount = 0;
  const countingFetch: Lens1FetchFn = async () => {
    reqCount += 1;
    return makeMockResponse(200, '');
  };

  let caughtCode = '';
  try {
    await collectPageSignalWithLens1({
      eligibilityStatus: 'approved',
      allowedDomains: ['seogwipo.go.kr'],
      targetUrl: 'https://www.seogwipo.go.kr/fee',
      fetchImpl: countingFetch,
      lookupImpl: publicLookup,
      minIntervalMs: 0,
    });
  } catch (e) {
    if (e instanceof Lens1PreCollectError) caughtCode = e.code;
  }
  assert(
    caughtCode === 'BLOCKED_PUBLIC_DOMAIN_SUFFIX' && reqCount === 0,
    `정부 도메인 거절 실패 (code=${caughtCode}, reqCount=${reqCount})`
  );

  caughtCode = '';
  try {
    await collectPageSignalWithLens1({
      eligibilityStatus: 'approved',
      allowedDomains: ['sagye-farm.example'],
      targetUrl: 'https://competitor-farm.example/fee',
      fetchImpl: countingFetch,
      lookupImpl: publicLookup,
      minIntervalMs: 0,
    });
  } catch (e) {
    if (e instanceof Lens1PreCollectError) caughtCode = e.code;
  }
  assert(
    caughtCode === 'BLOCKED_HOST_NOT_REGISTERED' && reqCount === 0,
    `미등록 호스트 거절 실패 (code=${caughtCode}, reqCount=${reqCount})`
  );

  assert(isBlockedIpAddress('127.0.0.1') === true, '127.0.0.1 차단 실패');
  assert(
    isBlockedIpAddress('169.254.169.254') === true,
    '메타데이터 IP 차단 실패'
  );
  assert(isBlockedIpAddress('::1') === true, '::1 차단 실패');
  assert(
    isBlockedIpAddress('::ffff:10.0.0.5') === true,
    'IPv4-mapped IPv6 차단 실패'
  );
  assert(isBlockedIpAddress('93.184.216.34') === false, '공인 IP 오차단');

  const privateIpOut = await collectPageSignalWithLens1({
    eligibilityStatus: 'approved',
    allowedDomains: ['sagye-farm.example'],
    targetUrl: 'https://sagye-farm.example/fee',
    fetchImpl: countingFetch,
    lookupImpl: async () => [{ address: '192.168.0.10', family: 4 }],
    minIntervalMs: 0,
  });
  assert(
    privateIpOut.pageSignal.fetch_error === 'blocked_address' && reqCount === 0,
    `사설 IP 요청 0건 차단 실패 (reqCount=${reqCount})`
  );

  const badPortOut = await collectPageSignalWithLens1({
    eligibilityStatus: 'approved',
    allowedDomains: ['sagye-farm.example'],
    targetUrl: 'https://sagye-farm.example:8080/fee',
    fetchImpl: countingFetch,
    lookupImpl: publicLookup,
    minIntervalMs: 0,
  });
  assert(
    badPortOut.pageSignal.fetch_error === 'blocked_address' && reqCount === 0,
    `비허용 포트 요청 0건 차단 실패 (reqCount=${reqCount})`
  );

  resetLens1HostDailyCounters();
  const redirectUrlsRequested: string[] = [];
  const redirectUas: string[] = [];
  const externalRedirectOut = await collectPageSignalWithLens1({
    eligibilityStatus: 'approved',
    allowedDomains: ['sagye-farm.example'],
    targetUrl: 'https://sagye-farm.example/fee',
    lookupImpl: publicLookup,
    minIntervalMs: 0,
    fetchImpl: async (url, init) => {
      redirectUrlsRequested.push(url);
      redirectUas.push(init.headers['User-Agent']);
      if (url.endsWith('/robots.txt')) {
        return makeMockResponse(200, 'User-agent: *\nAllow: /\n', {
          'content-type': 'text/plain',
        });
      }
      return makeMockResponse(302, '', {
        location: 'https://external-unregistered.example/phish',
      });
    },
  });
  assert(
    externalRedirectOut.pageSignal.fetch_error === 'blocked_address' &&
      !redirectUrlsRequested.some((u) => u.includes('external-unregistered')),
    '등록 도메인 밖 리다이렉트가 차단되지 않았습니다'
  );
  assert(
    redirectUas.every((ua) => ua === SCANNER_UA),
    '모든 요청의 User-Agent 가 SCANNER_UA 와 일치하지 않습니다'
  );

  resetLens1HostDailyCounters();
  let bodyRequestsOnDisallow = 0;
  const selfDisallowedOut = await collectPageSignalWithLens1({
    eligibilityStatus: 'approved',
    allowedDomains: ['sagye-farm.example'],
    targetUrl: 'https://sagye-farm.example/fee',
    lookupImpl: publicLookup,
    minIntervalMs: 0,
    fetchImpl: async (url, init) => {
      assert(init.headers['User-Agent'] === SCANNER_UA, 'SCANNER_UA 불일치');
      if (url.endsWith('/robots.txt')) {
        return makeMockResponse(200, 'User-agent: *\nDisallow: /\n', {
          'content-type': 'text/plain',
        });
      }
      bodyRequestsOnDisallow += 1;
      return makeMockResponse(200, '<html><body>비밀</body></html>');
    },
  });
  assert(
    bodyRequestsOnDisallow === 0 &&
      selfDisallowedOut.pageSignal.fetch_error === 'robots_disallowed_self' &&
      selfDisallowedOut.pageSignal.http_status === null,
    `우리 수집기 거부 시 본문 요청이 발생했습니다 (${bodyRequestsOnDisallow}건)`
  );

  resetLens1HostDailyCounters();
  let bodyRequestsOnRobots5xx = 0;
  const robots5xxOut = await collectPageSignalWithLens1({
    eligibilityStatus: 'approved',
    allowedDomains: ['sagye-farm.example'],
    targetUrl: 'https://sagye-farm.example/fee',
    lookupImpl: publicLookup,
    minIntervalMs: 0,
    fetchImpl: async (url) => {
      if (url.endsWith('/robots.txt')) {
        return makeMockResponse(503, 'Service Unavailable', {
          'content-type': 'text/plain',
        });
      }
      bodyRequestsOnRobots5xx += 1;
      return makeMockResponse(200, '<html><body>본문</body></html>');
    },
  });
  assert(
    bodyRequestsOnRobots5xx === 0 &&
      robots5xxOut.pageSignal.fetch_error === 'robots_undetermined' &&
      robots5xxOut.pageSignal.robots_undetermined_reason === 'robots_5xx',
    `robots 5xx 판정 불가 시 본문 요청이 발생했습니다 (${bodyRequestsOnRobots5xx}건)`
  );

  resetLens1HostDailyCounters();
  for (let i = 0; i < 60; i++) {
    assert(
      checkAndIncrementDailyHostLimit(
        'cap-test.example',
        '2026-11-28T00:00:00Z'
      ) === true,
      `60회 미만(${i})에서 상한 차단됨`
    );
  }
  assert(
    checkAndIncrementDailyHostLimit(
      'cap-test.example',
      '2026-11-28T00:00:00Z'
    ) === false,
    '호스트 일 60회 상한 초과 요청이 차단되지 않았습니다'
  );
  resetLens1HostDailyCounters();

  // =========================================================================
  // 5. 처방 실행물 통과 1건 · 반례 2건 · 미확인 치환 · 고위험 제외 · 재수집 확인 2경로 (G-A4)
  // =========================================================================
  const artDir = path.join(SPEC_DIR, 'fixtures/artifacts');
  const fixtureLedger = JSON.parse(
    fs.readFileSync(path.join(artDir, 'ledger.json'), 'utf-8')
  ) as ArtifactLedgerFact[];
  const expectedP4Ok = fs.readFileSync(
    path.join(artDir, 'p4_ok.html'),
    'utf-8'
  );

  // (a) ledger.json 으로 만든 P4 실행물이 p4_ok.html 과 같은 값을 담고 검증 통과
  const generatedP4 = generateP4FactsArtifact({
    entityName: '[가상] 사계귤밭 체험농장',
    facts: fixtureLedger,
    copyLintOptions: { isFictionalSample: true },
  });
  const normalizeArtifactForCompare = (rawHtml: string) => {
    const lf = rawHtml.replace(/\r\n/g, '\n').trim();
    const scriptRe = /<script type="application\/ld\+json">([\s\S]*?)<\/script>/;
    const m = scriptRe.exec(lf);
    assert(m, 'JSON-LD 스크립트 블록이 없습니다');
    return {
      skeleton: lf.replace(scriptRe, '<script type="application/ld+json"></script>'),
      jsonLd: JSON.parse(m[1]),
    };
  };
  const normActualP4 = normalizeArtifactForCompare(generatedP4.content);
  const normExpectedP4 = normalizeArtifactForCompare(expectedP4Ok);
  assert(
    normActualP4.skeleton === normExpectedP4.skeleton &&
      deepEqual(normActualP4.jsonLd, normExpectedP4.jsonLd),
    `생성된 P4 실행물이 p4_ok.html 과 일치하지 않습니다:\n${generatedP4.content}`
  );
  assert(
    generatedP4.content.includes('[확인 필요: 운영 시간]'),
    'unreviewed 정본은 [확인 필요: 항목명] 으로 치환되어야 합니다'
  );

  // (b) 반례 실행물 2건(정본 밖 숫자, 미확인 정본 값 사용) 거절
  for (const badFile of [
    'p4_number_not_in_ledger.html',
    'p4_unreviewed_value_used.html',
  ]) {
    const badHtml = fs.readFileSync(
      path.join(artDir, 'negative', badFile),
      'utf-8'
    );
    let rejected = false;
    try {
      validateAndHashP4Html({
        html: badHtml,
        ledgerFacts: fixtureLedger,
        copyLintOptions: { isFictionalSample: true },
      });
    } catch (e) {
      if (
        e instanceof ArtifactValidationError &&
        e.code === 'NUMBERS_OUTSIDE_LEDGER'
      ) {
        rejected = true;
      }
    }
    assert(rejected, `반례 실행물 ${badFile} 이 거절되지 않았습니다 (G-A4)`);
  }

  // (c) 화면 글과 JSON-LD 값이 다를 때 거절
  const mismatchedHtml = expectedP4Ok.replace(
    '"18,000원입니다.',
    '"15,000원입니다.'
  );
  let mismatchCaught = false;
  try {
    validateAndHashP4Html({
      html: mismatchedHtml,
      ledgerFacts: [
        ...fixtureLedger,
        {
          fact_version_id: 'fv-old',
          prop_key: 'prop-old',
          label_ko: '이전',
          value_raw: '15,000원',
          valid_from: '2026-11-01',
          confirmed_at: '2026-11-20',
          confirm_level: 'doc_verified',
        },
      ],
      copyLintOptions: { isFictionalSample: true },
    });
  } catch (e) {
    if (e instanceof ArtifactValidationError) mismatchCaught = true;
  }
  assert(
    mismatchCaught,
    '화면 글과 JSON-LD 값이 다른 실행물이 거절되지 않았습니다 (G-A4)'
  );

  // (d) riskWeight >= 4 속성 자동 제외 확인
  const highRiskP4 = generateP4FactsArtifact({
    entityName: '[가상] 병원',
    facts: [
      {
        fact_version_id: 'fv-med-1',
        prop_key: 'prop-high-risk',
        label_ko: '응급 야간 수술 가능 여부',
        value_raw: '미운영',
        valid_from: '2026-11-01',
        confirmed_at: '2026-11-20',
        confirm_level: 'owner_signed',
        risk_weight: 4.5,
      },
    ],
    copyLintOptions: { isFictionalSample: false },
  });
  assert(
    highRiskP4.excludedHighRiskProps.includes('prop-high-risk') &&
      !highRiskP4.content.includes('응급 야간 수술 가능 여부'),
    'riskWeight >= 4 속성이 P4 자동 실행물에서 제외되지 않았습니다 (G-A4)'
  );

  // (e) P2 실행물 생성 및 lint 통과
  const p2Art = generateP2RobotsArtifact({
    host: 'sagye-farm.example',
    currentRobotsTxt:
      'User-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: GPTBot\nDisallow: /\n',
    robotsSearchIndexVerdict: 'blocked_selective',
    sitemapUrl: 'https://sagye-farm.example/sitemap.xml',
    hasCapturedOverrideNote: true,
  });
  assert(
    p2Art.isAuxiliary === true &&
      p2Art.content.includes('Allow: /') &&
      p2Art.content.includes('User-agent: GPTBot\nDisallow: /'),
    'P2 실행물이 검색 수집기만 개방하고 학습용 수집기 설정을 보존해야 합니다'
  );

  // (f) 재수집 배포 확인 두 경로(채워지는 경로 / 채워지지 않는 경로) 검증
  const okCaseExpected = JSON.parse(
    fs.readFileSync(
      path.join(casesDir, 'ok_ssr_table/expected.json'),
      'utf-8'
    )
  );
  const imgCaseExpected = JSON.parse(
    fs.readFileSync(
      path.join(casesDir, 'image_price_poster/expected.json'),
      'utf-8'
    )
  );

  const verifiedYes = evaluateDeploymentVerification({
    actionType: 'html_table_refactor',
    baselineMethodVersion: ARAY_LENS1_METHOD_VERSION,
    recollectedSignal: okCaseExpected.page_signal,
    recollectedFacts: okCaseExpected.fact_results,
    targetFactVersionIds: ['fv-fee-v2'],
  });
  assert(
    verifiedYes.verified === true &&
      verifiedYes.verifiedCrawlAt === okCaseExpected.page_signal.collected_at,
    '재수집에서 in_raw_text = yes 일 때 verifiedCrawlAt 이 채워져야 합니다 (G-A4)'
  );

  const verifiedNo = evaluateDeploymentVerification({
    actionType: 'html_table_refactor',
    baselineMethodVersion: ARAY_LENS1_METHOD_VERSION,
    recollectedSignal: imgCaseExpected.page_signal,
    recollectedFacts: imgCaseExpected.fact_results,
    targetFactVersionIds: ['fv-fee-v2'],
  });
  assert(
    verifiedNo.verified === false && verifiedNo.verifiedCrawlAt === null,
    '재수집에서 in_raw_text = no 일 때 verifiedCrawlAt 은 비어 있어야 합니다 (G-A4)'
  );

  // =========================================================================
  // 6. C-14 등록 · 사전 등록 · Proof 연결 · 무료 점검 렌즈 1 게이트 (G-A5)
  // =========================================================================
  const evidenceDoc = fs.readFileSync(
    path.join(ROOT, 'docs/EVIDENCE.md'),
    'utf-8'
  );
  assert(
    evidenceDoc.includes('### C-14 (ARAY-H1–H3)') &&
      evidenceDoc.includes('**미검증**'),
    'docs/EVIDENCE.md 에 C-14 가 미검증으로 등록되어 있어야 합니다 (G-A5)'
  );
  assert(
    fs.existsSync(path.join(ROOT, 'docs/answerray/PREREGISTRATION_C14.md')),
    'C-14 사전 등록 문서가 존재해야 합니다 (G-A5)'
  );

  // 무료 점검: 적격성 탈락 시 요청 0건, 통과 시 요청자 도메인의 PageSignal 만 반환
  resetFreeCheckRequesterLimits();
  resetLens1HostDailyCounters();
  let freeCheckFetches = 0;

  const rejectedGovFreeCheck = await executeStudioFreeCheck({
    orgName: '수원시청',
    orgType: 'local_gov_blocked',
    domain: 'suwon.go.kr',
    requesterIp: '203.0.113.10',
    lookupImpl: publicLookup,
    minIntervalMs: 0,
    fetchImpl: async () => {
      freeCheckFetches += 1;
      return makeMockResponse(200, '');
    },
  });
  assert(
    rejectedGovFreeCheck.httpStatus === 403 && freeCheckFetches === 0,
    `무료 점검 적격성 탈락 시 외부 요청이 0건이어야 합니다 (실제: ${freeCheckFetches})`
  );

  const approvedFreeCheck = await executeStudioFreeCheck({
    orgName: '사계귤밭 체험농장',
    orgType: 'smb',
    domain: 'sagye-farm.example',
    requesterIp: '203.0.113.11',
    nowIso: '2026-11-28T05:00:00Z',
    lookupImpl: publicLookup,
    minIntervalMs: 0,
    fetchImpl: async (url) => {
      freeCheckFetches += 1;
      if (url.endsWith('/robots.txt')) {
        return makeMockResponse(200, 'User-agent: *\nAllow: /\n', {
          'content-type': 'text/plain',
        });
      }
      return makeMockResponse(
        200,
        '<!doctype html><html><head><title>사계귤밭</title></head><body><p>감귤 체험 안내 페이지입니다.</p></body></html>'
      );
    },
  });
  assert(
    approvedFreeCheck.httpStatus === 200 &&
      'signal' in approvedFreeCheck.body &&
      approvedFreeCheck.body.signal.host === 'sagye-farm.example',
    '무료 점검 통과 시 요청자 도메인의 PageSignal 이 반환되어야 합니다'
  );
  const freeCheckBodyKeys = Object.keys(approvedFreeCheck.body);
  for (const forbiddenRespKey of [
    'preview',
    'sampleJudgments',
    'topGapTasks',
    'permalink',
    'shareUrl',
    'reportId',
    'diagnosisStage',
    'total_score',
    'score',
  ]) {
    assert(
      !freeCheckBodyKeys.includes(forbiddenRespKey),
      `무료 점검 응답에 금지된 키(${forbiddenRespKey})가 포함되어 있습니다 (G-A5)`
    );
  }

  // Proof 연결: 대조군 부재 시 exploratory_no_control 및 신호/답변 문단 분리
  const sampleJudgments: MapsJudgment[] = [
    {
      judgmentId: 'j-pre-1',
      observationId: MAPS_SEED_OBSERVATIONS[0].observationId,
      targetEntityId: 'ent-1',
      propKey: 'prop-only',
      asOfFactVersionId: 'fv-1',
      verdict: 'outdated',
      lagDays: 5,
      confusedWithEntityId: null,
      citationClass: 'none',
      harmScore: 1,
      limitViolation: false,
      judgeType: 'rule',
      judgeId: 'rule',
      rationale: '구버전',
      supersedesJudgmentId: null,
      judgedAt: '2026-11-01T00:00:00Z',
    },
  ];
  const samplePostJudgments: MapsJudgment[] = [
    {
      ...sampleJudgments[0],
      judgmentId: 'j-post-1',
      verdict: 'correct',
      lagDays: null,
      citationClass: 'official',
      judgedAt: '2026-11-28T00:00:00Z',
    },
  ];

  const proofNoControl = buildProofLinkFromVerifiedSignals({
    entityId: 'ent-1',
    allPropKeys: ['prop-only'],
    gapTasks: [{ gapTaskId: 'gap-1', propKey: 'prop-only' }],
    interventions: [
      {
        interventionId: 'int-1',
        tenantId: 'ten-1',
        gapTaskId: 'gap-1',
        actionType: 'html_table_refactor',
        targetUrl: 'https://sagye-farm.example/fee',
        artifactHash: 'abc',
        deployedAt: '2026-11-10T00:00:00Z',
        verifiedCrawlAt: '2026-11-11T00:00:00Z',
        elapsedMinutes: 20,
        estimatedCostKrw: 0,
        notes: '',
        createdBy: 'owner',
      },
    ],
    preJudgments: sampleJudgments,
    postJudgments: samplePostJudgments,
    methodVersion: ARAY_LENS1_METHOD_VERSION,
  });

  assert(
    proofNoControl.effectResult.status === 'exploratory_no_control' &&
      proofNoControl.effectResult.effectClaimAllowed === false &&
      proofNoControl.signalChangeParagraphKo !==
        proofNoControl.answerChangeParagraphKo,
    '대조군이 없으면 exploratory_no_control 이어야 하며 신호 문단과 답변 문단이 분리되어야 합니다 (G-A5)'
  );

  // =========================================================================
  // 7. 금지 키·금지어 및 데이터 방화벽(Semgrep 8대 규칙 동등 검사)
  // =========================================================================
  const banned = JSON.parse(
    fs.readFileSync(path.join(SPEC_DIR, 'policy/banned_terms.json'), 'utf-8')
  ) as {
    repo_forbidden: string[];
    maps_extra: string[];
    answerray_extra: string[];
    service_names_masked: string[];
    forbidden_keys: string[];
  };
  const uiCopy = JSON.parse(
    fs.readFileSync(path.join(SPEC_DIR, 'copy/ui_copy.ko.json'), 'utf-8')
  ) as Record<string, string>;

  const allCopyForbidden = [
    ...banned.repo_forbidden,
    ...banned.maps_extra,
    ...banned.answerray_extra,
    ...banned.service_names_masked,
  ];
  for (const [k, v] of Object.entries(uiCopy)) {
    for (const bad of allCopyForbidden) {
      assert(
        !v.includes(bad),
        `ui_copy.ko.json[${k}] 에 금지어 '${bad}' 가 포함되어 있습니다`
      );
    }
  }

  const signalsDir = path.join(ROOT, 'lib/maps/signals');
  const signalAndApiFiles = [
    ...walkTsFiles(signalsDir),
    ...walkTsFiles(path.join(ROOT, 'app/api/workspace/signals')),
    ...walkTsFiles(path.join(ROOT, 'app/api/workspace/artifacts')),
    ...walkTsFiles(path.join(ROOT, 'app/api/ops-maps/signals')),
    ...walkTsFiles(path.join(ROOT, 'app/api/studio/free-check')),
  ];

  for (const file of signalAndApiFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf-8');

    assert(
      !/from\s+['"](playwright|playwright-core|puppeteer|puppeteer-core|selenium-webdriver)['"]/.test(
        src
      ),
      `ARAY-INV-04 위반 (${rel}): 헤드리스 브라우저 의존 참조`
    );
    assert(
      !/from\s+['"][^'"]*maps\/billing/.test(src) &&
        !src.includes('maps_billing_'),
      `ARAY-INV-08 위반 (${rel}): 결제 모듈/테이블 참조`
    );
    assert(
      !/from\s+['"][^'"]*lib\/kbrandlab/.test(src) &&
        !src.includes('kbl_local_'),
      `ADR-0025 위반 (${rel}): 로컬레이다 모듈/테이블 참조`
    );
    assert(
      !src.includes(".from('units')") &&
        !src.includes(".from('probe_") &&
        !src.includes(".from('observe_"),
      `ADR-0025 위반 (${rel}): 공익 트랙 테이블 참조`
    );
    assert(
      !/['"]User-Agent['"]\s*:\s*['"`]/.test(src),
      `ARAY-INV-04 위반 (${rel}): User-Agent 리터럴 금지 (SCANNER_UA 상수만 사용)`
    );
    assert(
      !/\b(total_?[sS]core|overall_?[sS]core|composite_?[sS]core|grade|ranking|rank)\b\s*[:=?]/.test(
        src
      ),
      `ARAY-INV-01 위반 (${rel}): 합산·서열 키/식별자 발견`
    );
    assert(
      !/\b(body_text|bodyText|raw_html|rawHtml|raw_markdown|rawMarkdown)\b\s*:/.test(
        src
      ),
      `ARAY-INV-02 위반 (${rel}): 페이지 본문 저장/반환 키 발견`
    );
    assert(
      !/\b(lead_?[eE]scalated|bsw_?[lL]ead|sales_?[lL]ead)\b/.test(src),
      `ARAY-INV-08 위반 (${rel}): 영업 리드 승격 식별자 발견`
    );
  }

  const indexContent = fs.readFileSync(
    path.join(signalsDir, 'index.ts'),
    'utf-8'
  );
  assert(
    !indexContent.includes('./repository') &&
      !indexContent.includes('./fetcher') &&
      !indexContent.includes('./address-guard'),
    '번들 경계 위반: lib/maps/signals/index.ts 는 서버 I/O 모듈을 재내보내면 안 됩니다'
  );

  const coreFiles = walkTsFiles(path.join(ROOT, 'lib/maps/core'));
  for (const file of coreFiles) {
    const rel = path.relative(ROOT, file).replace(/\\/g, '/');
    const src = fs.readFileSync(file, 'utf-8');
    assert(
      !/from\s+['"][^'"]*maps\/signals/.test(src) &&
        !src.includes('maps/signals'),
      `방화벽 위반 (${rel}): MAPS 코어가 signals 계층을 역참조합니다`
    );
  }
}
