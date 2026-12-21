import { NextRequest, NextResponse } from 'next/server';

const ADMIN_GATE_COOKIE = 'chinux_admin_gate';
const ADMIN_SESSION_COOKIE = 'chinux_admin_session';

export function middleware(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;

  if (pathname.startsWith('/admin')) {
    const portalKey = (process.env.ADMIN_PORTAL_KEY || '').trim();
    const hasSessionCookie = Boolean(req.cookies.get(ADMIN_SESSION_COOKIE)?.value);

    // When ADMIN_PORTAL_KEY is configured, hide /admin behind 404 unless the caller
    // has the secret ?portal=... key, an already-unlocked admin session, or gate cookie.
    if (portalKey && !hasSessionCookie) {
      const providedKey = searchParams.get('portal') || '';
      const gateCookie = req.cookies.get(ADMIN_GATE_COOKIE)?.value || '';

      if (providedKey === portalKey) {
        const cleanUrl = req.nextUrl.clone();
        cleanUrl.searchParams.delete('portal');
        const res = NextResponse.redirect(cleanUrl);
        res.cookies.set(ADMIN_GATE_COOKIE, portalKey, {
          httpOnly: true,
          sameSite: 'strict',
          secure: process.env.NODE_ENV === 'production',
          path: '/admin',
          maxAge: 60 * 60, // 1 hour gate
        });
        res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
        return res;
      }

      if (gateCookie !== portalKey) {
        return NextResponse.rewrite(new URL('/_not-found', req.url), { status: 404 });
      }
    }

    const res = NextResponse.next();
    res.headers.set('X-Robots-Tag', 'noindex, nofollow, noarchive');
    res.headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, max-age=0');
    res.headers.set('X-Frame-Options', 'DENY');
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/admin/:path*'],
};
