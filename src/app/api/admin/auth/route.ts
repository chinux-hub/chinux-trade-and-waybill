import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  ADMIN_COOKIE_NAME,
  getAdminSigningSecret,
  isAdminRequestAuthenticated,
  signAdminToken,
} from '@/lib/adminSession';

function safeTimingEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(req: NextRequest) {
  const requireEmail = Boolean((process.env.ADMIN_EMAIL || '').trim());
  const portalKeyConfigured = Boolean((process.env.ADMIN_PORTAL_KEY || '').trim());
  return NextResponse.json({
    authenticated: isAdminRequestAuthenticated(req),
    requireEmail,
    portalKeyConfigured,
  });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  // Strict brute-force barrier: max 5 attempts per 15 minutes per IP
  const rate = checkRateLimit(`admin_auth:${ip}`, 5, 15 * 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      {
        authenticated: false,
        error: 'Security lockout active due to multiple failed attempts. Wait 15 minutes.',
      },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const configuredPasskey = (process.env.ADMIN_PASSKEY || '').trim();
  const configuredEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

  if (!configuredPasskey) {
    return NextResponse.json(
      {
        authenticated: false,
        error: 'ADMIN_PASSKEY is not configured in server environment variables.',
      },
      { status: 503 }
    );
  }

  try {
    const body = await req.json();
    const passkey = typeof body?.passkey === 'string' ? body.passkey.trim() : '';
    const email = typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';

    if (configuredEmail && !safeTimingEqual(email, configuredEmail)) {
      return NextResponse.json(
        { authenticated: false, error: 'Unauthorized founder credentials.' },
        { status: 401 }
      );
    }

    if (!safeTimingEqual(passkey, configuredPasskey)) {
      return NextResponse.json(
        { authenticated: false, error: 'Invalid master security passkey.' },
        { status: 401 }
      );
    }

    const secret = getAdminSigningSecret();
    const expiresAt = String(Date.now() + 4 * 60 * 60 * 1000); // Tight 4-hour signed session
    const signed = signAdminToken(expiresAt, secret);

    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(ADMIN_COOKIE_NAME, signed, {
      httpOnly: true,
      sameSite: 'strict',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 4 * 60 * 60,
    });
    return res;
  } catch {
    return NextResponse.json({ authenticated: false, error: 'Invalid request' }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, '', { path: '/', maxAge: 0 });
  res.cookies.set('chinux_admin_gate', '', { path: '/admin', maxAge: 0 });
  return res;
}
