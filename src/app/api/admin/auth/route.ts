import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

const COOKIE_NAME = 'chinux_admin_session';

function getSigningSecret(): string {
  return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSKEY || process.env.PAYSTACK_SECRET_KEY || '';
}

function signToken(payload: string, secret: string): string {
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

function verifyToken(token: string, secret: string): boolean {
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [payload, sig] = parts;
  const expectedSig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return false;
  }
  const expMs = Number(payload);
  return Number.isFinite(expMs) && expMs > Date.now();
}

export async function GET(req: NextRequest) {
  const secret = getSigningSecret();
  const token = req.cookies.get(COOKIE_NAME)?.value;
  if (!secret || !token) {
    return NextResponse.json({ authenticated: false });
  }
  return NextResponse.json({ authenticated: verifyToken(token, secret) });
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

    const secret = getSigningSecret();
    const expiresAt = String(Date.now() + 12 * 60 * 60 * 1000); // 12h session
    const signed = signToken(expiresAt, secret);

    const res = NextResponse.json({ authenticated: true });
    res.cookies.set(COOKIE_NAME, signed, {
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
  res.cookies.set(COOKIE_NAME, '', { path: '/', maxAge: 0 });
  return res;
}
