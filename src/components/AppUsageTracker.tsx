'use client';

import React, { useEffect, useRef, useState } from 'react';
import { usePathname } from 'next/navigation';
import { Sparkles, X } from 'lucide-react';
import { pauseAutoHabitOnDrift, recordHabitSectionVisit } from '@/lib/habitEngine';

function getAppVisitorId(): string {
  if (typeof document === 'undefined') return 'anon';
  const match = document.cookie.match(/(?:^|;\s*)chinux_visitor_id=([^;]+)/);
  if (match && match[1]) return decodeURIComponent(match[1]);
  const newId = 'vis_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
  document.cookie = `chinux_visitor_id=${encodeURIComponent(newId)}; path=/; max-age=2592000; SameSite=Lax`;
  return newId;
}

export const AppUsageTracker: React.FC = () => {
  const pathname = usePathname();
  const activeSectionRef = useRef<string>(pathname || '/');
  const startTimeRef = useRef<number>(Date.now());
  const [autoBannerLabel, setAutoBannerLabel] = useState<string | null>(null);

  const flushDuration = (section: string, useBeacon: boolean) => {
    const elapsedSec = Math.round((Date.now() - startTimeRef.current) / 1000);
    startTimeRef.current = Date.now();
    if (elapsedSec < 2 || section.startsWith('/admin')) return;

    const payload = JSON.stringify({
      section,
      visitorId: getAppVisitorId(),
      durationSeconds: elapsedSec,
    });

    if (useBeacon && typeof navigator !== 'undefined' && navigator.sendBeacon) {
      const blob = new Blob([payload], { type: 'application/json' });
      navigator.sendBeacon('/api/analytics/app-usage', blob);
      return;
    }

    fetch('/api/analytics/app-usage', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: payload,
      keepalive: true,
    }).catch(() => {});
  };

  useEffect(() => {
    const prev = activeSectionRef.current;
    const next = pathname || '/';
    if (prev && prev !== next) {
      flushDuration(prev, false);
    }
    activeSectionRef.current = next;
    startTimeRef.current = Date.now();

    // Update 10-15 day adaptive workflow habit engine
    recordHabitSectionVisit(next);

    // Show non-intrusive pill if user was auto-navigated to their primary workspace on this session
    try {
      const autoPath = sessionStorage.getItem('chinux_habit_auto_opened');
      const autoLabel = sessionStorage.getItem('chinux_habit_auto_label');
      if (autoPath && autoLabel && next === autoPath && !sessionStorage.getItem('chinux_habit_banner_seen')) {
        setAutoBannerLabel(autoLabel);
        sessionStorage.setItem('chinux_habit_banner_seen', '1');
      } else {
        setAutoBannerLabel(null);
      }
    } catch {}
  }, [pathname]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flushDuration(activeSectionRef.current, true);
      } else {
        startTimeRef.current = Date.now();
      }
    };

    const handlePageHide = () => {
      flushDuration(activeSectionRef.current, true);
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('pagehide', handlePageHide);
    return () => {
      flushDuration(activeSectionRef.current, true);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  if (!autoBannerLabel) return null;

  return (
    <div className="fixed bottom-4 left-4 z-40 max-w-xs px-3.5 py-2.5 rounded-2xl bg-navy-900/95 text-white border border-emerald-500/40 shadow-xl backdrop-blur-md text-[11px] flex items-center gap-2.5 animate-fadeIn">
      <Sparkles className="w-4 h-4 text-emerald-400 shrink-0" />
      <div className="flex-1 leading-snug">
        <span className="font-bold">Auto-opened {autoBannerLabel}</span> based on your routine.{' '}
        <button
          type="button"
          onClick={() => {
            pauseAutoHabitOnDrift();
            setAutoBannerLabel(null);
          }}
          className="underline text-amber-300 font-bold ml-1"
        >
          Pause
        </button>
      </div>
      <button
        type="button"
        onClick={() => setAutoBannerLabel(null)}
        className="text-slate-400 hover:text-white p-0.5"
        aria-label="Close notice"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
