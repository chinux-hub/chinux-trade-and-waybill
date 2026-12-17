import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  getVirtualAccount,
  normalizeShopKeys,
  saveVirtualAccount,
} from '@/lib/bankingServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const phone = searchParams.get('phone');
  const shop = searchParams.get('shop');
  const account = await getVirtualAccount(phone, shop);
  return NextResponse.json({
    success: true,
    account,
    monoPublicKeyConfigured: Boolean(process.env.NEXT_PUBLIC_MONO_PUBLIC_KEY),
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
  });
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`bank_dva:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const businessName = String(body?.businessName || 'Chinux Merchant').trim();
    const phone = String(body?.phone || '').trim();
    const email = String(body?.email || '').trim() || `merchant_${Date.now()}@chinux.ng`;
    const firstName = String(body?.firstName || businessName.split(' ')[0] || 'Chinux').trim();
    const lastName = String(body?.lastName || businessName.split(' ').slice(1).join(' ') || 'Trader').trim();

    if (!phone && !businessName) {
      return NextResponse.json(
        { success: false, error: 'Shop phone number or business name is required.' },
        { status: 400 }
      );
    }

    // If trader just wants to persist a verified settlement account (without DVA), save directly
    if (body?.mode === 'nuban_verified' && body?.accountNumber && body?.bankName && body?.accountName) {
      const keys = normalizeShopKeys(phone, businessName);
      await saveVirtualAccount({
        shopKey: keys[0] || 'default_shop',
        businessName,
        phone,
        bankName: String(body.bankName),
        accountNumber: String(body.accountNumber),
        accountName: String(body.accountName),
        provider: 'nuban_verified',
        updatedAt: new Date().toISOString(),
      });
      return NextResponse.json({
        success: true,
        account: await getVirtualAccount(phone, businessName),
      });
    }

    // Provision a Paystack Dedicated Virtual Account (DVA) for automated inbound transfer matching
    const secretKey = process.env.PAYSTACK_SECRET_KEY || '';
    if (!secretKey) {
      return NextResponse.json(
        {
          success: false,
          error: 'PAYSTACK_SECRET_KEY is not configured on the server.',
        },
        { status: 503 }
      );
    }

    // Step 1: Create or fetch Paystack Customer
    const custRes = await fetch('https://api.paystack.co/customer', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        email,
        first_name: firstName.slice(0, 40),
        last_name: lastName.slice(0, 40),
        phone: phone || undefined,
        metadata: {
          business_name: businessName,
          phone,
          chinux_type: 'open_banking_dva',
        },
      }),
    });
    const custJson = await custRes.json();

    if (!custRes.ok || !custJson?.status || !custJson?.data?.customer_code) {
      return NextResponse.json(
        {
          success: false,
          error: custJson?.message || 'Could not initialize Paystack customer profile for Dedicated Virtual Account.',
        },
        { status: 400 }
      );
    }

    // Step 2: Assign Dedicated Virtual Account (Wema Bank default, fallback Titan Paystack)
    const dvaRes = await fetch('https://api.paystack.co/dedicated_account', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        customer: custJson.data.customer_code,
        preferred_bank: 'wema-bank',
      }),
    });
    const dvaJson = await dvaRes.json();

    if (!dvaRes.ok || !dvaJson?.status || !dvaJson?.data?.account_number) {
      const message = dvaJson?.message || 'Dedicated Virtual Account requires live Paystack DVA approval.';
      return NextResponse.json(
        {
          success: false,
          dvaRequiresCompliance: true,
          error: message,
        },
        { status: 400 }
      );
    }

    const dva = dvaJson.data;
    const keys = normalizeShopKeys(phone, businessName);
    await saveVirtualAccount({
      shopKey: keys[0] || 'default_shop',
      businessName,
      phone,
      bankName: dva.bank?.name || 'Wema Bank (Paystack DVA)',
      accountNumber: dva.account_number,
      accountName: dva.account_name || businessName,
      provider: 'paystack_dva',
      providerRef: custJson.data.customer_code,
      updatedAt: new Date().toISOString(),
    });

    return NextResponse.json({
      success: true,
      account: await getVirtualAccount(phone, businessName),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to provision virtual account' },
      { status: 500 }
    );
  }
}
