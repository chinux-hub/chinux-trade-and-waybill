'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { ArrowLeft, BarChart3 } from 'lucide-react';
import { storage } from '@/lib/storage';
import { SalesLog, TraderProfile } from '@/types';
import { ProfitLineChart } from '@/components/ProfitLineChart';

function FullStatsChartContent() {
  const searchParams = useSearchParams();
  const typeParam = searchParams.get('type');
  const metricParam = searchParams.get('metric');
  const dayParam = searchParams.get('day');

  const initialChartType: 'line' | 'bar' | 'pie' =
    typeParam === 'bar' || typeParam === 'pie' ? typeParam : 'line';
  const initialMetric: 'profit' | 'revenue' = metricParam === 'revenue' ? 'revenue' : 'profit';
  const initialDayIndex =
    dayParam !== null && !Number.isNaN(Number(dayParam)) ? Number(dayParam) : null;

  const [profile, setProfile] = useState<TraderProfile>(storage.getProfile());
  const [sales, setSales] = useState<SalesLog[]>([]);

  useEffect(() => {
    setProfile(storage.getProfile());
    setSales(storage.getSalesLogs());
  }, []);

  const isOga = profile.activeRole === 'oga';
  const canViewProfit = isOga || profile.permissions.apprenticeCanViewProfit;

  const daysOfWeek = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const chartData = Array.from({ length: 7 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (6 - i));
    const dayLabel = i === 6 ? 'Today' : daysOfWeek[d.getDay()];
    const dateStr = d.toISOString().split('T')[0];

    const daySales = sales.filter((s) => s.date.startsWith(dateStr));
    const rev = daySales.reduce((sum, item) => sum + (item.totalRevenue || 0), 0);
    const prof = daySales.reduce((sum, item) => sum + (item.netProfit || 0), 0);

    return {
      label: dayLabel,
      revenue: rev,
      profit: prof,
    };
  });

  return (
    <div className="space-y-6 animate-fadeIn pb-16 max-w-6xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <BarChart3 className="w-6 h-6 text-emerald-600" />
            Expanded Trade Performance Chart
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Click any point, bar, slice, or table row to inspect exact daily revenue and profit totals.
          </p>
        </div>

        <Link
          href="/stats"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Stats</span>
        </Link>
      </div>

      <ProfitLineChart
        data={chartData}
        canViewProfit={canViewProfit}
        isFullPage
        initialChartType={initialChartType}
        initialMetric={initialMetric}
        initialDayIndex={initialDayIndex}
      />
    </div>
  );
}

export default function FullStatsChartPage() {
  return (
    <Suspense
      fallback={
        <div className="p-10 text-center text-xs text-slate-400">Loading Full Stats Chart...</div>
      }
    >
      <FullStatsChartContent />
    </Suspense>
  );
}
