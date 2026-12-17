// Adaptive 10–15+ day trader workflow habit engine.
// Learns which workspace section a trader uses most consistently over an extended period,
// prompts them to jump straight there to eliminate friction, promotes to automatic opening
// when the pattern holds steady, and gracefully steps back if the trader drifts away.

export interface WorkspaceSectionMeta {
  path: string;
  label: string;
  shortLabel: string;
}

export const WORKSPACE_SECTIONS: WorkspaceSectionMeta[] = [
  { path: '/catalog', label: 'Wholesale Catalog', shortLabel: 'Catalog' },
  { path: '/ugwo', label: 'Ugwo Credit Ledger', shortLabel: 'Ugwo Ledger' },
  { path: '/new', label: 'Create Waybill', shortLabel: 'New Waybill' },
  { path: '/waybill', label: 'Waybill Tracker', shortLabel: 'Waybills' },
  { path: '/logbook', label: 'Daily Sales Logbook', shortLabel: 'Logbook' },
  { path: '/stats', label: 'Stats Chart', shortLabel: 'Stats Chart' },
  { path: '/customers', label: 'Customer CRM', shortLabel: 'Customers' },
  { path: '/logistics', label: 'Logistics Partners', shortLabel: 'Logistics' },
  { path: '/intelligence', label: 'Customer Intelligence', shortLabel: 'Intelligence' },
];

export interface HabitProfile {
  firstSeenAt: string;
  activeDayKeys: string[];
  sectionCounts: Record<string, number>;
  recentVisits: string[];
  dominantSection: string | null;
  acceptedCount: number;
  dismissedCount: number;
  autoModeEnabled: boolean;
  driftDetected: boolean;
  cooldownUntil?: string;
}

export interface HabitEvaluation {
  status: 'learning' | 'prompt' | 'auto' | 'drifted';
  daysUsingApp: number;
  section?: WorkspaceSectionMeta;
  sharePercent?: number;
  autoEnabled: boolean;
}

const HABIT_STORAGE_KEY = 'chinux_habit_profile';
const MIN_EXTENDED_DAYS = 10; // 10–15 day extended usage threshold

function getTodayKey(): string {
  return new Date().toISOString().split('T')[0];
}

export function matchWorkspaceSection(pathname: string): WorkspaceSectionMeta | null {
  if (!pathname) return null;
  for (const sec of WORKSPACE_SECTIONS) {
    if (pathname === sec.path || pathname.startsWith(sec.path + '/')) {
      return sec;
    }
  }
  return null;
}

export function loadHabitProfile(): HabitProfile {
  const nowIso = new Date().toISOString();
  const today = getTodayKey();
  const fallback: HabitProfile = {
    firstSeenAt: nowIso,
    activeDayKeys: [today],
    sectionCounts: {},
    recentVisits: [],
    dominantSection: null,
    acceptedCount: 0,
    dismissedCount: 0,
    autoModeEnabled: false,
    driftDetected: false,
  };

  if (typeof window === 'undefined') return fallback;
  try {
    const raw = localStorage.getItem(HABIT_STORAGE_KEY);
    if (!raw) {
      localStorage.setItem(HABIT_STORAGE_KEY, JSON.stringify(fallback));
      return fallback;
    }
    const parsed = JSON.parse(raw);
    return {
      ...fallback,
      ...parsed,
      activeDayKeys: Array.isArray(parsed.activeDayKeys) ? parsed.activeDayKeys : [today],
      sectionCounts:
        parsed.sectionCounts && typeof parsed.sectionCounts === 'object' ? parsed.sectionCounts : {},
      recentVisits: Array.isArray(parsed.recentVisits) ? parsed.recentVisits : [],
    };
  } catch {
    return fallback;
  }
}

function saveHabitProfile(profile: HabitProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(HABIT_STORAGE_KEY, JSON.stringify(profile));
  } catch {}
}

export function getDaysUsingApp(profile: HabitProfile): number {
  const firstMs = new Date(profile.firstSeenAt || Date.now()).getTime();
  const calendarDays = Number.isNaN(firstMs)
    ? 0
    : Math.floor((Date.now() - firstMs) / 86400000);
  return Math.max(calendarDays, profile.activeDayKeys.length);
}

/**
 * Records a visit to any workspace section, evaluates natural habit formation (10-15+ days),
 * promotes steady patterns to automatic opening, and disables auto-mode immediately if the user drifts away.
 */
