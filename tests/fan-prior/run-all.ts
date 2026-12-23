// tests/fan-prior/run-all.ts
// fan-prior 시험 스위트 통합 러너 (FPWP01 + FPWP06)

import { spawnSync } from 'node:child_process';
import path from 'node:path';

const suites = [
  'tests/fan-prior/fpwp01.test.ts',
  'tests/fan-prior/fpwp06.test.ts',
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
