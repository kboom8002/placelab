import { NextResponse, type NextRequest } from 'next/server';
import { updateSessionWithUser } from '@/lib/supabase/middleware';
import { parseAppRoles } from '@/lib/auth/roles';
import { authorize, normalizePath, policyFor } from '@/lib/auth/route-policy';

function withCookies(from: NextResponse, to: NextResponse): NextResponse {
  from.cookies.getAll().forEach((c) => to.cookies.set(c));
  return to;
}

function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies
    .getAll()
    .some((c) => c.name.startsWith('sb-') || c.name.includes('auth-token'));
}

export async function middleware(request: NextRequest) {
  const pathname = normalizePath(request.nextUrl.pathname);
  const matchedPolicy = policyFor(pathname);

  // SRV-02: 보호 경로가 아니고 세션 쿠키도 없는 일반 공개 요청은 원격 auth 왕복을 생략해 응답 지연을 없앤다.
  if (!matchedPolicy && !hasSupabaseAuthCookie(request)) {
    return NextResponse.next();
  }

  const { response, user, configured } = await updateSessionWithUser(request);

  const decision = authorize(
    pathname,
    user ? { roles: parseAppRoles(user.app_metadata) } : null,
    request.method,
  );

  if (decision.kind === 'allow' && decision.policy === null) return response;

  const isApi = decision.policy?.kind === 'api';

  // Supabase 설정이 없으면 보호 경로는 닫는다 (fail-closed)
  if (!configured) {
    return isApi
      ? NextResponse.json({ ok: false, error: 'Service unavailable' }, { status: 503 })
      : new NextResponse('Service unavailable', { status: 503 });
  }

  if (decision.kind === 'allow') return response;

  if (decision.kind === 'unauthenticated') {
    if (isApi) {
      return withCookies(
        response,
        NextResponse.json({ ok: false, error: 'Unauthorized' }, { status: 401 }),
      );
    }
    const url = request.nextUrl.clone();
    url.pathname = '/login';
    url.search = '';
    url.searchParams.set('next', pathname + request.nextUrl.search);
    return withCookies(response, NextResponse.redirect(url));
  }

  // forbidden: 로그인은 했지만 필요한 읽기/쓰기 역할이 없다
  return withCookies(
    response,
    isApi
      ? NextResponse.json({ ok: false, error: 'Forbidden' }, { status: 403 })
      : new NextResponse('Forbidden', { status: 403 }),
  );
}

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)',
  ],
};
