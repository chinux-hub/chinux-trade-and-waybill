import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { normalizeStoreKey, pushMemoryEvent } from '@/lib/storefrontAnalyticsServer';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`track_evt:${ip}`, 90, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ ok: false, error: 'Rate limited' }, { status: 429 });
    }

    const body = await req.json();
    const phoneKey = normalizeStoreKey(body?.phone);
    const shopKey = normalizeStoreKey(body?.shop);
    const storeKey = phoneKey || shopKey;

    if (!storeKey) {
      return NextResponse.json({ ok: false, error: 'Missing store identifier' }, { status: 400 });
    }

    const eventType =
      body?.eventType === 'click' ||
      body?.eventType === 'whatsapp_order' ||
      body?.eventType === 'dwell'
        ? body.eventType
        : 'view';

    const durationSeconds = Math.min(3600, Math.max(0, Math.round(Number(body?.durationSeconds || 0))));
    const visitorId = String(body?.visitorId || ip || 'anon').slice(0, 64);
    const productId = String(body?.productId || '').slice(0, 80);
    const productName = String(body?.productName || '').slice(0, 120);
    const category = String(body?.category || 'Wholesale Stock').slice(0, 60);
    const businessName = String(body?.shop || '').slice(0, 120);
    const createdAt = new Date().toISOString();

    pushMemoryEvent({
      storeKey,
      businessName,
      visitorId,
      productId,
      productName,
      category,
      eventType,
      durationSeconds,
      createdAt,
    });

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      // Persist to both phoneKey and shopKey if helpful, or primary storeKey
      await supabaseAdmin.from('storefront_events').insert({
        store_key: storeKey,
        business_name: businessName,
        visitor_id: visitorId,
        product_id: productId,
        product_name: productName,
        category,
        event_type: eventType,
        duration_seconds: durationSeconds,
        created_at: createdAt,
      });
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || 'Track failed' }, { status: 500 });
  }
}
