// tests/kplacelab2/run-all.ts
// KPlaceLab 2.0 종합 검증 러너: baseline 회귀 + QA-01~46 + DAV-1 G01~16 + API/마이그레이션 + UI 계약

import { runBaselineRegressionTests } from './baseline-regression.test';
import { runAcceptanceQa01To46 } from './acceptance-qa01-46.test';
import { runDav1GoldenG01To16 } from './dav1-golden-g01-16.test';
import { runApiAndMigrationTests } from './api-and-migration.test';
import { runUiContractTests } from './ui-contract.test';

async function main() {
  console.log('====================================================');
  console.log('  KPlaceLab 2.0 종합 오프라인 검증 스위트 실행');
  console.log('====================================================');

  await runBaselineRegressionTests();
  console.log('✅ [PASS] baseline-regression (6건 RED 해소 + 예외 타입 검증)');

  const qaOutcomes = await runAcceptanceQa01To46();
  console.log(`✅ [PASS] acceptance QA-01~46 (${qaOutcomes.length}/46 OFFLINE_PASS)`);

  const gOutcomes = await runDav1GoldenG01To16();
  console.log(`✅ [PASS] DAV-1 G01~16 + fixture 왕복/음성6종 (${gOutcomes.length}/16 OFFLINE_PASS)`);

  await runApiAndMigrationTests();
  console.log('✅ [PASS] API (202/409/422/403/503) · RBAC · SQL 마이그레이션 검증');

  await runUiContractTests();
  console.log('✅ [PASS] UI 계약 (KO/EN/JA · 390/1440px · 키보드 · 시연/실측 분리)');

  console.log('----------------------------------------------------');
  console.log('🎉 KPlaceLab 2.0 전체 오프라인 검증 통과 (LIVE 항목은 BLOCKED 유지)');
}

main().catch((err) => {
  console.error('❌ [FAIL] KPlaceLab 2.0 검증 실패:', err);
  process.exit(1);
});
