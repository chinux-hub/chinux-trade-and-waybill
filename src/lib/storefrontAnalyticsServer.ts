export interface StorefrontEventInput {
  storeKey: string;
  businessName: string;
  visitorId: string;
  productId: string;
  productName: string;
  category: string;
  eventType: 'view' | 'click' | 'whatsapp_order' | 'dwell';
  durationSeconds: number;
  createdAt: string;
}

// Secondary in-memory store if Supabase is paused or table not yet created
export const memoryStorefrontEvents: StorefrontEventInput[] = [];

export function normalizeStoreKey(str?: string | null): string {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function pushMemoryEvent(evt: StorefrontEventInput): void {
  memoryStorefrontEvents.push(evt);
  if (memoryStorefrontEvents.length > 5000) {
    memoryStorefrontEvents.splice(0, memoryStorefrontEvents.length - 5000);
  }
}

export interface ProductEngagementRow {
  productId: string;
  productName: string;
  category: string;
  views: number;
  clicks: number;
  whatsappOrders: number;
  totalDwellSeconds: number;
  avgDwellSeconds: number;
  uniqueVisitors: number;
  engagementScore: number;
}

export interface CategoryAttentionRow {
  category: string;
  views: number;
  clicks: number;
  whatsappOrders: number;
  totalDwellSeconds: number;
  attentionScore: number;
}

export interface DailyEngagementPoint {
  date: string;
  label: string;
  interactions: number;
  dwellMinutes: number;
}

export function aggregateMerchantEvents(events: StorefrontEventInput[], windowDays = 7) {
  const productMap = new Map<
    string,
    {
      productId: string;
      productName: string;
      category: string;
      views: number;
      clicks: number;
      whatsappOrders: number;
      totalDwellSeconds: number;
      visitors: Set<string>;
    }
  >();

  const categoryMap = new Map<
    string,
    { category: string; views: number; clicks: number; whatsappOrders: number; totalDwellSeconds: number }
  >();

  const uniqueAllVisitors = new Set<string>();

  for (const e of events) {
    if (e.visitorId) uniqueAllVisitors.add(e.visitorId);

    const catKey = e.category || 'Wholesale Stock';
    const catAcc = categoryMap.get(catKey) || {
      category: catKey,
      views: 0,
      clicks: 0,
      whatsappOrders: 0,
      totalDwellSeconds: 0,
    };

    if (e.eventType === 'view') catAcc.views += 1;
    if (e.eventType === 'click') catAcc.clicks += 1;
    if (e.eventType === 'whatsapp_order') catAcc.whatsappOrders += 1;
    if (e.eventType === 'dwell') catAcc.totalDwellSeconds += Math.max(0, e.durationSeconds || 0);
    categoryMap.set(catKey, catAcc);

    const prodKey = e.productId || e.productName;
    if (!prodKey) continue;

    const prodAcc = productMap.get(prodKey) || {
      productId: e.productId || prodKey,
      productName: e.productName || 'Wholesale Item',
      category: catKey,
      views: 0,
      clicks: 0,
      whatsappOrders: 0,
      totalDwellSeconds: 0,
      visitors: new Set<string>(),
    };

    if (e.visitorId) prodAcc.visitors.add(e.visitorId);
    if (e.eventType === 'view') prodAcc.views += 1;
    if (e.eventType === 'click') prodAcc.clicks += 1;
    if (e.eventType === 'whatsapp_order') prodAcc.whatsappOrders += 1;
    if (e.eventType === 'dwell') prodAcc.totalDwellSeconds += Math.max(0, e.durationSeconds || 0);
    productMap.set(prodKey, prodAcc);
  }

  const products: ProductEngagementRow[] = Array.from(productMap.values())
    .map((p) => {
      const visitorCount = Math.max(p.visitors.size, p.views > 0 ? 1 : 0);
      const engagementScore =
        p.views * 1 + p.clicks * 3 + p.whatsappOrders * 8 + Math.round(p.totalDwellSeconds / 5);
      return {
        productId: p.productId,
        productName: p.productName,
        category: p.category,
        views: p.views,
        clicks: p.clicks,
        whatsappOrders: p.whatsappOrders,
        totalDwellSeconds: p.totalDwellSeconds,
        avgDwellSeconds: visitorCount > 0 ? Math.round(p.totalDwellSeconds / visitorCount) : 0,
        uniqueVisitors: p.visitors.size,
        engagementScore,
      };
    })
    .sort((a, b) => b.engagementScore - a.engagementScore);

  const categories: CategoryAttentionRow[] = Array.from(categoryMap.values())
    .map((c) => ({
      ...c,
      attentionScore:
        c.views * 1 + c.clicks * 3 + c.whatsappOrders * 8 + Math.round(c.totalDwellSeconds / 5),
    }))
    .sort((a, b) => b.attentionScore - a.attentionScore);

  // Build trend adapted to subscription timeframe (1d=4h buckets, 7d=daily, 30d=3-day buckets, 365d=monthly)
  const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const normalizedDays = windowDays <= 1 ? 1 : windowDays <= 7 ? 7 : windowDays <= 30 ? 30 : 365;
  let dailyTrend: DailyEngagementPoint[] = [];

  if (normalizedDays === 1) {
    // Last 24 hours in 6 x 4-hour intervals
    const now = Date.now();
    dailyTrend = Array.from({ length: 6 }, (_, i) => {
      const bucketEnd = now - (5 - i) * 4 * 3600000;
      const bucketStart = bucketEnd - 4 * 3600000;
      const endDt = new Date(bucketEnd);
      const label = i === 5 ? 'Now' : `${String(endDt.getHours()).padStart(2, '0')}:00`;
      const slice = events.filter((e) => {
        const ms = new Date(e.createdAt || 0).getTime();
        return ms >= bucketStart && ms <= bucketEnd;
      });
      const interactions = slice.filter((e) => e.eventType !== 'dwell').length;
      const dwellSec = slice
        .filter((e) => e.eventType === 'dwell')
        .reduce((acc, cur) => acc + (cur.durationSeconds || 0), 0);
      return {
        date: endDt.toISOString(),
        label,
        interactions,
        dwellMinutes: Number((dwellSec / 60).toFixed(1)),
      };
    });
  } else if (normalizedDays === 30) {
    // Last 30 days in 10 x 3-day buckets
    const now = Date.now();
    dailyTrend = Array.from({ length: 10 }, (_, i) => {
      const bucketEnd = now - (9 - i) * 3 * 86400000;
      const bucketStart = bucketEnd - 3 * 86400000;
      const endDt = new Date(bucketEnd);
      const label = i === 9 ? 'Today' : `${endDt.getMonth() + 1}/${endDt.getDate()}`;
      const slice = events.filter((e) => {
        const ms = new Date(e.createdAt || 0).getTime();
        return ms >= bucketStart && ms <= bucketEnd;
      });
      const interactions = slice.filter((e) => e.eventType !== 'dwell').length;
      const dwellSec = slice
        .filter((e) => e.eventType === 'dwell')
        .reduce((acc, cur) => acc + (cur.durationSeconds || 0), 0);
      return {
        date: endDt.toISOString().split('T')[0],
        label,
        interactions,
        dwellMinutes: Number((dwellSec / 60).toFixed(1)),
      };
    });
  } else if (normalizedDays === 365) {
    // Last 12 months
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    dailyTrend = Array.from({ length: 12 }, (_, i) => {
      const d = new Date();
      d.setMonth(d.getMonth() - (11 - i));
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const slice = events.filter((e) => (e.createdAt || '').startsWith(ym));
      const interactions = slice.filter((e) => e.eventType !== 'dwell').length;
      const dwellSec = slice
        .filter((e) => e.eventType === 'dwell')
        .reduce((acc, cur) => acc + (cur.durationSeconds || 0), 0);
      return {
        date: ym,
        label: monthNames[d.getMonth()],
        interactions,
        dwellMinutes: Number((dwellSec / 60).toFixed(1)),
      };
    });
  } else {
    // 7-day daily trend
    dailyTrend = Array.from({ length: 7 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (6 - i));
      const dateStr = d.toISOString().split('T')[0];
      const label = i === 6 ? 'Today' : daysOfWeek[d.getDay()];

      const dayEvents = events.filter((e) => (e.createdAt || '').startsWith(dateStr));
      const interactions = dayEvents.filter((e) => e.eventType !== 'dwell').length;
      const dwellSec = dayEvents
        .filter((e) => e.eventType === 'dwell')
        .reduce((acc, cur) => acc + (cur.durationSeconds || 0), 0);

      return {
        date: dateStr,
        label,
        interactions,
        dwellMinutes: Number((dwellSec / 60).toFixed(1)),
      };
    });
  }

  const totalDwellSeconds = events
    .filter((e) => e.eventType === 'dwell')
    .reduce((acc, cur) => acc + (cur.durationSeconds || 0), 0);

  return {
    summary: {
      totalVisitors: uniqueAllVisitors.size,
      totalInteractions: events.filter((e) => e.eventType !== 'dwell').length,
      totalWhatsappOrders: events.filter((e) => e.eventType === 'whatsapp_order').length,
      totalDwellSeconds,
      avgSessionSeconds:
        uniqueAllVisitors.size > 0 ? Math.round(totalDwellSeconds / uniqueAllVisitors.size) : 0,
    },
    products,
    categories,
    dailyTrend,
    suggestions: generateTraderSuggestions(products, categories, totalDwellSeconds),
  };
}

