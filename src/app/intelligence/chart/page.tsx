'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Activity, ArrowLeft, Crown, Lock } from 'lucide-react';
import { storage } from '@/lib/storage';
import { TraderProfile } from '@/types';
import { CustomerIntelligenceChart } from '@/components/CustomerIntelligenceChart';
import type {
  DailyEngagementPoint,
  ProductEngagementRow,
} from '@/lib/storefrontAnalyticsServer';

function FullIntelligenceChartContent() {
  const searchParams = useSearchParams();
  const focusParam = searchParams.get('focus');
  const metricParam = searchParams.get('metric');
  const productParam = searchParams.get('product');
  const pointParam = searchParams.get('point');

  const initialFocus: 'all' | 'products' | 'trend' =
    focusParam === 'products' || focusParam === 'trend' ? focusParam : 'all';
  const initialMetric: 'dwell' | 'interactions' =
    metricParam === 'interactions' ? 'interactions' : 'dwell';
  const initialPointIdx =
    pointParam !== null && !Number.isNaN(Number(pointParam)) ? Number(pointParam) : null;

  const [profile, setProfile] = useState<TraderProfile>(storage.getProfile());
  const [hasAccess, setHasAccess] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [products, setProducts] = useState<ProductEngagementRow[]>([]);
  const [dailyTrend, setDailyTrend] = useState<DailyEngagementPoint[]>([]);

  useEffect(() => {
    const prof = storage.getProfile();
    setProfile(prof);
    const subActive = storage.isUserSubscribed();
    const trialActive = storage.isTrialActive();
    const unlocked = subActive || trialActive;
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
          setProducts(Array.isArray(data.products) ? data.products : []);
          setDailyTrend(Array.isArray(data.dailyTrend) ? data.dailyTrend : []);
        }
      })
      .catch(() => {})
      .finally(() => setIsLoading(false));
  }, []);

  return (
    <div className="space-y-6 animate-fadeIn pb-16 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Activity className="w-6 h-6 text-purple-600" />
            Expanded Customer Intelligence Charts
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Full buyer dwell-time graphs, product ranking table, and interaction trends for {profile.businessName || 'your shop'}.
          </p>
        </div>

        <Link
          href="/intelligence"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-purple-500 self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Customer Intelligence</span>
        </Link>
      </div>

      {!hasAccess ? (
        <div className="p-8 rounded-3xl bg-white dark:bg-navy-900 border border-purple-500/40 text-center space-y-4">
          <Lock className="w-8 h-8 text-amber-500 mx-auto" />
          <div className="text-sm font-black text-slate-900 dark:text-white">
            Free Trial Ended — Upgrade to View Customer Intelligence Charts
          </div>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent('chinux-open-subscription'))}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs rounded-xl inline-flex items-center gap-1.5"
          >
            <Crown className="w-4 h-4" />
            <span>Choose a Plan</span>
          </button>
        </div>
      ) : isLoading ? (
        <div className="p-10 text-center text-xs text-slate-400">Loading accurate buyer telemetry...</div>
      ) : (
        <CustomerIntelligenceChart
          products={products}
          dailyTrend={dailyTrend}
          isFullPage
          initialFocus={initialFocus}
          initialMetric={initialMetric}
          initialProductId={productParam}
          initialPointIdx={initialPointIdx}
        />
      )}
    </div>
  );
}

export default function FullIntelligenceChartPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-xs text-slate-400">Loading Customer Intelligence Charts...</div>
      }
    >
      <FullIntelligenceChartContent />
    </Suspense>
  );
}
