import { NextRequest, NextResponse } from 'next/server';
import { normalizeShopKeys, recordBankTransaction } from '@/lib/bankingServer';

export async function POST(req: NextRequest) {
  try {
    const expectedSecret = process.env.MONO_WEBHOOK_SECRET || '';
    const headerSecret = req.headers.get('mono-webhook-secret') || '';

    if (!expectedSecret || headerSecret !== expectedSecret) {
      return NextResponse.json({ status: 'error', message: 'Unauthorized Mono webhook' }, { status: 401 });
    }

    const payload = await req.json();
    const event = payload?.event;
    const data = payload?.data;

    if (event === 'mono.events.account_updated' && data?.account) {
      const account = data.account;
      const keys = normalizeShopKeys(account.phoneNumber, account.name);
      const txList = Array.isArray(data.transactions) ? data.transactions : [];

      for (const tx of txList) {
        if (tx.type !== 'credit') continue;
        const amt = Number(tx.amount || 0) / 100;
        if (amt <= 0) continue;

        await recordBankTransaction({
          id: `mono_wh_${tx.id || Date.now()}`,
          shopKey: keys[0] || account._id || 'mono_shop',
          businessName: account.name || '',
          traderPhone: account.phoneNumber || '',
          provider: 'mono',
          amount: amt,
          type: 'credit',
          senderName: String(tx.narration || 'Bank Transfer').split('/')[0].slice(0, 45),
          narration: String(tx.narration || 'Mono Credit Alert').slice(0, 140),
          reference: String(tx.id || `MONO-${Date.now()}`),
          reconciled: false,
          createdAt: tx.date || new Date().toISOString(),
        });
      }
    }

    return NextResponse.json({ status: 'received' });
  } catch (err: any) {
    return NextResponse.json({ status: 'error', message: err?.message || 'Webhook error' }, { status: 400 });
  }
}
