'use client';

import React, { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { BellRing, Share2, Volume2, X, Clock } from 'lucide-react';
import { storage } from '@/lib/storage';

/**
 * Plays a short synthesized TradeBill alarm chime via Web Audio API (zero external audio file needed).
 */
export function playTradeBillAlarmTone(): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [880, 1174.66, 880, 1318.51]; // A5 -> D6 -> A5 -> E6 chime
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, ctx.currentTime + idx * 0.18);
      gain.gain.setValueAtTime(0.001, ctx.currentTime + idx * 0.18);
      gain.gain.exponentialRampToValueAtTime(0.22, ctx.currentTime + idx * 0.18 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + idx * 0.18 + 0.16);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(ctx.currentTime + idx * 0.18);
      osc.stop(ctx.currentTime + idx * 0.18 + 0.17);
    });
  } catch {
    // Browser autoplay policies may mute audio until interaction
  }
}

export async function showTradeBillStatusNotification(businessName?: string): Promise<void> {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  const targetUrl = '/catalog?broadcast=1';
  const title = 'Chinux TradeBill • Post Status Reminder';
  const body = `Tap here to open TradeBill and post ${businessName || 'your wholesale products'} on WhatsApp Status!`;

  try {
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.ready;
      if (reg && reg.showNotification) {
        await reg.showNotification(title, {
          body,
          icon: '/chinux-logo.png',
          badge: '/icons/icon-192.png',
          tag: 'chinux-status-alarm',
          data: { url: targetUrl },
        });
        return;
      }
    }
    const notif = new Notification(title, { body, icon: '/chinux-logo.png' });
    notif.onclick = () => {
      window.focus();
      window.location.href = targetUrl;
    };
  } catch {
    // Fallback cleanly
  }
}

export const StatusAlarmManager: React.FC = () => {
  const router = useRouter();
  const [activeAlarmTime, setActiveAlarmTime] = useState<string | null>(null);
  const [snoozeUntil, setSnoozeUntil] = useState<number | null>(null);
  const soundLoopRef = useRef<NodeJS.Timeout | null>(null);

  const stopSoundLoop = () => {
    if (soundLoopRef.current) {
      clearInterval(soundLoopRef.current);
      soundLoopRef.current = null;
    }
  };

  useEffect(() => {
    const checkAlarm = () => {
      const user = storage.getCurrentUser();
      if (!user) return;

      const profile = storage.getProfile();
      const settings = profile.messagingSettings;
      if (!settings || settings.dailyStatusReminder === false) return;

      const now = new Date();
      if (snoozeUntil && Date.now() >= snoozeUntil) {
        setSnoozeUntil(null);
        triggerAlarm('Snoozed Alarm', settings.statusAlarmSoundEnabled !== false, profile.businessName);
        return;
      }

      const hh = String(now.getHours()).padStart(2, '0');
      const mm = String(now.getMinutes()).padStart(2, '0');
      const currentHm = `${hh}:${mm}`;
      const todayKey = `${now.toISOString().split('T')[0]}_${currentHm}`;

      const alarmTimes = Array.from(
        new Set([
          ...(settings.statusAlarmTimes || []),
          ...(settings.dailyStatusReminderTime ? [settings.dailyStatusReminderTime] : []),
        ])
      );

      if (!alarmTimes.includes(currentHm)) return;

      try {
        const lastFired = localStorage.getItem('chinux_last_alarm_fired');
        if (lastFired === todayKey) return;
        localStorage.setItem('chinux_last_alarm_fired', todayKey);
      } catch {}

      triggerAlarm(currentHm, settings.statusAlarmSoundEnabled !== false, profile.businessName);
    };

    const triggerAlarm = (timeLabel: string, withSound: boolean, businessName?: string) => {
      setActiveAlarmTime(timeLabel);
      showTradeBillStatusNotification(businessName);

      if (withSound) {
        playTradeBillAlarmTone();
        stopSoundLoop();
        soundLoopRef.current = setInterval(() => {
          playTradeBillAlarmTone();
        }, 2500);
      }
    };

    checkAlarm();
    const timer = setInterval(checkAlarm, 15000);
    return () => {
      clearInterval(timer);
      stopSoundLoop();
    };
  }, [snoozeUntil]);

  if (!activeAlarmTime) return null;

  const handleStopAndPost = () => {
    stopSoundLoop();
    setActiveAlarmTime(null);
    router.push('/catalog?broadcast=1');
  };

  const handleSnooze = () => {
    stopSoundLoop();
    setActiveAlarmTime(null);
    setSnoozeUntil(Date.now() + 10 * 60 * 1000);
  };

  const handleDismiss = () => {
    stopSoundLoop();
    setActiveAlarmTime(null);
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4 animate-fadeIn">
      <div className="w-full max-w-md rounded-3xl bg-gradient-to-br from-emerald-950 via-slate-900 to-navy-950 border-2 border-emerald-400 p-6 text-white shadow-2xl space-y-5 text-center">
        <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/50 text-emerald-300 flex items-center justify-center mx-auto animate-bounce">
          <BellRing className="w-8 h-8" />
        </div>

        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-300 text-[10px] font-black uppercase tracking-wider">
            <Volume2 className="w-3.5 h-3.5" />
            <span>TradeBill Status Alarm • {activeAlarmTime}</span>
          </div>
          <h3 className="text-xl font-black">Time to Post Your Goods on Status!</h3>
          <p className="text-xs text-slate-300 leading-relaxed">
            Your scheduled reminder is ringing. Upload today&apos;s wholesale products and storefront link to your WhatsApp Status before customers buy elsewhere.
          </p>
        </div>

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            onClick={handleStopAndPost}
            className="w-full py-3.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-2xl shadow-lg flex items-center justify-center gap-2 transition-all active:scale-95"
          >
            <Share2 className="w-4 h-4" />
            <span>Stop Alarm & Post Status Now</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleSnooze}
              className="py-2.5 bg-white/10 hover:bg-white/20 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-1.5"
            >
              <Clock className="w-3.5 h-3.5" />
              <span>Snooze 10 min</span>
            </button>
            <button
              type="button"
              onClick={handleDismiss}
              className="py-2.5 bg-rose-950/70 hover:bg-rose-900 border border-rose-700/60 text-rose-200 font-bold text-xs rounded-xl flex items-center justify-center gap-1.5"
            >
              <X className="w-3.5 h-3.5" />
              <span>Stop Alarm</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
