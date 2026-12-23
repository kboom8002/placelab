// tests/kplacelab2/ui-contract.test.ts
// 03_OPERATIONS.md UI 계약(KO/EN/JA i18n, 390px/1440px 반응형, 키보드 ARIA, P01 시연/실측 격리) 검증

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { UI_I18N } from '../../lib/kplacelab2/ui-i18n';
import { GET as getLocalScan } from '../../app/api/kbrandlab/local/scan/route';

export async function runUiContractTests() {
  // 1. KO / EN / JA 3개 언어 사전 완결성 검증
  for (const lang of ['ko', 'en', 'ja'] as const) {
    const dict = UI_I18N[lang];
    assert.ok(dict.appTitle.length > 5);
    assert.equal(Object.keys(dict.tabs).length, 8, `${lang} 8개 탭 라벨 필수`);
    assert.ok(dict.notices.sessionExpired.length > 10);
    assert.ok(dict.notices.medicalPrivateOnly.length > 10);
    assert.ok(dict.notices.holdWarning.length > 10);
  }

  // 2. 워크벤치 컴포넌트의 키보드 내비게이션·반응형·URL 동기화 검증
  const wbPath = path.resolve(process.cwd(), 'components/kplacelab2/KPlaceLab2Workbench.tsx');
  const wbSrc = fs.readFileSync(wbPath, 'utf8');
  assert.ok(wbSrc.includes('role="tablist"'));
  assert.ok(wbSrc.includes('role="tabpanel"'));
  assert.ok(wbSrc.includes('ArrowRight') && wbSrc.includes('ArrowLeft'));
  assert.ok(wbSrc.includes('overflow-x-auto'), '390px 모바일 가로 스크롤 안전 장치 필수');
  assert.ok(wbSrc.includes('useSearchParams') && wbSrc.includes('router.replace'));

  // 3. P01: LocalRadar live API 호출 시 고정 날짜('2026-10-17')와 가상 오류 미혼입 검증
  const liveScanRes = await getLocalScan(
    new NextRequest('http://localhost:3000/api/kbrandlab/local/scan?cohortId=SEOGWIPO_STAY')
  );
  assert.equal(liveScanRes.status, 200);
  const liveJson = await liveScanRes.json();
  assert.equal(liveJson.measuredOn, null, '실측 0건일 때 고정 측정일(2026-10-17)을 반환하면 안 됩니다');
  assert.equal(liveJson.dataOrigin, 'unmeasured');
  assert.equal(liveJson.exportAllowed, false);

  const demoScanRes = await getLocalScan(
    new NextRequest('http://localhost:3000/api/kbrandlab/local/scan?cohortId=SEOGWIPO_STAY&mode=demo')
  );
  assert.equal(demoScanRes.status, 200);
  const demoJson = await demoScanRes.json();
  assert.equal(demoJson.dataOrigin, 'synthetic');
  assert.equal(demoJson.exportAllowed, false);

  // 4. measurement/page.tsx 에 setTimeout 가짜 완료와 클린보틀 실측 혼입이 없는지 검증
  const measSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'app/(org)/kbrandlab/measurement/page.tsx'),
    'utf8'
  );
  assert.equal(measSrc.includes('setTimeout'), false);
  assert.ok(measSrc.includes('synthetic_demo'));
}
