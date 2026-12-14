import { getSupabaseAdmin } from './supabaseAdmin';

export type PlanTier = 'daily' | 'weekly' | 'monthly' | 'yearly';

export function getExpectedPlanAmountNgn(tier: PlanTier): number {
  const daily = Number(process.env.PRO_DAILY_PRICE_NGN || 200);
  const weekly = Number(process.env.PRO_WEEKLY_PRICE_NGN || 1000);
  const monthly = Number(process.env.PRO_MONTHLY_PRICE_NGN || 3500);
  const yearly = Number(process.env.PRO_YEARLY_PRICE_NGN || 35000);
  switch (tier) {
    case 'daily':
      return daily;
    case 'weekly':
      return weekly;
    case 'yearly':
      return yearly;
    default:
      return monthly;
  }
}

export function getPlanDurationDays(tier: PlanTier): number {
  switch (tier) {
    case 'daily':
      return 1;
    case 'weekly':
      return 7;
    case 'yearly':
      return 365;
    default:
      return 30;
  }
}

export function normalizePlanTier(raw?: string | null): PlanTier {
  if (raw === 'daily' || raw === 'weekly' || raw === 'monthly' || raw === 'yearly') {
    return raw;
  }
  return 'monthly';
}

export interface VerifiedPaymentRecord {
  reference: string;
  tier: PlanTier;
  amountNgn: number;
  currency: string;
  email?: string;
  phone?: string;
  userId?: string;
  businessName?: string;
}

export async function recordVerifiedSubscription(
  payment: VerifiedPaymentRecord
): Promise<{ persisted: boolean; alreadyProcessed: boolean; expiresAt: string; error?: string }> {
  const durationDays = getPlanDurationDays(payment.tier);
  const expiresAt = new Date(Date.now() + durationDays * 86400000).toISOString();

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return { persisted: false, alreadyProcessed: false, expiresAt };
  }

  try {
    // Check replay protection on payment reference
    const { data: existingPayment } = await supabaseAdmin
      .from('payments')
      .select('reference, email, user_id')
      .eq('reference', payment.reference)
      .maybeSingle();

    if (existingPayment) {
      const sameUser =
        (payment.userId && existingPayment.user_id && payment.userId === existingPayment.user_id) ||
        (payment.email && existingPayment.email && payment.email.toLowerCase() === existingPayment.email.toLowerCase());

      if (!sameUser && (existingPayment.user_id || existingPayment.email)) {
        return {
          persisted: false,
          alreadyProcessed: true,
          expiresAt,
          error: 'This payment reference has already been used for another account.',
        };
      }
      return { persisted: true, alreadyProcessed: true, expiresAt };
    }

    await supabaseAdmin.from('payments').insert({
      reference: payment.reference,
      user_id: payment.userId || null,
      email: payment.email || '',
      phone: payment.phone || '',
      business_name: payment.businessName || '',
      plan_tier: payment.tier,
      amount_ngn: payment.amountNgn,
      currency: payment.currency || 'NGN',
      status: 'success',
      gateway: 'paystack',
      verified_at: new Date().toISOString(),
    });

    const profileUpdate = {
      is_subscribed: true,
      subscription_tier: payment.tier,
      subscription_expiry: expiresAt,
      updated_at: new Date().toISOString(),
    };

    if (payment.userId) {
      await supabaseAdmin.from('profiles').update(profileUpdate).eq('id', payment.userId);
    } else if (payment.email) {
      await supabaseAdmin.from('profiles').update(profileUpdate).eq('email', payment.email);
    } else if (payment.phone) {
      await supabaseAdmin.from('profiles').update(profileUpdate).eq('phone', payment.phone);
    }

    return { persisted: true, alreadyProcessed: false, expiresAt };
  } catch (err: any) {
    console.error('[Subscription DB Sync Error]:', err?.message || err);
    return { persisted: false, alreadyProcessed: false, expiresAt };
  }
}