export interface TraderSuggestion {
  id: string;
  priority: 'high' | 'medium' | 'tip';
  title: string;
  detail: string;
  actionLabel: string;
  actionHref: string;
}

export function generateTraderSuggestions(
  products: ProductEngagementRow[],
  categories: CategoryAttentionRow[],
  totalDwellSeconds: number
): TraderSuggestion[] {
  const suggestions: TraderSuggestion[] = [];

  if (products.length === 0) {
    suggestions.push({
      id: 'no-traffic',
      priority: 'tip',
      title: 'Start Collecting Buyer Attention Data',
      detail:
        'Share your Storefront link or print your Shop QR Poster on WhatsApp Status so Chinux can track which goods buyers linger on longest.',
      actionLabel: 'Broadcast Stock Now',
      actionHref: '/catalog',
    });
    return suggestions;
  }

  // 1. High dwell / interest but zero WhatsApp orders yet -> Conversion opportunity
  const highInterestNoOrder = products.find(
    (p) => (p.totalDwellSeconds >= 20 || p.views + p.clicks >= 3) && p.whatsappOrders === 0
  );
  if (highInterestNoOrder) {
    suggestions.push({
      id: 'convert-high-dwell',
      priority: 'high',
      title: `High Interest on "${highInterestNoOrder.productName}" Without Orders`,
      detail: `Buyers spent ${highInterestNoOrder.totalDwellSeconds}s viewing this item (${highInterestNoOrder.views + highInterestNoOrder.clicks} taps) without tapping Order. Try clarifying carton quantity, adding a short product video, or running a limited-time wholesale discount.`,
      actionLabel: 'Update Product / Post Flyer',
      actionHref: '/catalog',
    });
  }

  // 2. Top converting product -> Push harder on WhatsApp Status
  const topSeller = [...products].sort((a, b) => b.whatsappOrders - a.whatsappOrders)[0];
  if (topSeller && topSeller.whatsappOrders > 0) {
    suggestions.push({
      id: 'promote-winner',
      priority: 'high',
      title: `Double Down on "${topSeller.productName}"`,
      detail: `This item is leading with ${topSeller.whatsappOrders} WhatsApp order tap${topSeller.whatsappOrders === 1 ? '' : 's'} and ${topSeller.totalDwellSeconds}s total viewing time. Feature it as Slide #1 in your next WhatsApp Status broadcast and verify stock count stays high.`,
      actionLabel: 'Feature in Broadcast',
      actionHref: '/catalog',
    });
  }

  // 3. Top engaged category -> Restock signal
  const topCat = categories[0];
  if (topCat) {
    suggestions.push({
      id: 'restock-category',
      priority: 'medium',
      title: `"${topCat.category}" Has the Highest Buyer Attention`,
      detail: `${topCat.category} leads your storefront with ${topCat.views + topCat.clicks} interactions and ${Math.round(topCat.totalDwellSeconds / 60)}m ${topCat.totalDwellSeconds % 60}s buyer viewing time. Consider restocking fresh varieties in this category.`,
      actionLabel: 'Add Stock in Category',
      actionHref: '/catalog',
    });
  }

  // 4. Low dwell item -> Needs better visuals or pricing clarity
  const lowDwellItem = products.find(
    (p) => p.views + p.clicks >= 2 && p.avgDwellSeconds < 8 && p.whatsappOrders === 0
  );
  if (lowDwellItem && lowDwellItem.productId !== highInterestNoOrder?.productId) {
    suggestions.push({
      id: 'improve-visuals',
      priority: 'tip',
      title: `Boost Visual Appeal on "${lowDwellItem.productName}"`,
      detail: `Visitors leave "${lowDwellItem.productName}" quickly (avg ${lowDwellItem.avgDwellSeconds}s). Uploading a brighter photo or 10-second unboxing video typically increases buyer dwell time.`,
      actionLabel: 'Edit Stock Media',
      actionHref: '/catalog',
    });
  }

  if (totalDwellSeconds > 0 && suggestions.length === 0) {
    suggestions.push({
      id: 'keep-posting',
      priority: 'tip',
      title: 'Steady Storefront Momentum',
      detail:
        'Buyers are actively browsing your catalog. Keep posting daily status flyers with your storefront QR link to convert views into waybill orders.',
      actionLabel: 'Open Broadcast Studio',
      actionHref: '/catalog',
    });
  }

  return suggestions;
}
