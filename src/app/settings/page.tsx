'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { Settings, ShieldCheck, ShieldAlert, Building2, CreditCard, Save, ArrowLeft, CheckCircle2, UserPlus, Share2, Copy, Smartphone, Sparkles, MessageSquare, Send, Bell, Palette, ShoppingBag, Sun, Moon, Heart, Upload, Plus, Trash2, Volume2, BellRing } from 'lucide-react';
import { storage } from '@/lib/storage';
import { TraderProfile, OgaPermissions, AutoMessagingSettings } from '@/types';
import { StorefrontQrCard } from '@/components/StorefrontQrCard';
import { playTradeBillAlarmTone, showTradeBillStatusNotification } from '@/components/StatusAlarmManager';
import { scanMediaFileClient } from '@/lib/mediaSecurity';
import { createEncapsulatedStorefrontUrl } from '@/lib/storefrontSync';

export default function SettingsPage() {
  const [profile, setProfile] = useState<TraderProfile>(storage.getProfile());
  const [isSaved, setIsSaved] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [newAlarmTime, setNewAlarmTime] = useState('14:00');
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [logoError, setLogoError] = useState('');
  const [shortQrUrl, setShortQrUrl] = useState('');

  useEffect(() => {
    const p = storage.getProfile();
    setProfile(p);
    if (typeof window !== 'undefined' && (p.businessName || p.phone)) {
      createEncapsulatedStorefrontUrl(window.location.origin, p)
        .then((u) => setShortQrUrl(u))
        .catch(() => {});
    }
  }, []);

  const isApprentice = profile.activeRole === 'apprentice' || profile.isApprenticeAccount;

  const handleTogglePermission = (key: keyof OgaPermissions) => {
    // Security check: Apprentices cannot alter Oga permissions
    if (isApprentice) return;
    setProfile((prev) => ({
      ...prev,
      permissions: {
        ...prev.permissions,
        [key]: !prev.permissions[key],
      },
    }));
  };

  const messagingSettings: AutoMessagingSettings = profile.messagingSettings || {
    mode: 'auto',
    channel: 'both',
    autoStatusUpdates: true,
    autoWaybillDispatch: true,
    autoUgwoReminders: true,
    dailyStatusReminder: true,
    dailyStatusReminderTime: '08:30',
    statusAlarmTimes: ['08:30'],
    statusAlarmSoundEnabled: true,
  };

  const handleUpdateMessaging = <K extends keyof AutoMessagingSettings>(key: K, value: AutoMessagingSettings[K]) => {
    setProfile((prev) => ({
      ...prev,
      messagingSettings: {
        ...(prev.messagingSettings || {
          mode: 'auto',
          channel: 'both',
          autoStatusUpdates: true,
          autoWaybillDispatch: true,
          autoUgwoReminders: true,
          dailyStatusReminder: true,
          dailyStatusReminderTime: '08:30',
          statusAlarmTimes: ['08:30'],
          statusAlarmSoundEnabled: true,
        }),
        [key]: value,
      },
    }));
  };

  const handleAddAlarmTime = () => {
    if (!newAlarmTime) return;
    const existing = messagingSettings.statusAlarmTimes || [messagingSettings.dailyStatusReminderTime || '08:30'];
    if (existing.includes(newAlarmTime)) return;
    const updated = [...existing, newAlarmTime].sort();
    handleUpdateMessaging('statusAlarmTimes', updated);
  };

  const handleRemoveAlarmTime = (timeToRemove: string) => {
    const existing = messagingSettings.statusAlarmTimes || [];
    const updated = existing.filter((t) => t !== timeToRemove);
    handleUpdateMessaging('statusAlarmTimes', updated.length > 0 ? updated : ['08:30']);
  };

  const handleTestAlarm = async () => {
    playTradeBillAlarmTone();
    if (typeof window !== 'undefined' && 'Notification' in window) {
      if (Notification.permission === 'default') {
        await Notification.requestPermission();
      }
      await showTradeBillStatusNotification(profile.businessName);
    }
  };

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    setLogoError('');
    const scan = await scanMediaFileClient(file, { allowVideo: false, maxImageMB: 5 });
    if (!scan.safe) {
      setLogoError(scan.reason || 'Logo image rejected by security scan.');
      input.value = '';
      return;
    }

    setIsUploadingLogo(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload-image', { method: 'POST', body: formData });
      const data = await res.json();
      if (res.ok && data?.publicUrl) {
        setProfile((prev) => ({ ...prev, brandLogoUrl: data.publicUrl }));
        setIsUploadingLogo(false);
        return;
      }
    } catch {}

    // Fallback to compact local DataURL
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfile((prev) => ({ ...prev, brandLogoUrl: reader.result as string }));
      }
      setIsUploadingLogo(false);
    };
    reader.readAsDataURL(file);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    storage.saveProfile(profile);

    // Sync storefront theme override so it immediately reflects on /store
    if (profile.storefrontTheme) {
      try {
        localStorage.setItem('chinux_storefront_theme_override', profile.storefrontTheme);
      } catch (e) {}
    }

    // Publish updated profile, brand logo and theme to cloud registry
    fetch('/api/store/data', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        businessName: profile.businessName,
        phone: profile.phone,
        marketHub: profile.marketLocation,
        storefrontTheme: profile.storefrontTheme,
        brandLogoUrl: profile.brandLogoUrl || '',
        catalog: storage.getCatalog(),
      }),
    }).catch(() => {});

    storage.addAuditLog({
      id: 'audit-' + Date.now(),
      timestamp: new Date().toISOString(),
      actorName: 'Oga Chinua',
      actorRole: 'oga',
      actionType: 'SETTINGS_CHANGED',
      description: 'Updated shop bank details and apprentice permissions.',
    });
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
    window.dispatchEvent(new Event('chinux_role_changed'));
    window.dispatchEvent(new Event('chinux_data_updated'));
  };

  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://chinux.ng';
  const inviteCode = profile.inviteCode || 'NWABOYI-4192';
  const joinLink = `${origin}/join?code=${inviteCode}`;

  const handleCopyInvite = () => {
    navigator.clipboard.writeText(joinLink);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2500);
  };

  const handleWhatsAppInvite = () => {
    const text = encodeURIComponent(
      `Ndị nkem! Hook up to ${profile.businessName} on Chinux as an apprentice:\n${joinLink}\n\nInvitation Code: *${inviteCode}*`
    );
    window.open(`https://api.whatsapp.com/send?text=${text}`, '_blank');
  };

  return (
    <div className="space-y-6 animate-fadeIn pb-12 max-w-3xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Settings className="w-6 h-6 text-emerald-600" />
            Shop Settings & Oga Access Controls
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Configure bank account for customer payments, apprentice invitation links, and permission rules.
          </p>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Dashboard</span>
        </Link>
      </div>

      <form onSubmit={handleSave} className="space-y-6 text-xs">
        {/* ⏰ TradeBill Status Posting Reminder & Scheduled Alarm (Top-Level Quick Access) */}
        <div
          id="alarm"
          className="p-6 rounded-3xl bg-white dark:bg-navy-900 border-2 border-purple-400/50 dark:border-purple-700/60 shadow-sm space-y-4 scroll-mt-20"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
              <BellRing className="w-5 h-5 text-purple-600" />
              <span>Status Posting Reminder & Alarm Settings</span>
            </div>
            <label className="inline-flex items-center gap-2 cursor-pointer">
              <span className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                {(messagingSettings.dailyStatusReminder ?? true) ? 'Active' : 'Paused'}
              </span>
              <input
                type="checkbox"
                checked={messagingSettings.dailyStatusReminder ?? true}
                onChange={(e) => handleUpdateMessaging('dailyStatusReminder', e.target.checked)}
                className="w-4 h-4 accent-purple-600 rounded cursor-pointer"
              />
            </label>
          </div>

          <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
            Receive messages and scheduled ring alarms from TradeBill reminding you to post your products on WhatsApp Status. Toggle on/off anytime.
          </p>

          {(messagingSettings.dailyStatusReminder ?? true) && (
            <div className="p-4 rounded-2xl bg-purple-50/60 dark:bg-purple-950/25 border border-purple-200/70 dark:border-purple-800/50 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-slate-800 dark:text-slate-200 flex items-center gap-1.5">
                  <Volume2 className="w-4 h-4 text-emerald-600" />
                  <span>Ring Like an Alarm at Scheduled Times</span>
                </span>
                <input
                  type="checkbox"
                  checked={messagingSettings.statusAlarmSoundEnabled ?? true}
                  onChange={(e) => handleUpdateMessaging('statusAlarmSoundEnabled', e.target.checked)}
                  className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
                />
              </div>

              <div className="space-y-2 pt-1">
                <span className="text-[10px] font-bold uppercase text-slate-500 block">
                  Your Specified Alarm Times
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {(messagingSettings.statusAlarmTimes || [messagingSettings.dailyStatusReminderTime || '08:30']).map((t) => (
                    <span
                      key={t}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xl bg-white dark:bg-navy-900 border border-purple-200 dark:border-purple-800 text-xs font-mono font-bold text-purple-700 dark:text-purple-300"
                    >
                      <span>{t}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveAlarmTime(t)}
                        className="text-slate-400 hover:text-rose-500"
                        title="Remove alarm time"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="time"
                    value={newAlarmTime}
                    onChange={(e) => setNewAlarmTime(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-xs font-mono font-bold text-slate-900 dark:text-white"
                  />
                  <button
                    type="button"
                    onClick={handleAddAlarmTime}
                    className="px-3 py-1.5 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Alarm Time</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleTestAlarm}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                    <span>Test Ringtone & Alert</span>
                  </button>
                  <button
                    type="submit"
                    className="ml-auto px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 text-[11px] font-extrabold flex items-center gap-1"
                  >
                    <Save className="w-3 h-3" />
                    <span>Save Alarm</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Apprentice (Nwaboyi) Invitation Hub */}
        <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
              <UserPlus className="w-5 h-5 text-emerald-600" />
              <span>Apprentice Invitation & Join Portal</span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
              Active Oga Hub
            </span>
          </div>

          <p className="text-xs text-slate-500">
            Share this link or invitation code with your sales boys so they can connect to your business on their phones. Their role is strictly locked to apprentice mode without master cost visibility.
          </p>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <span className="text-[10px] text-slate-400 font-bold uppercase tracking-wider block">
                Master Shop Code
              </span>
              <span className="text-lg font-black font-mono text-emerald-700 dark:text-emerald-400">
                {inviteCode}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyInvite}
                className="px-3.5 py-2 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 font-bold text-xs flex items-center gap-1.5 shadow-sm hover:border-emerald-500 transition-all"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>{copiedCode ? 'Copied!' : 'Copy Join Link'}</span>
              </button>

              <button
                type="button"
                onClick={handleWhatsAppInvite}
                className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-md shadow-emerald-600/20 transition-all active:scale-95"
              >
                <Share2 className="w-3.5 h-3.5" />
                <span>Send to Apprentice via WhatsApp</span>
              </button>
            </div>
          </div>
        </div>

        {/* Oga Sovereignty & Apprentice Privacy Toggles */}
        {isApprentice ? (
          <div className="p-6 rounded-3xl bg-amber-500/10 border border-amber-500/30 text-amber-300 shadow-sm space-y-2">
            <div className="flex items-center gap-2 font-black text-sm">
              <ShieldAlert className="w-5 h-5 text-amber-400" />
              <span>Apprentice Access Restricted</span>
            </div>
            <p className="text-xs text-amber-200/80">
              Only the shop Oga (Merchant Owner) can view or modify business permissions, cost masks, and profit rules.
            </p>
          </div>
        ) : (
          <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
              <ShieldCheck className="w-5 h-5 text-emerald-600" />
              <span>Apprentice (Nwaboyi) Access Permissions</span>
            </div>
            <p className="text-xs text-slate-500">
              Control exactly what your sales boys can see or edit. Every action and price change is automatically logged in the Audit Log.
            </p>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 space-y-3 pt-2">
            <div className="flex items-center justify-between pt-2">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Allow Apprentice to View Cost Prices
                </span>
                <span className="text-[11px] text-slate-400">
                  When off, wholesale landed costs are locked with a private mask.
                </span>
              </div>
              <input
                type="checkbox"
                checked={profile.permissions.apprenticeCanViewCost}
                onChange={() => handleTogglePermission('apprenticeCanViewCost')}
                className="w-5 h-5 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Allow Apprentice to View Net Profit Margins
                </span>
                <span className="text-[11px] text-slate-400">
                  When off, daily net profit totals and profit line charts are hidden.
                </span>
              </div>
              <input
                type="checkbox"
                checked={profile.permissions.apprenticeCanViewProfit}
                onChange={() => handleTogglePermission('apprenticeCanViewProfit')}
                className="w-5 h-5 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Allow Apprentice to Edit Selling Prices
                </span>
                <span className="text-[11px] text-slate-400">
                  When on, apprentices can discount items; changes will be flagged in the Audit Log.
                </span>
              </div>
              <input
                type="checkbox"
                checked={profile.permissions.apprenticeCanEditPrice}
                onChange={() => handleTogglePermission('apprenticeCanEditPrice')}
                className="w-5 h-5 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Allow Apprentice to Broadcast Stock Photos to Customers
                </span>
                <span className="text-[11px] text-slate-400">
                  When on, apprentice can broadcast new stock arrival photos to WhatsApp groups.
                </span>
              </div>
              <input
                type="checkbox"
                checked={profile.permissions.apprenticeCanBroadcastStock ?? true}
                onChange={() => handleTogglePermission('apprenticeCanBroadcastStock')}
                className="w-5 h-5 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            <div className="flex items-center justify-between pt-3">
              <div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block">
                  Allow Apprentice to Post Stock Flyers to WhatsApp Status
                </span>
                <span className="text-[11px] text-slate-400">
                  When on, apprentice can generate and share stock flyers to their WhatsApp status.
                </span>
              </div>
              <input
                type="checkbox"
                checked={profile.permissions.apprenticeCanPostStatus ?? true}
                onChange={() => handleTogglePermission('apprenticeCanPostStatus')}
                className="w-5 h-5 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            <div className="pt-3 space-y-1.5">
              <span className="font-bold text-slate-800 dark:text-slate-200 block">
                WhatsApp Status Posting Preference
              </span>
              <span className="text-[11px] text-slate-400 block mb-2">
                Choose whose WhatsApp Status receives automated stock flyers when goods arrive:
              </span>
              <div className="grid grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setProfile({
                      ...profile,
                      permissions: { ...profile.permissions, preferredStatusPoster: 'oga' },
                    })
                  }
                  className={`py-2 px-2 text-center rounded-xl font-bold border transition-all ${
                    profile.permissions.preferredStatusPoster === 'oga'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                      : 'bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  Oga Phone Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setProfile({
                      ...profile,
                      permissions: { ...profile.permissions, preferredStatusPoster: 'apprentice' },
                    })
                  }
                  className={`py-2 px-2 text-center rounded-xl font-bold border transition-all ${
                    profile.permissions.preferredStatusPoster === 'apprentice'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                      : 'bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  Apprentice Only
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setProfile({
                      ...profile,
                      permissions: { ...profile.permissions, preferredStatusPoster: 'both' },
                    })
                  }
                  className={`py-2 px-2 text-center rounded-xl font-bold border transition-all ${
                    profile.permissions.preferredStatusPoster === 'both'
                      ? 'bg-emerald-600 text-white border-emerald-600 shadow'
                      : 'bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                  }`}
                >
                  Both Phones
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

        {/* Shop Profile & Location */}
        <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
            <Building2 className="w-5 h-5 text-indigo-600" />
            <span>Shop Profile & Market Address</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Business / Enterprise Name
              </label>
              <input
                type="text"
                value={profile.businessName}
                onChange={(e) => setProfile({ ...profile, businessName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Shop Phone (WhatsApp)
              </label>
              <input
                type="tel"
                value={profile.phone}
                onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Market Location / Address (Appears on Waybills)
              </label>
              <input
                type="text"
                value={profile.marketLocation}
                onChange={(e) => setProfile({ ...profile, marketLocation: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>
        </div>

        {/* Automated Messaging & Notifications Hub (WhatsApp & SMS) */}
        <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
              <MessageSquare className="w-5 h-5 text-emerald-600" />
              <span>Automated Messaging & Notifications (WhatsApp & SMS)</span>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400">
              {messagingSettings.mode === 'auto' ? '⚡ Auto Active' : '✋ Manual Active'}
            </span>
          </div>

          <p className="text-slate-500 dark:text-slate-400 text-xs leading-relaxed">
            Customize whether waybill dispatch manifests, pickup PINs, debtor ugwo reminders, and stock status flyers are sent automatically or on manual tap across WhatsApp and SMS.
          </p>

          {/* Mode Selection */}
          <div className="space-y-2">
            <label className="block font-bold text-slate-700 dark:text-slate-300">
              Messaging Mode
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => handleUpdateMessaging('mode', 'auto')}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  messagingSettings.mode === 'auto'
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="font-extrabold text-xs flex items-center justify-between gap-1">
                  <span>⚡ Instant Prepare (1-Tap Send)</span>
                  {messagingSettings.mode === 'auto' && <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />}
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  Pre-formats alerts &amp; manifests immediately for 1-tap WhatsApp/SMS launch.{' '}
                  <span className="inline-block px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-600 dark:text-amber-300 font-black uppercase text-[9px]">
                    Hands-Free Auto Send: Coming Soon
                  </span>
                </p>
              </button>

              <button
                type="button"
                onClick={() => handleUpdateMessaging('mode', 'manual')}
                className={`p-3.5 rounded-2xl border text-left transition-all ${
                  messagingSettings.mode === 'manual'
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 shadow-sm'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-400'
                }`}
              >
                <div className="font-extrabold text-xs flex items-center justify-between">
                  <span>✋ Manual Confirmation</span>
                  {messagingSettings.mode === 'manual' && <CheckCircle2 className="w-4 h-4 text-emerald-600" />}
                </div>
                <p className="text-[10px] text-slate-500 dark:text-slate-400 mt-1 leading-relaxed">
                  You preview and tap before sending each WhatsApp or SMS message.
                </p>
              </button>
            </div>
          </div>

          {/* Delivery Channel */}
          <div className="space-y-2">
            <label className="block font-bold text-slate-700 dark:text-slate-300">
              Delivery Channel
            </label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleUpdateMessaging('channel', 'both')}
                className={`py-2 px-2 text-center rounded-xl font-bold border transition-all ${
                  messagingSettings.channel === 'both'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                Both WhatsApp & SMS
              </button>
              <button
                type="button"
                onClick={() => handleUpdateMessaging('channel', 'whatsapp')}
                className={`py-2 px-2 text-center rounded-xl font-bold border transition-all ${
                  messagingSettings.channel === 'whatsapp'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                WhatsApp Only
              </button>
              <button
                type="button"
                onClick={() => handleUpdateMessaging('channel', 'sms')}
                className={`py-2 px-2 text-center rounded-xl font-bold border transition-all ${
                  messagingSettings.channel === 'sms'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-slate-50 dark:bg-navy-950 text-slate-600 dark:text-slate-300 border-slate-200 dark:border-slate-800'
                }`}
              >
                Direct SMS Only
              </button>
            </div>
          </div>

          {/* Automations Toggles */}
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <label className="block font-bold text-slate-700 dark:text-slate-300">
              Notification Automations
            </label>

            {/* Auto for Status Updates (Default ON) */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <div className="pr-4">
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Auto WhatsApp / SMS Status Flyers (Default ON)
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  Default: Generates instant WhatsApp status flyers and stock broadcast text when uploading stock.
                </span>
              </div>
              <input
                type="checkbox"
                checked={messagingSettings.autoStatusUpdates}
                onChange={(e) => handleUpdateMessaging('autoStatusUpdates', e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            {/* Auto Waybill Dispatch Alerts */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <div className="pr-4">
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Auto Waybill & 4-Digit PIN Notifications
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  Pre-formats and readies buyer secret PIN pickup slip and driver haulage manifest.
                </span>
              </div>
              <input
                type="checkbox"
                checked={messagingSettings.autoWaybillDispatch}
                onChange={(e) => handleUpdateMessaging('autoWaybillDispatch', e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
              />
            </div>

            {/* Auto Ugwo Debt Recovery */}
            <div className="flex items-center justify-between p-3.5 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800">
              <div className="pr-4">
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Auto Debt Collection Reminders (Ugwo)
                </span>
                <span className="text-[10px] text-slate-500 dark:text-slate-400">
                  Pre-populates reminders with verified shop bank account details on due dates.
                </span>
              </div>
              <input
                type="checkbox"
                checked={messagingSettings.autoUgwoReminders}
                onChange={(e) => handleUpdateMessaging('autoUgwoReminders', e.target.checked)}
                className="w-4 h-4 accent-emerald-600 rounded cursor-pointer"
              />
            </div>
          </div>
        </div>

        {/* 🎨 Customer Storefront Appearance, Brand Logo, QR Code & Theme Settings */}
        <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
              <Palette className="w-5 h-5 text-indigo-500" />
              <span>Customer Storefront Theme, Brand Logo & QR Code</span>
            </div>
            <Link
              href={`/store${
                profile.businessName || profile.phone
                  ? `?${new URLSearchParams({
                      ...(profile.businessName ? { shop: profile.businessName } : {}),
                      ...(profile.phone ? { phone: profile.phone } : {}),
                    }).toString()}`
                  : ''
              }`}
              target="_blank"
              className="text-[11px] font-bold text-emerald-600 hover:text-emerald-500 flex items-center gap-1"
            >
              <span>Preview Storefront</span>
              <Share2 className="w-3 h-3" />
            </Link>
          </div>

          {/* Storefront Brand Logo Input */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-slate-800 dark:text-white">
                Brand Logo for Storefront
              </span>
              {profile.brandLogoUrl && (
                <button
                  type="button"
                  onClick={() => setProfile({ ...profile, brandLogoUrl: '' })}
                  className="text-[10px] font-bold text-rose-500 hover:underline"
                >
                  Remove Logo
                </button>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-start sm:items-center gap-3">
              <div className="w-14 h-14 rounded-2xl overflow-hidden bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 flex items-center justify-center shrink-0 font-black text-lg text-emerald-600">
                {profile.brandLogoUrl ? (
                  <img src={profile.brandLogoUrl} alt="Brand Logo" className="w-full h-full object-cover" />
                ) : (
                  (profile.businessName || 'C').charAt(0)
                )}
              </div>

              <div className="flex-1 w-full space-y-2">
                <div className="flex flex-wrap gap-2">
                  <label className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] cursor-pointer inline-flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{isUploadingLogo ? 'Uploading...' : 'Upload Brand Logo'}</span>
                    <input type="file" accept="image/*" onChange={handleLogoUpload} className="hidden" />
                  </label>
                </div>
                <input
                  type="url"
                  placeholder="Or paste logo image URL (https://...)"
                  value={profile.brandLogoUrl || ''}
                  onChange={(e) => setProfile({ ...profile, brandLogoUrl: e.target.value })}
                  className="w-full px-3 py-1.5 rounded-xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-[11px] text-slate-800 dark:text-slate-200"
                />
                {logoError && (
                  <p className="text-[10px] font-bold text-rose-500 mt-1">{logoError}</p>
                )}
              </div>
            </div>
          </div>

          <p className="text-slate-500 dark:text-slate-400 text-xs leading-relaxed">
            Choose the default visual theme for buyers visiting your online catalog via WhatsApp broadcast flyers, QR code, or direct link.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {/* Wholesale Ivory Light Theme */}
            <button
              type="button"
              onClick={() => setProfile({ ...profile, storefrontTheme: 'light' })}
              className={`p-3.5 rounded-2xl border text-left transition-all ${
                profile.storefrontTheme === 'light'
                  ? 'border-emerald-600 bg-white text-slate-900 shadow-md ring-2 ring-emerald-500/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-100 text-slate-700 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-xs flex items-center gap-1.5 text-slate-900">
                  <Sun className="w-3.5 h-3.5 text-amber-500" />
                  <span>Wholesale Light</span>
                </span>
                {profile.storefrontTheme === 'light' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                )}
              </div>
              <p className="text-[10px] text-slate-500 mt-1">
                Warm ivory background, crisp card surfaces, and bold readable contrast.
              </p>
            </button>

            {/* Pink Boutique Theme */}
            <button
              type="button"
              onClick={() => setProfile({ ...profile, storefrontTheme: 'pink' })}
              className={`p-3.5 rounded-2xl border text-left transition-all ${
                profile.storefrontTheme === 'pink'
                  ? 'border-pink-500 bg-pink-50 text-rose-950 shadow-md ring-2 ring-pink-400/40'
                  : 'border-pink-200 bg-pink-50/70 text-rose-900 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-xs flex items-center gap-1.5 text-pink-700">
                  <Heart className="w-3.5 h-3.5 text-pink-500 fill-pink-500" />
                  <span>Rose Pink</span>
                </span>
                {profile.storefrontTheme === 'pink' && (
                  <CheckCircle2 className="w-4 h-4 text-pink-600" />
                )}
              </div>
              <p className="text-[10px] text-rose-700/80 mt-1">
                Soft blush pink showcase ideal for cosmetics, fashion, and lifestyle brands.
              </p>
            </button>

            {/* Dark Theme (Default) */}
            <button
              type="button"
              onClick={() => setProfile({ ...profile, storefrontTheme: 'dark' })}
              className={`p-3.5 rounded-2xl border text-left transition-all ${
                (profile.storefrontTheme || 'dark') === 'dark'
                  ? 'border-emerald-500 bg-slate-950 text-white shadow-md ring-2 ring-emerald-500/30'
                  : 'border-slate-200 dark:border-slate-800 bg-slate-900 text-slate-300 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-xs flex items-center gap-1.5">
                  <Moon className="w-3.5 h-3.5 text-indigo-400" />
                  <span>Onyx Dark (Default)</span>
                </span>
                {(profile.storefrontTheme || 'dark') === 'dark' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <p className="text-[10px] text-slate-400 mt-1">
                Deep midnight black with emerald buttons. Sleek and easy on mobile battery.
              </p>
            </button>

            {/* Emerald Luxury Night */}
            <button
              type="button"
              onClick={() => setProfile({ ...profile, storefrontTheme: 'emerald_luxury' })}
              className={`p-3.5 rounded-2xl border text-left transition-all ${
                profile.storefrontTheme === 'emerald_luxury'
                  ? 'border-emerald-400 bg-emerald-950 text-white shadow-md ring-2 ring-emerald-500/30'
                  : 'border-emerald-900/60 bg-emerald-950/40 text-emerald-200 opacity-75 hover:opacity-100'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-extrabold text-xs flex items-center gap-1.5 text-emerald-200">
                  <Sparkles className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Emerald Corridor</span>
                </span>
                {profile.storefrontTheme === 'emerald_luxury' && (
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                )}
              </div>
              <p className="text-[10px] text-emerald-300/70 mt-1">
                Deep forest green and gold styling tailored for Onitsha & Lagos importers.
              </p>
            </button>
          </div>

          {/* Storefront QR Code Generator */}
          <StorefrontQrCard
            storefrontUrl={
              shortQrUrl ||
              `${origin}/store?${new URLSearchParams({
                ...(profile.businessName ? { shop: profile.businessName } : {}),
                ...(profile.phone ? { phone: profile.phone } : {}),
              }).toString()}`
            }
            businessName={profile.businessName}
            brandLogoUrl={profile.brandLogoUrl}
          />
        </div>

        {/* Bank Details for Customer Transfers */}
        <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
          <div className="flex items-center gap-2 text-slate-900 dark:text-white font-extrabold text-sm">
            <CreditCard className="w-5 h-5 text-emerald-600" />
            <span>Settlement Bank Details (Embedded in Reminders)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Bank Name
              </label>
              <input
                type="text"
                value={profile.bankName}
                onChange={(e) => setProfile({ ...profile, bankName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Account Number
              </label>
              <input
                type="text"
                value={profile.accountNumber}
                onChange={(e) => setProfile({ ...profile, accountNumber: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Account Name
              </label>
              <input
                type="text"
                value={profile.accountName}
                onChange={(e) => setProfile({ ...profile, accountName: e.target.value })}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white uppercase font-bold"
              />
            </div>
          </div>
        </div>

        {/* Send Feedback to Admin Banner */}
        <div className="p-5 rounded-3xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="font-extrabold text-sm text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-emerald-600" />
              <span>Need Help or Have a Suggestion?</span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Send feedback, feature requests, or bug reports directly to the Chinux Admin team.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('chinux-open-feedback'))}
            className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 self-start sm:self-auto shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send Feedback to Admin</span>
          </button>
        </div>

        {/* Submit */}
        <div className="flex items-center justify-between pt-2">
          {isSaved && (
            <span className="text-emerald-600 font-bold flex items-center gap-1.5 animate-fadeIn">
              <CheckCircle2 className="w-4 h-4" />
              <span>Settings and permissions saved!</span>
            </span>
          )}
          <button
            type="submit"
            className="ml-auto px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md flex items-center gap-2"
          >
            <Save className="w-4 h-4" />
            <span>Save All Settings</span>
          </button>
        </div>
      </form>
    </div>
  );
}
