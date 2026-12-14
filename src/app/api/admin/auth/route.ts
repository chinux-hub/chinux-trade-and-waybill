import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  ADMIN_COOKIE_NAME,
  getAdminSigningSecret,
  isAdminRequestAuthenticated,
  signAdminToken,
} from '@/lib/adminSession';

export async function GET(req: NextRequest) {
  return NextResponse.json({ authenticated: isAdminRequestAuthenticated(req) });
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rate = checkRateLimit(`admin_auth:${ip}`, 8, 60_000);
  if (!rate.allowed) {
    return NextResponse.json(
      { authenticated: false, error: 'Too many failed attempts. Try again in 1 minute.' },
      { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
    );
  }

  const configuredPasskey = process.env.ADMIN_PASSKEY || '';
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

    const inputBuf = Buffer.from(passkey, 'utf8');
    const targetBuf = Buffer.from(configuredPasskey, 'utf8');

    const matches =
      inputBuf.length === targetBuf.length && crypto.timingSafeEqual(inputBuf, targetBuf);

    if (!matches) {
      return NextResponse.json(
        { authenticated: false, error: 'Invalid master passkey.' },
        { status: 401 }
      );
    }

    const secret = getAdminSigningSecret();
    const expiresAt = String(Date.now() + 12 * 60 * 60 * 1000); // 12h session
    const signed = signAdminToken(expiresAt, secret);

    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(ADMIN_COOKIE_NAME, signed, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 12 * 60 * 60,
    });
    return res;
  } catch {
    return NextResponse.json({ authenticated: false, error: 'Invalid request' }, { status: 400 });
  }
}

export async function DELETE() {
  const res = NextResponse.json({ authenticated: false });
  res.cookies.set(ADMIN_COOKIE_NAME, '', { path: '/', maxAge: 0 });
  return res;
}
