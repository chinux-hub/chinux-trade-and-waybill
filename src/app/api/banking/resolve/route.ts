import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`bank_resolve:${ip}`, 25, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { verified: false, error: 'Too many account checks. Please wait a minute.' },
        { status: 429 }
      );
    }

    const { searchParams } = new URL(req.url);
    const accountNumber = (searchParams.get('account_number') || '').replace(/\D/g, '');
    const bankCode = (searchParams.get('bank_code') || '').trim();

    if (accountNumber.length !== 10 || !bankCode) {
      return NextResponse.json(
        { verified: false, error: 'Enter a valid 10-digit NUBAN account number and select a bank.' },
        { status: 400 }
      );
    }

    const secretKey = process.env.PAYSTACK_SECRET_KEY || '';
    if (!secretKey) {
      return NextResponse.json(
        {
          verified: false,
          error: 'PAYSTACK_SECRET_KEY is required on the server for live NUBAN verification.',
        },
        { status: 503 }
      );
    }

    const res = await fetch(
      `https://api.paystack.co/bank/resolve?account_number=${encodeURIComponent(
        accountNumber
      )}&bank_code=${encodeURIComponent(bankCode)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
        },
        cache: 'no-store',
      }
    );

    const json = await res.json();
    if (!res.ok || !json?.status || !json?.data?.account_name) {
      return NextResponse.json(
        {
          verified: false,
          error:
            json?.message ||
            'Could not verify this account number with the selected bank. Check the digits and bank.',
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      verified: true,
      accountNumber: json.data.account_number || accountNumber,
      accountName: json.data.account_name,
      bankCode,
    });
  } catch (err: any) {
    return NextResponse.json(
      { verified: false, error: err?.message || 'Account resolution failed' },
      { status: 500 }
    );
  }
}
