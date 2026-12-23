// lib/auth/route-policy.ts
// 보호 경로 정책 (순수 함수). middleware.ts 와 tests/invariants/route-guard.test.ts 가 함께 쓴다.
//
// 출처: docs/IMPLEMENTATION-PLAN-jeongdap-note.md §7.3(앱 분리), §13(API 인증), FR-114 (읽기/쓰기 역할 분리)
// 경로는 라우트 그룹 `(admin)` `(org)` 를 뺀 실제 URL 이다.
// 새 관리자·조직용 라우트를 만들면 반드시 여기에 추가한다 (테스트가 누락을 잡는다).

import {
  CLIENT_ROLES,
  GOV_ROLES,
  LAB_ROLES,
  OPS_ROLES,
  REVIEW_AND_DESK_ROLES,
  hasAnyRole,
  type AppRole,
} from './roles';

export const OPS_WRITE_ROLES = [
  'ops_admin',
  'ops_editor',
  'ops_measure',
  'ops_approver',
] as const satisfies readonly AppRole[];

export const GOV_WRITE_ROLES = [
  'gov_admin',
  'gov_official',
  'gov_editor',
] as const satisfies readonly AppRole[];

export const CLIENT_WRITE_ROLES = [
  'client_owner',
  'client_editor',
] as const satisfies readonly AppRole[];

export const LAB_WRITE_ROLES = [...LAB_ROLES] as const satisfies readonly AppRole[];

export interface RoutePolicy {
  /** 'prefix': 경로와 그 하위 전부. 'exact': 정확히 그 경로만 */
  match: 'prefix' | 'exact';
  path: string;
  /** 조회(GET/HEAD/OPTIONS) 허용 역할 */
  roles: readonly AppRole[];
  /** 상태 변경(POST/PUT/PATCH/DELETE) 허용 역할. 생략 시 roles 와 동일 */
  writeRoles?: readonly AppRole[];
  kind: 'api' | 'page';
}

