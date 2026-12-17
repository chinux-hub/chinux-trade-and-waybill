'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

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

  return null;
};