export function recordHabitSectionVisit(pathname: string): void {
  if (typeof window === 'undefined') return;

  const profile = loadHabitProfile();
  const today = getTodayKey();
  if (!profile.activeDayKeys.includes(today)) {
    profile.activeDayKeys = [...profile.activeDayKeys.slice(-89), today];
  }

  const matched = matchWorkspaceSection(pathname);
  if (!matched) {
    saveHabitProfile(profile);
    return;
  }

  profile.sectionCounts[matched.path] = (profile.sectionCounts[matched.path] || 0) + 1;
  profile.recentVisits = [...profile.recentVisits, matched.path].slice(-24);

  const daysUsingApp = getDaysUsingApp(profile);
  const recentWindow = profile.recentVisits.slice(-15);

  // Check for drift away from previously established dominant section
  if (profile.dominantSection && recentWindow.length >= 6) {
    const recent8 = profile.recentVisits.slice(-8);
    const last4 = profile.recentVisits.slice(-4);
    const domCount8 = recent8.filter((p) => p === profile.dominantSection).length;
    const domShare8 = domCount8 / recent8.length;
    const hitsInLast4 = last4.filter((p) => p === profile.dominantSection).length;

    if (domShare8 < 0.3 || hitsInLast4 === 0) {
      // User drifted away from their previous routine — stop acting automatically
      profile.autoModeEnabled = false;
      profile.driftDetected = true;
      profile.dominantSection = null;
      profile.acceptedCount = 0;
    }
  }

  // Re-evaluate strongest current pattern in recent 15 visits
  if (daysUsingApp >= MIN_EXTENDED_DAYS && recentWindow.length >= 8) {
    const counts: Record<string, number> = {};
    for (const p of recentWindow) {
      counts[p] = (counts[p] || 0) + 1;
    }
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    if (sorted.length > 0) {
      const [topPath, topCount] = sorted[0];
      const share = topCount / recentWindow.length;

      if (share >= 0.4) {
        if (profile.dominantSection && profile.dominantSection !== topPath) {
          // Pattern shifted to a new primary section; reset acceptance so we prompt before auto-acting
          profile.acceptedCount = 0;
          profile.autoModeEnabled = false;
        }
        profile.dominantSection = topPath;
        profile.driftDetected = false;

        // If user keeps up the pattern over ~12–15+ days (or accepted shortcut + high consistency), act automatically
        const autoBySustainedHabit =
          daysUsingApp >= 12 && recentWindow.length >= 12 && share >= 0.45 && profile.dismissedCount === 0;
        const autoByConfirmation = profile.acceptedCount >= 1 && share >= 0.4;

        if (autoBySustainedHabit || autoByConfirmation) {
          profile.autoModeEnabled = true;
        }
      }
    }
  }

  saveHabitProfile(profile);
}

export function evaluateUserHabit(): HabitEvaluation {
  const profile = loadHabitProfile();
  const daysUsingApp = getDaysUsingApp(profile);

  if (profile.driftDetected && !profile.dominantSection) {
    return { status: 'drifted', daysUsingApp, autoEnabled: false };
  }

  if (daysUsingApp < MIN_EXTENDED_DAYS || !profile.dominantSection) {
    return { status: 'learning', daysUsingApp, autoEnabled: false };
  }

  const recentWindow = profile.recentVisits.slice(-15);
  if (recentWindow.length < 8) {
    return { status: 'learning', daysUsingApp, autoEnabled: false };
  }

  const sectionMeta = WORKSPACE_SECTIONS.find((s) => s.path === profile.dominantSection);
  if (!sectionMeta) {
    return { status: 'learning', daysUsingApp, autoEnabled: false };
  }

  const domCount = recentWindow.filter((p) => p === profile.dominantSection).length;
  const share = domCount / recentWindow.length;
  const sharePercent = Math.round(share * 100);

  if (share < 0.35) {
    return { status: 'drifted', daysUsingApp, autoEnabled: false };
  }

  if (profile.autoModeEnabled) {
    return {
      status: 'auto',
      daysUsingApp,
      section: sectionMeta,
      sharePercent,
      autoEnabled: true,
    };
  }

  if (profile.cooldownUntil && new Date(profile.cooldownUntil).getTime() > Date.now()) {
    return { status: 'learning', daysUsingApp, autoEnabled: false };
  }

  return {
    status: 'prompt',
    daysUsingApp,
    section: sectionMeta,
    sharePercent,
    autoEnabled: false,
  };
}

export function confirmHabitShortcut(path: string): void {
  const profile = loadHabitProfile();
  profile.dominantSection = path;
  profile.acceptedCount += 1;
  profile.driftDetected = false;
  profile.cooldownUntil = undefined;
  profile.autoModeEnabled = true;
  saveHabitProfile(profile);
}

export function dismissHabitShortcut(pauseDays = 3): void {
  const profile = loadHabitProfile();
  profile.dismissedCount += 1;
  profile.autoModeEnabled = false;
  profile.cooldownUntil = new Date(Date.now() + pauseDays * 86400000).toISOString();
  saveHabitProfile(profile);
}

export function pauseAutoHabitOnDrift(): void {
  const profile = loadHabitProfile();
  profile.autoModeEnabled = false;
  profile.driftDetected = true;
  profile.cooldownUntil = new Date(Date.now() + 5 * 86400000).toISOString();
  saveHabitProfile(profile);
}
