export interface AppSectionEventInput {
  section: string;
  visitorId: string;
  durationSeconds: number;
  createdAt: string;
}

export const memoryAppSectionEvents: AppSectionEventInput[] = [];

export function pushMemoryAppSectionEvent(evt: AppSectionEventInput): void {
  memoryAppSectionEvents.push(evt);
  if (memoryAppSectionEvents.length > 5000) {
    memoryAppSectionEvents.splice(0, memoryAppSectionEvents.length - 5000);
  }
}

export interface AppSectionUsageRow {
  section: string;
  label: string;
  visits: number;
  totalSeconds: number;
  avgSeconds: number;
  uniqueUsers: number;
}

const SECTION_LABELS: Record<string, string> = {
  '/dashboard': 'Oga Dashboard',
  '/new': 'New Waybill Dispatch',
  '/waybill': 'Waybills & Tracking',
  '/catalog': 'Stock Catalog & Broadcast',
  '/logbook': 'Daily Sales Logbook',
  '/ugwo': 'Ugwo Debt Hub',
  '/stats': 'Stats Chart',
  '/intelligence': 'Customer Intelligence',
  '/customers': 'Customers CRM',
  '/logistics': 'Drivers & Logistics',
  '/audit': 'Audit Logs',
  '/settings': 'Shop Settings',
  '/store': 'Customer Storefront',
  '/welcome': 'Landing Page',
};

export function normalizeAppSection(pathname?: string | null): string {
  if (!pathname) return '/dashboard';
  const clean = pathname.split('?')[0].trim();
  if (clean.startsWith('/waybill/')) return '/waybill';
  return clean || '/';
}

export function aggregateAppSectionEvents(events: AppSectionEventInput[]): AppSectionUsageRow[] {
  const map = new Map<
    string,
    { section: string; visits: number; totalSeconds: number; users: Set<string> }
  >();

  for (const e of events) {
    const sec = normalizeAppSection(e.section);
    // Exclude admin and auth internal pages from trader section stats
    if (sec.startsWith('/admin') || sec.startsWith('/api')) continue;

    const acc = map.get(sec) || {
      section: sec,
      visits: 0,
      totalSeconds: 0,
      users: new Set<string>(),
    };
    acc.visits += 1;
    acc.totalSeconds += Math.max(0, e.durationSeconds || 0);
    if (e.visitorId) acc.users.add(e.visitorId);
    map.set(sec, acc);
  }

  return Array.from(map.values())
    .map((item) => ({
      section: item.section,
      label: SECTION_LABELS[item.section] || item.section,
      visits: item.visits,
      totalSeconds: item.totalSeconds,
      avgSeconds: item.visits > 0 ? Math.round(item.totalSeconds / item.visits) : 0,
      uniqueUsers: item.users.size,
    }))
    .sort((a, b) => b.avgSeconds - a.avgSeconds || b.totalSeconds - a.totalSeconds);
}
