import { NextRequest, NextResponse } from 'next/server';
import { isAdminRequestAuthenticated } from '@/lib/adminSession';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import {
  aggregateMerchantEvents,
  memoryStorefrontEvents,
  StorefrontEventInput,
} from '@/lib/storefrontAnalyticsServer';
import {
  aggregateAppSectionEvents,
  AppSectionEventInput,
  memoryAppSectionEvents,
} from '@/lib/appUsageServer';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!isAdminRequestAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabaseAdmin = getSupabaseAdmin();
  let events: StorefrontEventInput[] = [];
  let sectionEvents: AppSectionEventInput[] = [];
  let totalStorefronts = 0;
  let totalProfiles = 0;
  let totalWaybills = 0;
  let totalPaidRevenue = 0;
  const planBreakdown: Record<string, number> = {
    daily: 0,
    weekly: 0,
    monthly: 0,
    yearly: 0,
  };

  if (supabaseAdmin) {
    try {
      const since = new Date(Date.now() - 30 * 86400000).toISOString();

      const [evtRes, storeRes, profRes, wbRes, payRes, secRes] = await Promise.all([
        supabaseAdmin
          .from('storefront_events')
          .select('*')
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(3000),
        supabaseAdmin.from('storefronts').select('store_key', { count: 'exact', head: true }),
        supabaseAdmin.from('profiles').select('id', { count: 'exact', head: true }),
        supabaseAdmin.from('waybills').select('id', { count: 'exact', head: true }),
        supabaseAdmin.from('payments').select('plan_tier, amount_ngn, status').eq('status', 'success'),
        supabaseAdmin
          .from('app_section_events')
          .select('*')
          .gte('created_at', since)
          .order('created_at', { ascending: false })
          .limit(3000),
      ]);

      if (!evtRes.error && Array.isArray(evtRes.data)) {
        events = evtRes.data.map((row: any) => ({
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

      if (!secRes.error && Array.isArray(secRes.data)) {
        sectionEvents = secRes.data.map((row: any) => ({
          section: row.section,
          visitorId: row.visitor_id || 'anon',
          durationSeconds: Number(row.duration_seconds || 0),
          createdAt: row.created_at,
        }));
      }

      totalStorefronts = storeRes.count || 0;
      totalProfiles = profRes.count || 0;
      totalWaybills = wbRes.count || 0;

      if (!payRes.error && Array.isArray(payRes.data)) {
        payRes.data.forEach((p: any) => {
          totalPaidRevenue += Number(p.amount_ngn || 0);
          if (p.plan_tier && p.plan_tier in planBreakdown) {
            planBreakdown[p.plan_tier] += 1;
          }
        });
      }
    } catch (err) {
      console.error('[Admin Analytics Error]:', err);
    }
  }

  if (events.length === 0) {
    events = memoryStorefrontEvents;
  }
  if (sectionEvents.length === 0) {
    sectionEvents = memoryAppSectionEvents;
  }

  const aggregated = aggregateMerchantEvents(events);
  const sectionUsage = aggregateAppSectionEvents(sectionEvents);

  return NextResponse.json({
    success: true,
    platform: {
      totalStorefronts,
      totalProfiles,
      totalWaybills,
      totalPaidRevenue,
      planBreakdown,
    },
    categories: aggregated.categories,
    topProducts: aggregated.products.slice(0, 10),
    dailyTrend: aggregated.dailyTrend,
    summary: aggregated.summary,
    sectionUsage,
  });
}
