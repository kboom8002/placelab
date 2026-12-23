// tests/k-ai-rankings/run-all.ts
// K-AI 순위 시험 스위트 통합 러너 (KRWP01 + KRWP02)

import { spawnSync } from 'node:child_process';
import path from 'node:path';

const suites = [
  'tests/k-ai-rankings/krwp01.test.ts',
  'tests/k-ai-rankings/krwp02.test.ts',
  'tests/k-ai-rankings/krwp03.test.ts',
  'tests/k-ai-rankings/krwp04.test.ts',
  'tests/k-ai-rankings/krwp05.test.ts',
  'tests/k-ai-rankings/krwp06.test.ts',
];

const tsxCli = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');

for (const suite of suites) {
  const result = spawnSync(process.execPath, [tsxCli, suite], {
    stdio: 'inherit',
    env: process.env,
  });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}
