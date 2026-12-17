import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  getVirtualAccount,
  listBankTransactions,
  markServerTransactionsReconciled,
  normalizeShopKeys,
  parseNigerianBankAlert,
  recordBankTransaction,
  saveVirtualAccount,
} from '@/lib/bankingServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`bank_tx_get:${ip}`, 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ success: false, error: 'Too many requests' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const phone = searchParams.get('phone');
    const shop = searchParams.get('shop');
    const keys = normalizeShopKeys(phone, shop);

    // If Mono Open Banking is linked & MONO_SECRET_KEY configured, pull latest credits live from Mono v2
    const monoSecret = process.env.MONO_SECRET_KEY || '';
    const linked = await getVirtualAccount(phone, shop);
    if (monoSecret && linked?.monoAccountId) {
      try {
        const monoRes = await fetch(
          `https://api.withmono.com/v2/accounts/${encodeURIComponent(linked.monoAccountId)}/transactions?type=credit&paginate=false`,
          {
            method: 'GET',
            headers: {
              'mono-sec-key': monoSecret,
              Accept: 'application/json',
            },
            cache: 'no-store',
          }
        );
        const monoJson = await monoRes.json();
        const rows = Array.isArray(monoJson?.data) ? monoJson.data : [];
        for (const item of rows.slice(0, 20)) {
          const amountNgn = Number(item.amount || 0) / 100;
          if (amountNgn <= 0) continue;
          const narration = String(item.narration || 'Bank Transfer Credit').slice(0, 120);
          await recordBankTransaction({
            id: `mono_${item.id || Date.now()}`,
            shopKey: keys[0] || linked.shopKey,
            businessName: linked.businessName,
            traderPhone: linked.phone,
            provider: 'mono',
            amount: amountNgn,
            type: 'credit',
            senderName: narration.split('/')[0]?.slice(0, 45) || 'Bank Transfer',
            narration,
            reference: String(item.id || `MONO-${Date.now()}`),
            reconciled: false,
            createdAt: item.date || new Date().toISOString(),
          });
        }
      } catch {
        // Non-blocking fallback
      }
    }

    const transactions = await listBankTransactions(phone, shop);
    return NextResponse.json({
      success: true,
      transactions,
      account: linked,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch bank transactions', transactions: [] },
      { status: 500 }
    );
  }
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`bank_tx_post:${ip}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ success: false, error: 'Rate limit reached' }, { status: 429 });
    }

    const body = await req.json();
    const action = String(body?.action || '');
    const phone = String(body?.phone || '').trim();
    const shop = String(body?.shop || '').trim();
    const keys = normalizeShopKeys(phone, shop);

    if (action === 'mark_reconciled') {
      const refs = Array.isArray(body?.references) ? body.references : [];
      const waybillNumber = typeof body?.matchedWaybillNumber === 'string' ? body.matchedWaybillNumber : undefined;
      await markServerTransactionsReconciled(refs, waybillNumber);
      return NextResponse.json({ success: true });
    }

    if (action === 'parse_alert') {
      const alertText = String(body?.alertText || '');
      const parsed = parseNigerianBankAlert(alertText);
      if (!parsed) {
        return NextResponse.json(
          {
            success: false,
            error: 'Could not detect an incoming credit amount in that SMS/alert text. Check the alert message and try again.',
          },
          { status: 400 }
        );
      }

      const tx = await recordBankTransaction({
        id: 'alrt_' + Date.now(),
        shopKey: keys[0] || 'default_shop',
        businessName: shop,
        traderPhone: phone,
        provider: 'alert_parser',
        amount: parsed.amount,
        type: 'credit',
        senderName: parsed.senderName,
        narration: parsed.narration,
        reference: parsed.reference,
        reconciled: Boolean(body?.reconciled),
        matchedWaybillNumber: parsed.waybillHint,
        createdAt: new Date().toISOString(),
      });

      return NextResponse.json({
        success: true,
        parsed,
        transaction: tx,
      });
    }

    if (action === 'link_mono') {
      const code = String(body?.code || '').trim();
      const monoSecret = process.env.MONO_SECRET_KEY || '';
      if (!monoSecret) {
        return NextResponse.json(
          { success: false, error: 'MONO_SECRET_KEY is not configured on the server.' },
          { status: 503 }
        );
      }
      if (!code) {
        return NextResponse.json({ success: false, error: 'Mono authorization code missing.' }, { status: 400 });
      }

      const authRes = await fetch('https://api.withmono.com/v2/accounts/auth', {
        method: 'POST',
        headers: {
          'mono-sec-key': monoSecret,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ code }),
      });
      const authJson = await authRes.json();
      const monoAccountId = authJson?.data?.id || authJson?.id;
      if (!authRes.ok || !monoAccountId) {
        return NextResponse.json(
          { success: false, error: authJson?.message || 'Could not link Mono account.' },
          { status: 400 }
        );
      }

      await saveVirtualAccount({
        shopKey: keys[0] || 'default_shop',
        businessName: shop,
        phone,
        bankName: String(body?.bankName || 'Mono Connected Bank'),
        accountNumber: String(body?.accountNumber || 'LINKED'),
        accountName: String(body?.accountName || shop || 'Business Account'),
        provider: 'mono',
        monoAccountId: String(monoAccountId),
        updatedAt: new Date().toISOString(),
      });

      return NextResponse.json({ success: true, monoAccountId });
    }

    return NextResponse.json({ success: false, error: 'Invalid banking action' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Banking request failed' },
      { status: 500 }
    );
  }
}
