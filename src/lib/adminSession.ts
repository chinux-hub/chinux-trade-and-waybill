import crypto from 'crypto';
import { NextRequest } from 'next/server';

export const ADMIN_COOKIE_NAME = 'chinux_admin_session';

export function getAdminSigningSecret(): string {
  return process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSKEY || process.env.PAYSTACK_SECRET_KEY || '';
}

export function signAdminToken(payload: string, secret: string): string {
  const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return `${payload}.${sig}`;
}

export function verifyAdminToken(token: string, secret: string): boolean {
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

export function isAdminRequestAuthenticated(req: NextRequest): boolean {
  const secret = getAdminSigningSecret();
  const token = req.cookies.get(ADMIN_COOKIE_NAME)?.value;
  if (!secret || !token) return false;
  return verifyAdminToken(token, secret);
}