export const ROUTE_POLICIES: readonly RoutePolicy[] = [
  // ── API: 운영 전용 ──
  { match: 'prefix', path: '/api/admin', roles: OPS_ROLES, writeRoles: OPS_WRITE_ROLES, kind: 'api' },
  { match: 'prefix', path: '/api/ops', roles: OPS_ROLES, writeRoles: OPS_WRITE_ROLES, kind: 'api' },
  { match: 'prefix', path: '/api/aeo', roles: OPS_ROLES, writeRoles: OPS_WRITE_ROLES, kind: 'api' },
  { match: 'prefix', path: '/api/measure', roles: OPS_ROLES, writeRoles: OPS_WRITE_ROLES, kind: 'api' },
  { match: 'prefix', path: '/api/ops-maps', roles: OPS_ROLES, writeRoles: OPS_WRITE_ROLES, kind: 'api' },
  {
    match: 'prefix',
    path: '/api/portal',
    roles: [...GOV_ROLES, ...OPS_ROLES],
    writeRoles: [...GOV_WRITE_ROLES, ...OPS_WRITE_ROLES],
    kind: 'api',
  },
  {
    match: 'prefix',
    path: '/api/kbrandlab/v2',
    roles: [...LAB_ROLES, ...OPS_ROLES, ...CLIENT_ROLES, ...REVIEW_AND_DESK_ROLES],
    writeRoles: [...LAB_WRITE_ROLES, ...OPS_WRITE_ROLES, ...CLIENT_WRITE_ROLES, ...REVIEW_AND_DESK_ROLES],
    kind: 'api',
  },
  {
    match: 'prefix',
    path: '/api/kbrandlab/local',
    roles: [...CLIENT_ROLES, ...LAB_ROLES, 'ops_admin'],
    writeRoles: [...CLIENT_WRITE_ROLES, ...LAB_WRITE_ROLES, 'ops_admin'],
    kind: 'api',
  },
  {
    match: 'prefix',
    path: '/api/kbrandlab',
    roles: [...LAB_ROLES, 'ops_admin'],
    writeRoles: [...LAB_WRITE_ROLES, 'ops_admin'],
    kind: 'api',
  },
  {
    match: 'prefix',
    path: '/api/workspace',
    roles: [...CLIENT_ROLES, ...LAB_ROLES, ...OPS_ROLES],
    writeRoles: [...CLIENT_WRITE_ROLES, ...LAB_WRITE_ROLES, ...OPS_WRITE_ROLES],
    kind: 'api',
  },

  // ── 페이지: 운영 전용 ──
  { match: 'prefix', path: '/admin', roles: OPS_ROLES, kind: 'page' },
  { match: 'prefix', path: '/ops', roles: OPS_ROLES, kind: 'page' },
  { match: 'prefix', path: '/review', roles: OPS_ROLES, kind: 'page' },
  { match: 'prefix', path: '/scans', roles: OPS_ROLES, kind: 'page' },
  { match: 'prefix', path: '/correction-mgmt', roles: OPS_ROLES, kind: 'page' },
  { match: 'prefix', path: '/measure', roles: OPS_ROLES, kind: 'page' },
  { match: 'prefix', path: '/reviewer', roles: OPS_ROLES, kind: 'page' },
  // AEO 는 내부 연구 도구다 (계획 §6, 판매 중단 U-4)
  { match: 'prefix', path: '/aeo', roles: OPS_ROLES, kind: 'page' },
  // K-AI 순위 안정성 보드(KR-S04): 공개 경로 /rankings/[kind]/[cycle], /rankings/method, /rankings/corrections, /rankings/agency-diagnostics 는 열어 둔다.
  { match: 'prefix', path: '/rankings/stability', roles: OPS_ROLES, kind: 'page' },
  // K-AI 순위 회차 준비(KR-S03): 독립 판독자(rater_independent)는 포함하지 않는다.
  {
    match: 'prefix',
    path: '/rankings/cycles',
    roles: ['ops_admin', 'ops_editor', 'ops_measure', 'ops_approver', 'ops_analyst'],
    kind: 'page',
  },
  // K-AI 순위 신인 증명 추적(KR-S08): 독립 판독자(rater_independent)는 포함하지 않는다.
  {
    match: 'prefix',
    path: '/rankings/newcomer',
    roles: ['ops_admin', 'ops_editor', 'ops_measure', 'ops_approver', 'ops_analyst'],
    kind: 'page',
  },

  // ── 페이지: 조직 ──
  // `/dashboard/reports` 는 (public) 의 시민 신고 현황이므로 정확히 `/dashboard` 만 막는다.
  { match: 'exact', path: '/dashboard', roles: [...GOV_ROLES, ...OPS_ROLES], kind: 'page' },
  // 기획사 오답 진단 포털(KR-S05): /portal (지자체 무료 포털) 보다 먼저 매치하여 GOV_ROLES 와 측정 역할을 차단한다.
  {
    match: 'prefix',
    path: '/portal/rankings',
    roles: [...CLIENT_ROLES, ...LAB_ROLES, 'ops_admin'],
    kind: 'page',
  },
  { match: 'prefix', path: '/portal', roles: [...GOV_ROLES, ...OPS_ROLES], kind: 'page' },
  {
    match: 'prefix',
    path: '/kbrandlab/v2',
    roles: [...LAB_ROLES, ...OPS_ROLES, ...CLIENT_ROLES, ...REVIEW_AND_DESK_ROLES],
    kind: 'page',
  },
  {
    match: 'prefix',
    path: '/kbrandlab/local',
    roles: [...CLIENT_ROLES, ...LAB_ROLES, 'ops_admin'],
    kind: 'page',
  },
  { match: 'prefix', path: '/kbrandlab', roles: [...LAB_ROLES, 'ops_admin'], kind: 'page' },
  { match: 'prefix', path: '/workspace', roles: [...CLIENT_ROLES, ...LAB_ROLES, ...OPS_ROLES], kind: 'page' },
];

/** 연속 슬래시·끝 슬래시를 정리한다. `//api//admin` 같은 우회를 막는다. */
export function normalizePath(pathname: string): string {
  let p = pathname;
  try {
    p = decodeURIComponent(p);
  } catch {
    // 잘못된 인코딩은 원문 그대로 검사한다
  }
  p = p.replace(/\/{2,}/g, '/');
  if (p.length > 1 && p.endsWith('/')) p = p.slice(0, -1);
  return p || '/';
}

export function policyFor(pathname: string): RoutePolicy | null {
  const p = normalizePath(pathname);
  for (const policy of ROUTE_POLICIES) {
    if (policy.match === 'exact') {
      if (p === policy.path) return policy;
    } else if (p === policy.path || p.startsWith(policy.path + '/')) {
      return policy;
    }
  }
  return null;
}

export type AuthDecision =
  | { kind: 'allow'; policy: RoutePolicy | null }
  | { kind: 'unauthenticated'; policy: RoutePolicy }
  | { kind: 'forbidden'; policy: RoutePolicy };

const READ_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export function authorize(
  pathname: string,
  user: { roles: readonly AppRole[] } | null,
  method: string = 'GET',
): AuthDecision {
  const policy = policyFor(pathname);
  if (!policy) return { kind: 'allow', policy: null };
  if (!user) return { kind: 'unauthenticated', policy };

  const upperMethod = method.toUpperCase();
  const requiredRoles =
    !READ_METHODS.has(upperMethod) && policy.writeRoles
      ? policy.writeRoles
      : policy.roles;

  if (!hasAnyRole(user.roles, requiredRoles)) {
    return { kind: 'forbidden', policy };
  }
  return { kind: 'allow', policy };
}
