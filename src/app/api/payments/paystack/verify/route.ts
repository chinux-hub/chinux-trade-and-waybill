import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  getExpectedPlanAmountNgn,
  normalizePlanTier,
  PlanTier,
  recordVerifiedSubscription,
} from '@/lib/subscriptionServer';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`paystack_verify:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { verified: false, error: 'Too many verification attempts. Please wait a minute.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await req.json();
    const reference = typeof body?.reference === 'string' ? body.reference.trim() : '';
    const tier: PlanTier = normalizePlanTier(body?.tier);
    const email = typeof body?.email === 'string' ? body.email.trim() : '';
    const phone = typeof body?.phone === 'string' ? body.phone.trim() : '';
    const userId = typeof body?.userId === 'string' ? body.userId.trim() : undefined;
    const businessName = typeof body?.businessName === 'string' ? body.businessName.trim() : '';

    if (!reference || reference.length < 6) {
      return NextResponse.json(
        { verified: false, error: 'Valid Paystack transaction reference is required.' },
        { status: 400 }
      );
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY || '';
    if (!secretKey) {
      return NextResponse.json(
        {
          verified: false,
          error: 'Server payment verification key (PAYSTACK_SECRET_KEY) is not configured.',
        },
        { status: 503 }
      );
    }

    // Verify transaction directly with Paystack REST API
    const paystackRes = await fetch(
      `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
      }
    );

    const paystackJson = await paystackRes.json();

    if (!paystackRes.ok || !paystackJson?.status || paystackJson?.data?.status !== 'success') {
      return NextResponse.json(
        {
          verified: false,
          error:
            paystackJson?.data?.gateway_response ||
            paystackJson?.message ||
            'Paystack could not confirm this transaction as paid.',
        },
        { status: 402 }
      );
    }

    const txData = paystackJson.data;
    const paidAmountNgn = Number(txData.amount || 0) / 100;
    const currency = String(txData.currency || 'NGN').toUpperCase();
    const expectedAmountNgn = getExpectedPlanAmountNgn(tier);

    if (currency !== 'NGN' || paidAmountNgn < expectedAmountNgn) {
      return NextResponse.json(
        {
          verified: false,
          error: `Paid amount (${currency} ${paidAmountNgn}) does not cover the ${tier} plan (${expectedAmountNgn} NGN).`,
        },
        { status: 400 }
      );
    }

    const recordResult = await recordVerifiedSubscription({
      reference,
      tier,
      amountNgn: paidAmountNgn,
      currency,
      email: txData.customer?.email || email,
      phone,
      userId,
      businessName,
    });

    if (recordResult.error) {
      return NextResponse.json({ verified: false, error: recordResult.error }, { status: 409 });
    }

    return NextResponse.json({
      verified: true,
      tier,
      reference,
      amountNgn: paidAmountNgn,
      expiresAt: recordResult.expiresAt,
      persisted: recordResult.persisted,
    });
  } catch (err: any) {
    console.error('[Paystack Verify Error]:', err);
    return NextResponse.json(
      { verified: false, error: err?.message || 'Unable to verify payment right now.' },
      { status: 500 }
    );
  }
}
