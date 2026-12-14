import { NextRequest, NextResponse } from 'next/server';
import crypto from 'crypto';
import {
  getExpectedPlanAmountNgn,
  normalizePlanTier,
  PlanTier,
  recordVerifiedSubscription,
} from '@/lib/subscriptionServer';

export async function POST(req: NextRequest) {
  try {
    const rawBody = await req.text();
    const signature = req.headers.get('x-paystack-signature');
    const secret = process.env.PAYSTACK_SECRET_KEY || '';

    // Strict Security Verification: never accept webhooks without a configured secret & valid signature
    if (!secret) {
      console.error('[Paystack Webhook] PAYSTACK_SECRET_KEY is not configured');
      return NextResponse.json(
        { status: 'error', message: 'Webhook verification secret not configured' },
        { status: 500 }
      );
    }

    if (!signature) {
      console.warn('[Paystack Webhook] Missing x-paystack-signature header rejected');
      return NextResponse.json({ status: 'error', message: 'Missing webhook signature' }, { status: 401 });
    }

    const hash = crypto.createHmac('sha512', secret).update(rawBody).digest('hex');
    const sigBuf = Buffer.from(signature, 'utf8');
    const hashBuf = Buffer.from(hash, 'utf8');
    if (sigBuf.length !== hashBuf.length || !crypto.timingSafeEqual(hashBuf, sigBuf)) {
      console.warn('[Paystack Webhook] Invalid signature rejected');
      return NextResponse.json({ status: 'error', message: 'Invalid signature' }, { status: 401 });
    }

    const body = JSON.parse(rawBody);
    const event = body.event;

    // Handle verified charge.success events
    if (event === 'charge.success' && body.data?.status === 'success') {
      const data = body.data;
      const amountNgn = Number(data.amount || 0) / 100;
      const currency = String(data.currency || 'NGN').toUpperCase();
      const customerEmail = data.customer?.email || '';
      const reference = String(data.reference || '');

      const customFields: Array<{ variable_name?: string; value?: string }> =
        data.metadata?.custom_fields || [];
      const tierField = customFields.find((f) => f.variable_name === 'plan_tier')?.value;
      const businessField = customFields.find((f) => f.variable_name === 'business_name')?.value;
      const phoneField = customFields.find((f) => f.variable_name === 'phone')?.value;
      const userIdField = customFields.find((f) => f.variable_name === 'user_id')?.value;

      const tier: PlanTier = tierField
        ? normalizePlanTier(tierField)
        : amountNgn >= getExpectedPlanAmountNgn('yearly')
        ? 'yearly'
        : amountNgn >= getExpectedPlanAmountNgn('monthly')
        ? 'monthly'
        : amountNgn >= getExpectedPlanAmountNgn('weekly')
        ? 'weekly'
        : 'daily';

      const expectedMin = getExpectedPlanAmountNgn(tier);
      if (currency !== 'NGN' || amountNgn < expectedMin || !reference) {
        return NextResponse.json({ status: 'ignored', reason: 'Underpaid or invalid currency' });
      }

      const result = await recordVerifiedSubscription({
        reference,
        tier,
        amountNgn,
        currency,
        email: customerEmail,
        phone: phoneField,
        userId: userIdField,
        businessName: businessField,
      });

      return NextResponse.json({
        status: 'success',
        message: 'Payment verified and reconciled',
        reference,
        amountNgn,
        persisted: result.persisted,
      });
    }

    return NextResponse.json({ status: 'ignored', event });
  } catch (err: any) {
    console.error('[Paystack Webhook Error]:', err);
    return NextResponse.json({ status: 'error', message: err.message }, { status: 400 });
  }
}
