import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export async function GET(req: NextRequest) {
  const ip = getClientIp(req);
  const rate = checkRateLimit(`pay_status:${ip}`, 30, 60_000);
  if (!rate.allowed) {
    return NextResponse.json({ active: false, error: 'Rate limited' }, { status: 429 });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return NextResponse.json({ active: false, source: 'offline' });
  }

  const { searchParams } = new URL(req.url);
  const userId = searchParams.get('userId')?.trim();
  const email = searchParams.get('email')?.trim();
  const phone = searchParams.get('phone')?.trim();

  if (!userId && !email && !phone) {
    return NextResponse.json({ active: false });
  }

  try {
    let query = supabaseAdmin
      .from('profiles')
      .select('is_subscribed, subscription_tier, subscription_expiry');

    if (userId) query = query.eq('id', userId);
    else if (email) query = query.eq('email', email);
    else if (phone) query = query.eq('phone', phone);

    const { data } = await query.limit(1).maybeSingle();
    if (!data) {
      return NextResponse.json({ active: false });
    }

    const expiryMs = data.subscription_expiry ? new Date(data.subscription_expiry).getTime() : 0;
    const isNotExpired = !data.subscription_expiry || expiryMs > Date.now();
    const active = Boolean(data.is_subscribed && isNotExpired);

    return NextResponse.json({
      active,
      tier: data.subscription_tier || 'trial',
      expiresAt: data.subscription_expiry || null,
    });
  } catch (err) {
    return NextResponse.json({ active: false, source: 'error' });
  }
}
