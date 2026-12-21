'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Shield,
  DollarSign,
  Users,
  MessageSquare,
  Sparkles,
  ToggleLeft,
  ToggleRight,
  CheckCircle2,
  AlertCircle,
  Save,
  Send,
  ArrowLeft,
  Activity,
  PackageCheck,
  Star,
  Lock,
  KeyRound,
  Eye,
  EyeOff,
  LogOut,
  ShieldAlert,
  Boxes,
  CreditCard,
  Trash2,
  RotateCcw,
} from 'lucide-react';
import { storage } from '@/lib/storage';
import { PlatformPolicy, FeedbackItem, Waybill, PlatformRegistrationLog } from '@/types';
import { formatNaira, formatDateTime } from '@/lib/formatters';

export default function SuperAdminPage() {
  // Security Authentication States
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [emailInput, setEmailInput] = useState('');
  const [requireEmail, setRequireEmail] = useState(false);
  const [portalKeyConfigured, setPortalKeyConfigured] = useState(false);
  const [passkeyInput, setPasskeyInput] = useState('');
  const [showPasskey, setShowPasskey] = useState(false);
  const [authError, setAuthError] = useState('');
  const [failedAttempts, setFailedAttempts] = useState(0);
  const [isLockedOut, setIsLockedOut] = useState(false);

  // Admin Data States
  const [policy, setPolicy] = useState<PlatformPolicy>(storage.getPolicy());
  const [feedbacks, setFeedbacks] = useState<FeedbackItem[]>([]);
  const [waybills, setWaybills] = useState<Waybill[]>([]);
  const [registrationLogs, setRegistrationLogs] = useState<PlatformRegistrationLog[]>([]);
  const [replyTexts, setReplyTexts] = useState<Record<string, string>>({});
  const [isSaved, setIsSaved] = useState(false);
  const [cloudAnalytics, setCloudAnalytics] = useState<{
    platform: {
      totalStorefronts: number;
      totalProfiles: number;
      totalWaybills: number;
      totalPaidRevenue: number;
      planBreakdown: Record<string, number>;
    };
    categories: Array<{
      category: string;
      views: number;
      clicks: number;
      whatsappOrders: number;
      totalDwellSeconds: number;
      attentionScore: number;
    }>;
    topProducts: Array<{
      productId: string;
      productName: string;
      category: string;
      totalDwellSeconds: number;
      whatsappOrders: number;
    }>;
    summary: {
      totalVisitors: number;
      totalInteractions: number;
      totalWhatsappOrders: number;
      totalDwellSeconds: number;
    };
    sectionUsage?: Array<{
      section: string;
      label: string;
      visits: number;
      totalSeconds: number;
      avgSeconds: number;
      uniqueUsers: number;
    }>;
  } | null>(null);

  useEffect(() => {
    // Verify active HttpOnly admin session cookie with the server
    fetch('/api/admin/auth')
      .then((res) => res.json())
      .then((data) => {
        setRequireEmail(Boolean(data?.requireEmail));
        setPortalKeyConfigured(Boolean(data?.portalKeyConfigured));
        if (data?.authenticated) {
          setIsAuthenticated(true);
          loadAdminData();
        }
      })
      .catch(() => {});
  }, []);

  // Auto-lock admin terminal after 15 minutes of inactivity
  useEffect(() => {
    if (!isAuthenticated) return;
    let idleTimer: ReturnType<typeof setTimeout>;
    const resetTimer = () => {
      clearTimeout(idleTimer);
      idleTimer = setTimeout(() => {
        fetch('/api/admin/auth', { method: 'DELETE' }).catch(() => {});
        setIsAuthenticated(false);
        setPasskeyInput('');
      }, 15 * 60 * 1000);
    };
    const events = ['mousedown', 'keydown', 'touchstart'];
    events.forEach((ev) => window.addEventListener(ev, resetTimer, { passive: true }));
    resetTimer();
    return () => {
      clearTimeout(idleTimer);
      events.forEach((ev) => window.removeEventListener(ev, resetTimer));
    };
  }, [isAuthenticated]);

  const loadAdminData = () => {
    setPolicy(storage.getPolicy());
    const localFbs = storage.getFeedbacks();
    setFeedbacks(localFbs);
    setWaybills(storage.getWaybills());
    setRegistrationLogs(storage.getPlatformRegistrationLogs());
    fetch('/api/admin/analytics')
      .then((res) => res.json())
      .then((data) => {
        if (data?.success) setCloudAnalytics(data);
      })
      .catch(() => {});
    fetch('/api/feedback')
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && Array.isArray(data.feedbacks)) {
          const map = new Map<string, FeedbackItem>();
          [...data.feedbacks, ...localFbs].forEach((f) => {
            if (!map.has(f.id)) map.set(f.id, f);
          });
          setFeedbacks(
            Array.from(map.values()).sort(
              (a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime()
            )
          );
        }
      })
      .catch(() => {});
  };

  const handleAuthenticate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLockedOut) return;
    setAuthError('');

    try {
      const res = await fetch('/api/admin/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          passkey: passkeyInput.trim(),
          ...(requireEmail ? { email: emailInput.trim() } : {}),
        }),
      });

      const data = await res.json();
      if (res.ok && data?.authenticated) {
        setIsAuthenticated(true);
        setAuthError('');
        loadAdminData();

        storage.addAuditLog({
          id: 'sec-' + Date.now(),
          timestamp: new Date().toISOString(),
          actorName: 'Super-Admin (Founder)',
          actorRole: 'oga',
          actionType: 'SETTINGS_CHANGED',
          description: 'Super-Admin Master Access authenticated via server passkey.',
        });
      } else if (res.status === 429) {
        setIsLockedOut(true);
        setAuthError(data?.error || 'Too many failed attempts. Please wait 60 seconds.');
        setTimeout(() => {
          setIsLockedOut(false);
          setFailedAttempts(0);
          setAuthError('');
        }, 60000);
      } else {
        const nextAttempts = failedAttempts + 1;
        setFailedAttempts(nextAttempts);
        setAuthError(data?.error || 'Invalid master passkey.');
      }
    } catch {
      setAuthError('Network error verifying passkey. Please try again.');
    }
  };

  const handleLogout = async () => {
    try {
      await fetch('/api/admin/auth', { method: 'DELETE' });
    } catch {}
    setIsAuthenticated(false);
    setPasskeyInput('');
  };

  const totalWaybills = waybills.length;
  const totalVolume = waybills.reduce((acc, curr) => acc + (curr.totalValue || 0), 0);
  const totalCartons = waybills.reduce((acc, curr) => acc + (curr.cartonCount || 0), 0);
  const registeredShopsCount = storage.getSavedAccounts().length > 0 ? storage.getSavedAccounts().length : (storage.getCurrentUser() ? 1 : 0);
  const openFeedbacks = feedbacks.filter((fb) => fb.status === 'open');

  const handleToggleMonetization = () => {
    const updated = { ...policy, monetizationActive: !policy.monetizationActive };
    setPolicy(updated);
    storage.savePolicy(updated);
  };

  const handleSavePolicy = (e: React.FormEvent) => {
    e.preventDefault();
    storage.savePolicy(policy);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
  };

  const handleResolveFeedback = (id: string) => {
    const reply = replyTexts[id]?.trim() || 'Thank you! The Chinux Admin team has reviewed your report.';
    storage.resolveFeedback(id, reply);
    setFeedbacks((prev) =>
      prev.map((fb) =>
        fb.id === id ? { ...fb, status: 'resolved', adminResponse: reply } : fb
      )
    );
    setReplyTexts((prev) => ({ ...prev, [id]: '' }));

    fetch('/api/feedback', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, adminResponse: reply }),
    }).catch(() => {});
  };

  const handleDeleteAccount = (id: string, name: string) => {
    if (confirm(`Are you sure you want to suspend/delete ${name}'s account from Chinux? They will be flagged and removed from active trader logins.`)) {
      storage.deletePlatformAccount(id);
      setRegistrationLogs(storage.getPlatformRegistrationLogs());
      setPolicy(storage.getPolicy());
    }
  };

  const handleRestoreAccount = (id: string, name: string) => {
    if (confirm(`Restore ${name}'s account back to active standing?`)) {
      storage.restorePlatformAccount(id);
      setRegistrationLogs(storage.getPlatformRegistrationLogs());
      setPolicy(storage.getPolicy());
    }
  };

  // IF NOT AUTHENTICATED: RENDER HIGH-SECURITY ACCESS BARRIER (ZERO DATA LEAK)
  if (!isAuthenticated) {
    return (
      <div className="min-h-[75vh] flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-slate-900/95 rounded-3xl border border-rose-900/50 p-7 sm:p-8 shadow-2xl backdrop-blur-xl text-center space-y-6 animate-fadeIn">
          {/* Glowing Security Shield */}
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-rose-600 to-rose-950 text-white flex items-center justify-center mx-auto shadow-lg shadow-rose-600/30 border border-rose-500/40 animate-pulse">
            <Lock className="w-8 h-8 text-rose-200" />
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] font-black uppercase tracking-widest text-rose-400">
              RESTRICTED FOUNDER ZONE
            </span>
            <h2 className="text-xl font-black text-white">Super-Admin Authorization</h2>
            <p className="text-xs text-slate-400">
              This terminal controls platform monetization and cash flow. Enter master security passkey to continue.
            </p>
          </div>

          {authError && (
            <div className="p-3 bg-rose-950/80 border border-rose-800 text-rose-300 rounded-xl text-xs font-bold flex items-center gap-2 text-left animate-shake">
              <ShieldAlert className="w-4 h-4 flex-shrink-0" />
              <span>{authError}</span>
            </div>
          )}

          <form onSubmit={handleAuthenticate} className="space-y-4">
            {requireEmail && (
              <div className="text-left">
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Authorized Founder Email
                </label>
                <input
                  type="email"
                  required
                  disabled={isLockedOut}
                  placeholder="chinux.ng@gmail.com"
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 text-sm focus:border-rose-500 focus:outline-none"
                />
              </div>
            )}

            <div className="relative text-left">
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Master Security Passkey
              </label>
              <div className="relative">
                <input
                  type={showPasskey ? 'text' : 'password'}
                  required
                  disabled={isLockedOut}
                  placeholder="Enter secret passkey..."
                  value={passkeyInput}
                  onChange={(e) => setPasskeyInput(e.target.value)}
                  className="w-full px-3.5 py-3 rounded-xl bg-slate-950 border border-slate-700 text-white placeholder-slate-500 font-mono text-sm focus:border-rose-500 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowPasskey(!showPasskey)}
                  className="absolute right-3 top-3 text-slate-400 hover:text-white"
                >
                  {showPasskey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={isLockedOut}
              className="w-full py-3 bg-gradient-to-r from-rose-600 to-rose-700 hover:from-rose-500 hover:to-rose-600 text-white font-bold rounded-xl shadow-lg shadow-rose-600/30 flex items-center justify-center gap-2 transition-all hover:scale-[1.01] disabled:opacity-50"
            >
              <KeyRound className="w-4 h-4" />
              <span>Verify & Unlock Console</span>
            </button>
          </form>

          <div className="pt-2 border-t border-slate-800 flex items-center justify-end text-xs text-slate-500">
            <Link href="/dashboard" className="text-rose-400 hover:underline flex items-center gap-1">
              <span>Exit to App</span>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // IF AUTHENTICATED: RENDER FULL SUPER-ADMIN MISSION CONTROL
  return (
    <div className="space-y-8 animate-fadeIn pb-16 max-w-6xl mx-auto">
      {/* Super-Admin Mission Control Header */}
      <div className="p-6 sm:p-8 rounded-3xl bg-gradient-to-r from-slate-900 via-navy-950 to-rose-950 text-white border border-rose-900/40 shadow-2xl relative overflow-hidden">
        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-rose-500/20 border border-rose-500/40">
                <Shield className="w-5 h-5 text-rose-400" />
              </div>
              <span className="text-[11px] font-black uppercase tracking-widest text-rose-400">
                CHINUX SUPER-ADMIN CONSOLE • FOUNDER SESSION ACTIVE
              </span>
            </div>
            <h1 className="text-2xl font-black tracking-tight">Platform Command & Cash Flow Center</h1>
            <p className="text-xs text-slate-400">
              Manage monetization policies, resolve trader feedback, and oversee system usage across Nigeria.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={handleLogout}
              className="px-4 py-2 bg-rose-900/60 hover:bg-rose-900 text-rose-200 border border-rose-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors shadow-sm"
              title="End session and lock terminal"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Lock & Sign Out</span>
            </button>
            <Link
              href="/dashboard"
              className="px-4 py-2 bg-white/10 hover:bg-white/20 text-white font-bold rounded-xl text-xs flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Trader App</span>
            </Link>
          </div>
        </div>
      </div>

      {/* Security Hardening Status Notice */}
      {!portalKeyConfigured && (
        <div className="p-4 rounded-2xl bg-amber-950/40 border border-amber-700/60 text-amber-200 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <strong>Security Tip:</strong> Set <code className="px-1.5 py-0.5 rounded bg-black/50 text-amber-300">ADMIN_PORTAL_KEY</code> (and optional <code className="px-1.5 py-0.5 rounded bg-black/50 text-amber-300">ADMIN_EMAIL</code>) in Vercel Environment Variables. Once set, anyone visiting <code className="px-1 rounded bg-black/50">/admin</code> without <code className="px-1 rounded bg-black/50">?portal=YOUR_KEY</code> gets a 404 Not Found.
          </div>
          <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-amber-500/20 border border-amber-500/40 shrink-0 self-start">
            Idle Auto-Lock: 15m
          </span>
        </div>
      )}

      {/* Platform Macro Usage Metrics */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Total Registered Traders</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-white">
            {registeredShopsCount} {registeredShopsCount === 1 ? 'Shop' : 'Shops'}
          </div>
          <div className="text-[11px] text-emerald-400 font-medium">Onitsha, Nnewi & Lagos</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Volume of Processed Goods</span>
            <Boxes className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-black text-amber-400">
            {totalCartons.toLocaleString()} <span className="text-base font-bold text-slate-300">Cartons</span>
          </div>
          <div className="text-[11px] text-slate-400">Physical packages dispatched</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Waybills Generated</span>
            <PackageCheck className="w-4 h-4 text-blue-400" />
          </div>
          <div className="text-2xl font-black text-white">
            {totalWaybills}
          </div>
          <div className="text-[11px] text-blue-400 font-medium">100% with secure Pickup PINs</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Gross Cargo Value</span>
            <DollarSign className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-black text-emerald-400">
            {formatNaira(totalVolume)}
          </div>
          <div className="text-[11px] text-slate-400">Total trade value processed</div>
        </div>

        <div className="p-5 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-1">
          <div className="flex items-center justify-between text-slate-400 text-xs font-semibold">
            <span>Open Inquiries / Feedback</span>
            <MessageSquare className="w-4 h-4 text-rose-400" />
          </div>
          <div className="text-2xl font-black text-rose-400">
            {openFeedbacks.length} Pending
          </div>
          <div className="text-[11px] text-slate-400">Requires founder review below</div>
        </div>
      </div>

      {/* Storefront Category Attention & Live Cloud Intelligence */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-5 text-white">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Activity className="w-5 h-5 text-purple-400" />
              <span>Storefront Category Attention & Live Platform Intelligence</span>
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              See which product categories are attracting the most buyer attention and dwell time across all storefronts, plus verified Paystack revenue.
            </p>
          </div>
          {cloudAnalytics && (
            <span className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 self-start">
              {cloudAnalytics.summary.totalVisitors} Unique Store Buyers Tracked
            </span>
          )}
        </div>

        {/* Live Cloud Summary Row */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Published Storefronts</span>
            <span className="text-lg font-black text-white">
              {cloudAnalytics?.platform.totalStorefronts ?? 0}
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Verified Paystack Revenue</span>
            <span className="text-lg font-black text-emerald-400">
              {formatNaira(cloudAnalytics?.platform.totalPaidRevenue ?? 0)}
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Storefront Order Taps</span>
            <span className="text-lg font-black text-purple-400">
              {cloudAnalytics?.summary.totalWhatsappOrders ?? 0}
            </span>
          </div>
          <div className="p-3.5 rounded-2xl bg-slate-950 border border-slate-800">
            <span className="text-[10px] text-slate-400 block">Plan Subscriptions</span>
            <div className="text-[11px] font-mono font-bold text-amber-300 mt-0.5">
              D:{cloudAnalytics?.platform.planBreakdown?.daily ?? 0} • W:{cloudAnalytics?.platform.planBreakdown?.weekly ?? 0} • M:{cloudAnalytics?.platform.planBreakdown?.monthly ?? 0} • Y:{cloudAnalytics?.platform.planBreakdown?.yearly ?? 0}
            </div>
          </div>
        </div>

        {/* Category Attention Bars */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="text-xs font-extrabold text-slate-200">
              Trending Product Categories Across Storefronts
            </div>
            {!cloudAnalytics || cloudAnalytics.categories.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No storefront category visits recorded yet. As buyers browse merchant storefronts, top categories appear here automatically.
              </p>
            ) : (
              <div className="space-y-2.5">
                {cloudAnalytics.categories.slice(0, 6).map((cat, idx) => {
                  const maxScore = Math.max(cloudAnalytics.categories[0]?.attentionScore || 1, 1);
                  const pct = Math.max(8, Math.round((cat.attentionScore / maxScore) * 100));
                  return (
                    <div key={cat.category} className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-bold text-white">
                          {idx + 1}. {cat.category}
                        </span>
                        <span className="font-mono text-emerald-400">
                          {cat.views + cat.clicks} taps • {Math.round(cat.totalDwellSeconds / 60)}m dwell • {cat.whatsappOrders} orders
                        </span>
                      </div>
                      <div className="w-full h-2.5 rounded-full bg-slate-800 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-purple-500 to-emerald-400"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
            <div className="text-xs font-extrabold text-slate-200">
              Top Engaged Products Platform-Wide
            </div>
            {!cloudAnalytics || cloudAnalytics.topProducts.length === 0 ? (
              <p className="text-xs text-slate-500 py-3">
                No individual product interactions logged yet.
              </p>
            ) : (
              <div className="space-y-2">
                {cloudAnalytics.topProducts.slice(0, 5).map((prod, idx) => (
                  <div
                    key={prod.productId + idx}
                    className="flex items-center justify-between text-xs p-2 rounded-xl bg-slate-900 border border-slate-800"
                  >
                    <div className="min-w-0 pr-2">
                      <div className="font-bold text-white truncate">
                        {idx + 1}. {prod.productName}
                      </div>
                      <div className="text-[10px] text-slate-400">{prod.category}</div>
                    </div>
                    <div className="text-right font-mono text-[11px] shrink-0">
                      <span className="text-emerald-400 font-bold block">
                        {prod.totalDwellSeconds}s dwell
                      </span>
                      <span className="text-[10px] text-slate-400">
                        {prod.whatsappOrders} WA orders
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Average Time Spent by Users per App Section */}
        <div className="p-4 rounded-2xl bg-slate-950 border border-slate-800 space-y-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
            <div className="text-xs font-extrabold text-slate-200">
              Average Time Spent per App Section (Product Improvement Insights)
            </div>
            <span className="text-[10px] text-slate-400">
              Sorted by highest average session duration
            </span>
          </div>

          {!cloudAnalytics?.sectionUsage || cloudAnalytics.sectionUsage.length === 0 ? (
            <p className="text-xs text-slate-500 py-3">
              No section dwell telemetry logged yet. As users navigate Dashboard, Waybills, Catalog, Ugwo, and Stats, average durations appear here.
            </p>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {cloudAnalytics.sectionUsage.map((sec, idx) => {
                const maxAvg = Math.max(cloudAnalytics.sectionUsage?.[0]?.avgSeconds || 1, 1);
                const pct = Math.max(8, Math.round((sec.avgSeconds / maxAvg) * 100));
                const avgLabel =
                  sec.avgSeconds >= 60
                    ? `${Math.floor(sec.avgSeconds / 60)}m ${sec.avgSeconds % 60}s avg`
                    : `${sec.avgSeconds}s avg`;
                return (
                  <div
                    key={sec.section}
                    className="p-3 rounded-xl bg-slate-900 border border-slate-800 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-xs gap-2">
                      <span className="font-bold text-white truncate">
                        {idx + 1}. {sec.label}
                      </span>
                      <span className="font-mono font-bold text-emerald-400 shrink-0">
                        {avgLabel}
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-slate-800 overflow-hidden">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-blue-500 to-emerald-400"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="text-[10px] text-slate-400 flex items-center justify-between">
                      <span>{sec.visits} visits • {sec.uniqueUsers} users</span>
                      <span>Total: {Math.round(sec.totalSeconds / 60)}m {sec.totalSeconds % 60}s</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Cash Flow Policy Engine */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-md space-y-6 text-white">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <DollarSign className="w-5 h-5 text-emerald-400" />
              Cash Flow & Monetization Policy Engine
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Control the monetization rules that generate cash flow for your startup.
            </p>
          </div>

          <button
            onClick={handleToggleMonetization}
            className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-black transition-all ${
              policy.monetizationActive
                ? 'bg-emerald-600 text-white shadow-md'
                : 'bg-slate-200 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
            }`}
          >
            <span>Policy Status:</span>
            <span>{policy.monetizationActive ? 'ACTIVE (MONETIZING)' : 'PAUSED (FREE MODE)'}</span>
          </button>
        </div>

        <form onSubmit={handleSavePolicy} className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Free Trial Duration (Days)
            </label>
            <input
              type="number"
              value={policy.freeTrialDays || 30}
              onChange={(e) => setPolicy({ ...policy, freeTrialDays: parseInt(e.target.value) || 30 })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Default 30 days unlimited usage before limits or prompts kick in.
            </span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Post-Trial Daily Action Limit
            </label>
            <input
              type="number"
              value={policy.postTrialDailyLimit || 3}
              onChange={(e) => setPolicy({ ...policy, postTrialDailyLimit: parseInt(e.target.value) || 3 })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Max daily waybills/sales after free trial before requiring Pro upgrade.
            </span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Daily Pass (₦ / Day)
            </label>
            <input
              type="number"
              value={policy.proPlanDailyPrice ?? 200}
              onChange={(e) => setPolicy({ ...policy, proPlanDailyPrice: parseInt(e.target.value) || 200 })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              24-hour market pass (₦200/day).
            </span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Weekly Pass (₦ / Week)
            </label>
            <input
              type="number"
              value={policy.proPlanWeeklyPrice ?? 1000}
              onChange={(e) => setPolicy({ ...policy, proPlanWeeklyPrice: parseInt(e.target.value) || 1000 })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              7-day full pass (₦1,000/week).
            </span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Pro Monthly Plan (₦ / Month)
            </label>
            <input
              type="number"
              value={policy.proPlanMonthlyPrice}
              onChange={(e) => setPolicy({ ...policy, proPlanMonthlyPrice: parseInt(e.target.value) || 0 })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Monthly recurring subscription (₦3,500/mo).
            </span>
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Pro Yearly Plan (₦ / Year)
            </label>
            <input
              type="number"
              value={policy.proPlanYearlyPrice || 35000}
              onChange={(e) => setPolicy({ ...policy, proPlanYearlyPrice: parseInt(e.target.value) || 35000 })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Annual discounted subscription (₦35,000/yr).
            </span>
          </div>

          <div className="sm:col-span-3">
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Platform Announcement Banner
            </label>
            <input
              type="text"
              value={policy.broadcastAnnouncement}
              onChange={(e) => setPolicy({ ...policy, broadcastAnnouncement: e.target.value })}
              className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
            />
            <span className="text-[10px] text-slate-400 mt-1 block">
              Broadcast alert shown across all traders' dashboard.
            </span>
          </div>

          <div className="sm:col-span-3 pt-3 border-t border-slate-800/80">
            <div className="flex items-center gap-2 mb-2">
              <CreditCard className="w-4 h-4 text-emerald-400" />
              <h3 className="font-extrabold text-sm text-white">Paystack Payment Gateway API Integration</h3>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
                Live & Test Ready
              </span>
            </div>
            <p className="text-[11px] text-slate-400 mb-3">
              Enter your Paystack API keys from your Paystack Dashboard (Settings &gt; API Keys &amp; Webhooks).
              Traders will make payments directly into your account.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Paystack Public Key (Client-side)
                </label>
                <input
                  type="text"
                  placeholder="pk_test_... or pk_live_..."
                  value={policy.paystackPublicKey || ''}
                  onChange={(e) => setPolicy({ ...policy, paystackPublicKey: e.target.value.trim() })}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-white font-mono text-xs focus:border-emerald-500 outline-none"
                />
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Used by trader devices to securely open the official Paystack popup modal.
                </span>
              </div>

              <div>
                <label className="block font-semibold text-slate-300 mb-1">
                  Paystack Secret Key (Server-Side Only)
                </label>
                <div className="w-full px-3 py-2.5 rounded-xl bg-slate-950 border border-slate-800 text-emerald-400 font-mono text-xs flex items-center justify-between">
                  <span>Managed via PAYSTACK_SECRET_KEY env var</span>
                  <Lock className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                </div>
                <span className="text-[10px] text-slate-400 mt-1 block">
                  Set <code>PAYSTACK_SECRET_KEY</code> in Vercel Environment Variables to verify payments on <code>/api/payments/paystack/verify</code> and <code>/api/webhook/paystack</code>.
                </span>
              </div>
            </div>
          </div>

          <div className="sm:col-span-3 flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
            {isSaved && (
              <span className="text-emerald-600 font-bold flex items-center gap-1.5 animate-fadeIn">
                <CheckCircle2 className="w-4 h-4" />
                <span>Monetization policy updated and saved!</span>
              </span>
            )}
            <button
              type="submit"
              className="ml-auto px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md flex items-center gap-2"
            >
              <Save className="w-4 h-4" />
              <span>Update Cash Flow Policy</span>
            </button>
          </div>
        </form>
      </div>

      {/* Live App Version & Update Notification Push */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-md text-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-indigo-600" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Live App Version & Remote Update Notification
              </h2>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Current deployed version:{' '}
              <strong className="font-mono text-emerald-600">{policy.appVersion || '1.2.0'}</strong>.
              When you push updates to GitHub, tap this button to notify all connected trader devices immediately.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              storage.triggerAppUpdateNotice();
              setPolicy(storage.getPolicy());
              alert('Update notification pushed! All active trader devices will prompt users to reload.');
            }}
            className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs rounded-xl shadow-md shadow-indigo-600/30 transition-all flex items-center gap-2 whitespace-nowrap active:scale-95"
          >
            <Sparkles className="w-4 h-4" />
            <span>Push App Update to All Devices</span>
          </button>
        </div>
      </div>

      {/* Registered Traders & User Accounts Roster */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-md text-white space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-extrabold text-white flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-400" />
              Registered Traders & User Accounts Roster
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Comprehensive founder registry of registered shops, apprentices, and active merchant profiles across Nigeria.
            </p>
          </div>
          <span className="text-xs font-bold px-3 py-1 bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 rounded-xl self-start sm:self-auto">
            {registrationLogs.length} Registered User{registrationLogs.length === 1 ? '' : 's'}
          </span>
        </div>

        {registrationLogs.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-slate-950/60 border border-slate-800 text-slate-400 space-y-2">
            <Users className="w-8 h-8 text-slate-600 mx-auto" />
            <p className="text-xs font-semibold">No registered users recorded yet.</p>
            <p className="text-[11px] text-slate-500">
              When new traders sign up with Supabase or join as apprentices, their profiles will populate here automatically.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto rounded-2xl border border-slate-800">
            <table className="w-full text-left text-xs text-slate-300">
              <thead className="bg-slate-950/80 text-[11px] text-slate-400 uppercase tracking-wider border-b border-slate-800">
                <tr>
                  <th className="py-3 px-4 font-bold">Trader / Name</th>
                  <th className="py-3 px-4 font-bold">Business Name</th>
                  <th className="py-3 px-4 font-bold">Market Hub & Location</th>
                  <th className="py-3 px-4 font-bold">Role</th>
                  <th className="py-3 px-4 font-bold">Email / Contact</th>
                  <th className="py-3 px-4 font-bold">Status</th>
                  <th className="py-3 px-4 font-bold">Registered At</th>
                  <th className="py-3 px-4 font-bold text-right">Admin Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/60 bg-slate-900/50">
                {registrationLogs.map((log) => {
                  const isDeleted = log.status === 'deleted';
                  return (
                    <tr
                      key={log.id}
                      className={`hover:bg-slate-800/40 transition-colors ${
                        isDeleted ? 'opacity-50 bg-rose-950/10' : ''
                      }`}
                    >
                      <td className="py-3 px-4 font-bold text-white">
                        <div className="flex flex-col">
                          <div className="flex items-center gap-2">
                            <span>{log.userName || 'Unnamed Trader'}</span>
                            {isDeleted && (
                              <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-400 border border-rose-500/30">
                                Suspended
                              </span>
                            )}
                          </div>
                          {log.username && (
                            <span className="text-[10px] font-mono text-emerald-400/90 font-semibold">
                              @{log.username}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 px-4 font-semibold text-emerald-400">
                        {log.businessName || '—'}
                      </td>
                      <td className="py-3 px-4 text-slate-300">
                        <span className="inline-flex items-center gap-1">
                          <span className="font-medium text-slate-200">{log.marketHub || 'Onitsha Main'}</span>
                          {log.marketLocation && (
                            <span className="text-[11px] text-slate-400">({log.marketLocation})</span>
                          )}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[10px] uppercase font-black px-2.5 py-0.5 rounded-full ${
                            log.role === 'oga'
                              ? 'bg-emerald-500/15 border border-emerald-500/30 text-emerald-400'
                              : 'bg-blue-500/15 border border-blue-500/30 text-blue-400'
                          }`}
                        >
                          {log.role === 'oga' ? 'Oga (Merchant)' : 'Nwa Boy (Apprentice)'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 font-mono text-[11px]">
                        {log.email || '—'}
                      </td>
                      <td className="py-3 px-4">
                        <span
                          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                            isDeleted
                              ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                              : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                          }`}
                        >
                          {isDeleted ? 'Deleted' : 'Active'}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-slate-400 text-[11px] whitespace-nowrap">
                        {formatDateTime(log.timestamp)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isDeleted ? (
                          <button
                            type="button"
                            onClick={() => handleRestoreAccount(log.id, log.userName)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 text-emerald-400 hover:text-white font-bold text-[10px] transition-all inline-flex items-center gap-1"
                            title="Restore account standing"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleDeleteAccount(log.id, log.userName)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600/20 hover:bg-rose-600 text-rose-400 hover:text-white font-bold text-[10px] transition-all inline-flex items-center gap-1"
                            title="Delete or suspend account"
                          >
                            <Trash2 className="w-3 h-3" />
                            <span>Delete</span>
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* User Feedback & Dispute Resolution Desk */}
      <div className="p-6 rounded-3xl bg-slate-900 border border-slate-800 shadow-md text-white space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <MessageSquare className="w-5 h-5 text-rose-500" />
              Feedback & Dispute Resolution Desk
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Review feedback and dispute reports submitted by traders, buyers, and haulage drivers.
            </p>
          </div>
        </div>

        <div className="space-y-3">
          {feedbacks.length === 0 ? (
            <div className="p-6 rounded-2xl bg-slate-950 border border-slate-800 text-center text-xs text-slate-400">
              No user feedback submitted yet. Feedback sent from anywhere in the Chinux app appears here immediately.
            </div>
          ) : (
            feedbacks.map((fb) => (
            <div
              key={fb.id}
              className={`p-4 rounded-2xl border space-y-3 text-xs ${
                fb.status === 'open'
                  ? 'bg-rose-50/30 dark:bg-rose-950/20 border-rose-200 dark:border-rose-900/50'
                  : 'bg-slate-50/50 dark:bg-navy-950 border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-slate-900 dark:text-white">{fb.userName}</span>
                  <span className="text-slate-400">({fb.userPhone})</span>
                  <span className="text-[10px] uppercase font-bold px-2 py-0.5 rounded bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                    {fb.userRole}
                  </span>
                  <div className="flex gap-0.5 text-amber-400">
                    {Array.from({ length: fb.rating }).map((_, i) => (
                      <Star key={i} className="w-3 h-3 fill-amber-400" />
                    ))}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-[10px] text-slate-400">{formatDateTime(fb.timestamp)}</span>
                  <span
                    className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-full ${
                      fb.status === 'open'
                        ? 'bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300'
                        : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300'
                    }`}
                  >
                    {fb.status}
                  </span>
                </div>
              </div>

              <div className="p-3 bg-white dark:bg-navy-900 rounded-xl border border-slate-100 dark:border-slate-800 text-slate-800 dark:text-slate-200">
                "{fb.message}"
              </div>

              {fb.adminResponse ? (
                <div className="p-3 bg-emerald-50 dark:bg-emerald-950/60 rounded-xl border border-emerald-200 dark:border-emerald-800 text-emerald-900 dark:text-emerald-200 text-[11px]">
                  <strong>Admin Response:</strong> {fb.adminResponse}
                </div>
              ) : (
                <div className="flex gap-2">
                  <input
                    type="text"
                    placeholder="Type official response to this trader..."
                    value={replyTexts[fb.id] || ''}
                    onChange={(e) =>
                      setReplyTexts({ ...replyTexts, [fb.id]: e.target.value })
                    }
                    className="flex-1 px-3 py-2 rounded-xl bg-white dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
                  />
                  <button
                    onClick={() => handleResolveFeedback(fb.id)}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-bold rounded-xl flex items-center gap-1"
                  >
                    <Send className="w-3 h-3" />
                    <span>Send & Resolve</span>
                  </button>
                </div>
              )}
            </div>
          ))
          )}
        </div>
      </div>
    </div>
  );
}
