// tests/invariants/storefront-meta-wiring.test.ts
// FR-144 · FR-145: 스토어프론트 메타 화면 배선 완결성, 금지어·과장 문구 0건, A원칙 방화벽 및 사이트맵 동기화 검증

import fs from 'fs';
import path from 'path';
import { FORBIDDEN_WORDS } from '../../lib/constants/measurement';
import { authorize } from '../../lib/auth/route-policy';

function assert(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

function readRel(relPath: string): string {
  return fs.readFileSync(path.join(process.cwd(), relPath), 'utf-8');
}

export async function testStorefrontMetaWiring() {
  // 1. 메타 화면 핵심 파일들에 FORBIDDEN_WORDS · 과장 문구 · "249곳" 합산 문자열이 없어야 함 (INV-1, INV-3, INV-12)
  const storefrontFiles = [
    'app/(public)/page.tsx',
    'components/home/RoleQuickRouter.tsx',
    'components/home/CommercialFirewallZone.tsx',
    'components/home/LegacyTechAccessCollapsible.tsx',
    'components/home/OpsCommandDock.tsx',
    'components/ui/Navbar.tsx',
    'components/ui/Footer.tsx',
    'components/ui/SystemSwitcherModal.tsx',
    'components/local-radar/LocalRadarPublicClient.tsx',
    'app/(public)/local-radar/page.tsx',
    'app/(public)/specs/gap-service/page.tsx',
  ];

  const extraExaggerations = ['세계 최초', '국내 유일', '독보적', '특허받은', '249곳'];

  for (const rel of storefrontFiles) {
    const src = readRel(rel);
    for (const w of FORBIDDEN_WORDS) {
      assert(!src.includes(w), `스토어프론트 금지어 위반: ${rel} 에 '${w}' 포함`);
    }
    for (const ex of extraExaggerations) {
      assert(!src.includes(ex), `스토어프론트 과장/합산 문자열 위반: ${rel} 에 '${ex}' 포함`);
    }
  }

  // 2. 기존 단절·고립 17대 핵심 라우트가 메타 화면 셸(홈·컴포넌트·Navbar·Footer·스위처)에서 모두 도달 가능해야 함
  const shellBundle = [
    'app/(public)/page.tsx',
    'components/home/RoleQuickRouter.tsx',
    'components/home/CommercialFirewallZone.tsx',
    'components/home/LegacyTechAccessCollapsible.tsx',
    'components/home/OpsCommandDock.tsx',
    'components/ui/Navbar.tsx',
    'components/ui/Footer.tsx',
    'components/ui/SystemSwitcherModal.tsx',
  ]
    .map(readRel)
    .join('\n');

  const requiredRoutes = [
    '/studio',
    '/reports',
    '/crew',
    '/login',
    '/dashboard/reports',
    '/portal',
    '/workspace',
    '/local-radar',
    '/kbrandlab/local',
    '/kbrandlab',
    '/kbrandlab/v2',
    '/specs/gap-service',
    '/ops',
    '/ops/maps',
    '/ops/service-probes',
    '/measure',
    '/reviewer/adjudication',
  ];

  for (const route of requiredRoutes) {
    assert(
      shellBundle.includes(`"${route}"`) || shellBundle.includes(`'${route}'`),
      `스토어프론트 메타 화면에 필수 라우트 연결이 누락되었습니다: ${route}`
    );
  }

  // 3. 기존 결함 수정 검증: /kbrandlab 내 /krole/ 죽은 링크 제거 및 /join 내 /crew 연결
  const kbrandlabSrc = readRel('app/(org)/kbrandlab/page.tsx');
  assert(!kbrandlabSrc.includes('/krole/'), '폐기된 /krole/ (410 Gone) 링크가 app/(org)/kbrandlab/page.tsx 에 잔존합니다');

  const joinSrc = readRel('app/(public)/join/page.tsx');
  assert(joinSrc.includes('href="/crew"'), 'app/(public)/join/page.tsx 에 /crew 시민 확인단 링크가 없습니다');

  const studioSrc = readRel('app/(public)/studio/page.tsx');
  assert(
    studioSrc.includes('href="/local-radar"'),
    'app/(public)/studio/page.tsx 에 /local-radar 공개 체험 링크가 없습니다'
  );

  // 3-1. 10대 OPS 전용 콘솔 모두 OpsSubNav 통합 서브 내비게이션을 포함해야 함 (FR-145)
  const opsConsoleFiles = [
    'app/(admin)/ops/page.tsx',
    'app/(admin)/ops/maps/page.tsx',
    'app/(admin)/ops/service-probes/page.tsx',
    'app/(admin)/admin/reports/page.tsx',
    'app/(admin)/admin/promotions/page.tsx',
    'app/(admin)/review/page.tsx',
    'app/(admin)/correction-mgmt/page.tsx',
    'app/(admin)/scans/page.tsx',
    'app/(public)/measure/page.tsx',
    'app/(public)/reviewer/adjudication/page.tsx',
  ];
  for (const rel of opsConsoleFiles) {
    const src = readRel(rel);
    assert(src.includes('OpsSubNav'), `${rel} 에 OpsSubNav 공통 내비게이션이 누락되었습니다`);
  }

  // 4. 신규 공개 페이지 JSON-LD 및 sitemap.ts 동기화 확인 (AGENTS.md §7)
  const localRadarPage = readRel('app/(public)/local-radar/page.tsx');
  const gapSpecPage = readRel('app/(public)/specs/gap-service/page.tsx');
  assert(localRadarPage.includes('JsonLd'), '/local-radar 공개 페이지에 JsonLd 가 누락되었습니다');
  assert(gapSpecPage.includes('JsonLd'), '/specs/gap-service 공개 페이지에 JsonLd 가 누락되었습니다');

  const sitemapSrc = readRel('app/sitemap.ts');
  for (const p of ['/dashboard/reports', '/local-radar', '/specs/gap-service']) {
    assert(sitemapSrc.includes(`'${p}'`), `app/sitemap.ts 에 '${p}' 경로가 누락되었습니다`);
  }

  // 5. 로컬레이다 접근 정책 & A원칙 방화벽 유지 검증 (Q1-A · INV-17)
  assert(
    authorize('/kbrandlab/local', { roles: ['client_owner'] }).kind === 'allow',
    'CLIENT_ROLES 계정이 /kbrandlab/local 에 접근할 수 있어야 합니다'
  );
  assert(
    authorize('/api/kbrandlab/local/scan', { roles: ['client_viewer'] }, 'GET').kind === 'allow',
    'client_viewer 계정이 /api/kbrandlab/local/scan GET 조회가 가능해야 합니다'
  );
  assert(
    authorize('/api/kbrandlab/local/scan', { roles: ['client_viewer'] }, 'POST').kind === 'forbidden',
    'client_viewer 계정은 /api/kbrandlab/local/scan POST 가 거부되어야 합니다'
  );
  assert(
    authorize('/kbrandlab/local', { roles: ['gov_official'] }).kind === 'forbidden',
    'A원칙 방화벽 위반: GOV_ROLES 계정이 /kbrandlab/local 에 접근했습니다 (INV-17)'
  );
  assert(
    authorize('/api/kbrandlab/local/scan', { roles: ['gov_official'] }, 'GET').kind === 'forbidden',
    'A원칙 방화벽 위반: GOV_ROLES 계정이 /api/kbrandlab/local/scan 에 접근했습니다 (INV-17)'
  );

  // 6. /workspace UI ↔ 백엔드 실API 3종 배선 및 결제 비참조 불변식 검증 (MAPS-INV-05, ARAY-INV-08)
  const workspaceSrc = readRel('app/(org)/workspace/page.tsx');
  for (const requiredToken of [
    '/api/workspace/overview',
    '/api/workspace/signals',
    '/api/workspace/artifacts',
    'append_fact_revision',
    'generate_p2',
    'generate_p4',
    'mark_deployed',
    'verify_deployment',
  ]) {
    assert(
      workspaceSrc.includes(requiredToken),
      `app/(org)/workspace/page.tsx 에 실API 배선('${requiredToken}')이 누락되었습니다`
    );
  }
  assert(
    !workspaceSrc.includes('lib/maps/billing') && !workspaceSrc.includes('maps_billing'),
    'MAPS-INV-05 / ARAY-INV-08 위반: workspace 페이지가 결제 모듈/테이블을 참조합니다'
  );
}
