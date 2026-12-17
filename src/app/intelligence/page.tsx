'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  Activity,
  ArrowLeft,
  Clock,
  Crown,
  Lock,
  MessageCircle,
  Sparkles,
  Users,
  MousePointerClick,
} from 'lucide-react';
import { storage } from '@/lib/storage';
import { TraderProfile } from '@/types';
import {
  CustomerIntelligenceChart,
  formatDwellDuration,
} from '@/components/CustomerIntelligenceChart';
import type {
  CategoryAttentionRow,
  DailyEngagementPoint,
  ProductEngagementRow,
  TraderSuggestion,
} from '@/lib/storefrontAnalyticsServer';

export default function CustomerIntelligencePage() {
  const [profile, setProfile] = useState<TraderProfile>(storage.getProfile());
  const [hasAccess, setHasAccess] = useState(false);
  const [isSubscribed, setIsSubscribed] = useState(false);
  const [trialDaysLeft, setTrialDaysLeft] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [summary, setSummary] = useState({
    totalVisitors: 0,
    totalInteractions: 0,
    totalWhatsappOrders: 0,
    totalDwellSeconds: 0,
    avgSessionSeconds: 0,
  });
  const [products, setProducts] = useState<ProductEngagementRow[]>([]);
  const [categories, setCategories] = useState<CategoryAttentionRow[]>([]);
  const [dailyTrend, setDailyTrend] = useState<DailyEngagementPoint[]>([]);
  const [suggestions, setSuggestions] = useState<TraderSuggestion[]>([]);

  useEffect(() => {
    const load = () => {
      const prof = storage.getProfile();
      setProfile(prof);
      const subActive = storage.isUserSubscribed();
      const trialActive = storage.isTrialActive();
      const remaining = storage.getTrialDaysRemaining();
      const unlocked = subActive || trialActive;

      setIsSubscribed(subActive);
      setTrialDaysLeft(remaining);
      setHasAccess(unlocked);

      if (!unlocked) {
        setIsLoading(false);
        return;
      }

      const params = new URLSearchParams();
      if (prof.phone) params.set('phone', prof.phone);
      if (prof.businessName) params.set('shop', prof.businessName);
      params.set('tier', subActive ? prof.subscriptionTier || 'monthly' : 'monthly');

      fetch(`/api/analytics/merchant?${params.toString()}`)
        .then((res) => res.json())
        .then((data) => {
          if (data?.success) {
            setSummary(data.summary || summary);
            setProducts(Array.isArray(data.products) ? data.products : []);
            setCategories(Array.isArray(data.categories) ? data.categories : []);
            setDailyTrend(Array.isArray(data.dailyTrend) ? data.dailyTrend : []);
            setSuggestions(Array.isArray(data.suggestions) ? data.suggestions : []);
          }
        })
        .catch(() => {})
        .finally(() => setIsLoading(false));
    };

    load();
    window.addEventListener('chinux_data_updated', load);
    return () => window.removeEventListener('chinux_data_updated', load);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const topProduct = products[0];

  return (
    <div className="space-y-6 animate-fadeIn pb-16 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Activity className="w-6 h-6 text-purple-600" />
              Customer Intelligence & Buyer Dwell Time
            </h1>
            <span className="text-[10px] font-black uppercase px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-300 dark:border-amber-800">
              {!isSubscribed && trialDaysLeft > 0
                ? `Free Trial • ${trialDaysLeft}d left`
                : profile.subscriptionTier === 'daily'
                ? 'Daily Pass • 24h Window'
                : profile.subscriptionTier === 'weekly'
                ? 'Weekly Pass • 7-Day Window'
                : profile.subscriptionTier === 'yearly'
                ? 'Yearly Pro • 365-Day Window'
                : 'Monthly Pro • 30-Day Window'}
            </span>
            {isSubscribed && profile.subscriptionExpiryDate && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                Active until {new Date(profile.subscriptionExpiryDate).toLocaleDateString()}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            {!isSubscribed && trialDaysLeft > 0
              ? `Included free during your ${trialDaysLeft}-day free trial! See which products buyers viewed longest, engagement scores, and smart suggestions.`
              : `Available for your active ${profile.subscriptionTier === 'daily' ? 'Daily (24-Hour)' : profile.subscriptionTier === 'weekly' ? 'Weekly (7-Day)' : profile.subscriptionTier === 'yearly' ? 'Yearly (365-Day)' : 'Monthly (30-Day)'} subscription timeframe. See which products buyers viewed longest, engagement scores, and smart suggestions.`}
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

      {/* Paid Package Paywall Gate (Only after Free Trial ends & unsubscribed) */}
      {!hasAccess ? (
        <div className="relative overflow-hidden rounded-3xl border-2 border-purple-500/40 bg-white dark:bg-navy-900 p-8 sm:p-12 text-center shadow-xl space-y-4">
          <div className="w-16 h-16 rounded-2xl bg-gradient-to-br from-amber-500 to-purple-600 text-white flex items-center justify-center mx-auto shadow-lg">
            <Lock className="w-8 h-8" />
          </div>
          <div className="space-y-1.5 max-w-lg mx-auto">
            <span className="text-[11px] font-black uppercase tracking-wider text-purple-600 dark:text-purple-400">
              CHINUX PAID PACKAGE FEATURE
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              Unlock Customer Intelligence & Dwell-Time Graphs
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
              Know exactly which products buyers spend the most time viewing on your{' '}
              <strong>{profile.businessName || 'Digital Storefront'}</strong>, track click-to-WhatsApp order trends, and view visual analytics graphs.
            </p>
          </div>

          <div className="flex flex-wrap justify-center gap-2 text-[11px] font-bold text-slate-700 dark:text-slate-200">
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('chinux-open-subscription', {
                    detail: { tier: 'daily', reason: 'Unlock Customer Intelligence & Dwell-Time Graphs with the ₦200 Daily Pass.' },
                  })
                )
              }
              className="px-3 py-1.5 rounded-full bg-emerald-100 dark:bg-emerald-950 hover:ring-2 ring-emerald-500 text-emerald-700 dark:text-emerald-300 transition-all cursor-pointer"
            >
              Daily Pass: ₦200
            </button>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('chinux-open-subscription', {
                    detail: { tier: 'weekly', reason: 'Unlock Customer Intelligence & Dwell-Time Graphs with the ₦1,000 Weekly Pass.' },
                  })
                )
              }
              className="px-3 py-1.5 rounded-full bg-purple-100 dark:bg-purple-950 hover:ring-2 ring-purple-500 text-purple-700 dark:text-purple-300 transition-all cursor-pointer"
            >
              Weekly Pass: ₦1,000
            </button>
            <button
              type="button"
              onClick={() =>
                window.dispatchEvent(
                  new CustomEvent('chinux-open-subscription', {
                    detail: { tier: 'monthly', reason: 'Unlock Customer Intelligence & Dwell-Time Graphs with the ₦3,500 Monthly Plan.' },
                  })
                )
              }
              className="px-3 py-1.5 rounded-full bg-amber-100 dark:bg-amber-950 hover:ring-2 ring-amber-500 text-amber-700 dark:text-amber-300 transition-all cursor-pointer"
            >
              Monthly: ₦3,500
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              window.dispatchEvent(
                new CustomEvent('chinux-open-subscription', {
                  detail: { reason: 'Subscribe to unlock Customer Intelligence & Storefront Dwell-Time Graphs.' },
                })
              )
            }
            className="px-6 py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-black text-xs sm:text-sm rounded-2xl shadow-lg inline-flex items-center gap-2 transition-all active:scale-95"
          >
            <Crown className="w-4 h-4 text-amber-300" />
            <span>Upgrade Plan to Unlock Customer Intelligence</span>
          </button>
        </div>
      ) : (
        <>
          {/* Summary KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Unique Store Buyers</span>
                <Users className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {summary.totalVisitors}
              </div>
              <span className="text-[10px] text-slate-400">Tracked via storefront cookie</span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Total Buyer Time</span>
                <Clock className="w-4 h-4 text-blue-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {formatDwellDuration(summary.totalDwellSeconds)}
              </div>
              <span className="text-[10px] text-slate-400">
                Avg {formatDwellDuration(summary.avgSessionSeconds)} per visitor
              </span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>Product Interactions</span>
                <MousePointerClick className="w-4 h-4 text-purple-500" />
              </div>
              <div className="text-2xl font-black text-slate-900 dark:text-white">
                {summary.totalInteractions}
              </div>
              <span className="text-[10px] text-slate-400">Views & item taps</span>
            </div>

            <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-1">
              <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
                <span>WhatsApp Order Taps</span>
                <MessageCircle className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400">
                {summary.totalWhatsappOrders}
              </div>
              <span className="text-[10px] text-slate-400 truncate block">
                {topProduct ? `Top: ${topProduct.productName}` : 'Share link to track'}
              </span>
            </div>
          </div>

          {isLoading ? (
            <div className="p-10 text-center text-xs text-slate-400">
              Loading storefront engagement intelligence...
            </div>
          ) : (
            <>
              {/* Smart Trader Suggestions Based on Collected Data */}
              {suggestions.length > 0 && (
                <div className="p-5 rounded-3xl bg-gradient-to-br from-emerald-950/90 via-slate-900 to-purple-950/70 border border-emerald-500/40 text-white space-y-3 shadow-lg">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 font-black text-sm">
                      <Sparkles className="w-4 h-4 text-amber-400" />
                      <span>Smart Business Suggestions (Based on Buyer Data)</span>
                    </div>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      {suggestions.length} Insight{suggestions.length === 1 ? '' : 's'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    {suggestions.map((s) => (
                      <div
                        key={s.id}
                        className="p-4 rounded-2xl bg-slate-950/70 border border-slate-800 space-y-2 flex flex-col justify-between"
                      >
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span
                              className={`text-[9px] font-black uppercase px-2 py-0.5 rounded-full ${
                                s.priority === 'high'
                                  ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                  : s.priority === 'medium'
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                                  : 'bg-purple-500/20 text-purple-300 border border-purple-500/40'
                              }`}
                            >
                              {s.priority === 'high'
                                ? 'High Impact'
                                : s.priority === 'medium'
                                ? 'Restock Signal'
                                : 'Pro Tip'}
                            </span>
                          </div>
                          <h3 className="font-extrabold text-xs sm:text-sm text-white">
                            {s.title}
                          </h3>
                          <p className="text-[11px] text-slate-300 leading-relaxed">
                            {s.detail}
                          </p>
                        </div>
                        <Link
                          href={s.actionHref}
                          className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-400 hover:text-emerald-300 pt-1"
                        >
                          <span>{s.actionLabel} →</span>
                        </Link>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Interactive Graphs */}
              <CustomerIntelligenceChart products={products} dailyTrend={dailyTrend} />

              {/* Top Category & Detailed Table */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                {/* Category Interest Breakdown */}
                <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3">
                  <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800 dark:text-white">
                    <Sparkles className="w-4 h-4 text-amber-500" />
                    <span>Most Engaged Categories</span>
                  </div>
                  {categories.length === 0 ? (
                    <p className="text-xs text-slate-400">No category visits recorded yet.</p>
                  ) : (
                    <div className="space-y-2.5">
                      {categories.map((cat) => (
                        <div
                          key={cat.category}
                          className="p-3 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs"
                        >
                          <div>
                            <div className="font-bold text-slate-900 dark:text-white">
                              {cat.category}
                            </div>
                            <div className="text-[10px] text-slate-500">
                              {cat.views + cat.clicks} taps • {cat.whatsappOrders} orders
                            </div>
                          </div>
                          <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400 text-[11px]">
                            {formatDwellDuration(cat.totalDwellSeconds)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Detailed Per-Product Dwell Table */}
                <div className="lg:col-span-2 p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3 overflow-x-auto">
                  <div className="text-xs font-extrabold text-slate-800 dark:text-white">
                    Product Engagement Leaderboard
                  </div>
                  {products.length === 0 ? (
                    <p className="text-xs text-slate-400 py-4">
                      No product engagement events yet. Open and browse your storefront link to verify tracking live!
                    </p>
                  ) : (
                    <table className="w-full text-left text-xs">
                      <thead className="text-[10px] uppercase text-slate-400 border-b border-slate-100 dark:border-slate-800">
                        <tr>
                          <th className="py-2 pr-3">Product</th>
                          <th className="py-2 px-2">Views/Clicks</th>
                          <th className="py-2 px-2">Orders</th>
                          <th className="py-2 px-2">Total Time</th>
                          <th className="py-2 pl-2 text-right">Avg Time</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800/70">
                        {products.map((p) => (
                          <tr key={p.productId}>
                            <td className="py-2.5 pr-3">
                              <div className="font-bold text-slate-900 dark:text-white">
                                {p.productName}
                              </div>
                              <div className="text-[10px] text-slate-400">{p.category}</div>
                            </td>
                            <td className="py-2.5 px-2 font-mono">{p.views + p.clicks}</td>
                            <td className="py-2.5 px-2 font-mono text-emerald-600 font-bold">
                              {p.whatsappOrders}
                            </td>
                            <td className="py-2.5 px-2 font-mono font-bold">
                              {formatDwellDuration(p.totalDwellSeconds)}
                            </td>
                            <td className="py-2.5 pl-2 text-right font-mono text-purple-600 dark:text-purple-400">
                              {formatDwellDuration(p.avgDwellSeconds)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
