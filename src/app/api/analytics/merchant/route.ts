import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  aggregateMerchantEvents,
  memoryStorefrontEvents,
  normalizeStoreKey,
  StorefrontEventInput,
} from '@/lib/storefrontAnalyticsServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`merchant_analytics:${ip}`, 40, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const { searchParams } = new URL(req.url);
    const phoneKey = normalizeStoreKey(searchParams.get('phone'));
    const shopKey = normalizeStoreKey(searchParams.get('shop'));
    const tier = (searchParams.get('tier') || 'monthly').toLowerCase();
    const windowDays = tier === 'daily' ? 1 : tier === 'weekly' ? 7 : tier === 'yearly' ? 365 : 30;
    const keys = Array.from(new Set([phoneKey, shopKey].filter(Boolean)));

    if (keys.length === 0) {
      return NextResponse.json({
        success: true,
        windowDays,
        ...aggregateMerchantEvents([], windowDays),
      });
    }

    let events: StorefrontEventInput[] = [];
    const supabaseAdmin = getSupabaseAdmin();
    const sinceMs = Date.now() - windowDays * 86400000;
    const since = new Date(sinceMs).toISOString();

    if (supabaseAdmin) {
      try {
        const { data, error } = await supabaseAdmin
          .from('storefront_events')
          .select('*')
          .in('store_key', keys)
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(2000);

        if (!error && Array.isArray(data)) {
          events = data.map((row: any) => ({
            storeKey: row.store_key,
            businessName: row.business_name || '',
            visitorId: row.visitor_id || 'anon',
            productId: row.product_id || '',
            productName: row.product_name || '',
            category: row.category || 'Wholesale Stock',
            eventType: row.event_type,
            durationSeconds: Number(row.duration_seconds || 0),
            createdAt: row.created_at,
          }));
        }
      } catch {
        // Fallback cleanly to memory
      }
    }

    if (events.length === 0) {
      events = memoryStorefrontEvents.filter(
        (e) =>
          keys.includes(e.storeKey) &&
          (!e.createdAt || new Date(e.createdAt).getTime() >= sinceMs)
      );
    }

    return NextResponse.json({
      success: true,
      windowDays,
      ...aggregateMerchantEvents(events, windowDays),
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load analytics' },
      { status: 500 }
    );
  }
}
