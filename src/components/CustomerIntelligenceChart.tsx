'use client';

import React, { useState } from 'react';
import { Clock, MousePointerClick, TrendingUp } from 'lucide-react';
import type { ProductEngagementRow, DailyEngagementPoint } from '@/lib/storefrontAnalyticsServer';

interface CustomerIntelligenceChartProps {
  products: ProductEngagementRow[];
  dailyTrend: DailyEngagementPoint[];
}

export function formatDwellDuration(seconds: number): string {
  if (!seconds || seconds <= 0) return '0s';
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export const CustomerIntelligenceChart: React.FC<CustomerIntelligenceChartProps> = ({
  products,
  dailyTrend,
}) => {
  const [metric, setMetric] = useState<'dwell' | 'interactions'>('dwell');

  const topProducts = products.slice(0, 6);
  const maxProductVal = Math.max(
    ...topProducts.map((p) =>
      metric === 'dwell' ? p.totalDwellSeconds : p.views + p.clicks + p.whatsappOrders
    ),
    1
  );

  // 7-day SVG line trend
  const trendValues = dailyTrend.map((d) =>
    metric === 'dwell' ? d.dwellMinutes : d.interactions
  );
  const maxTrend = Math.max(...trendValues, 1);
  const width = 500;
  const height = 160;
  const padX = 36;
  const padY = 22;

  const pts = dailyTrend.map((d, idx) => {
    const x = padX + (idx / Math.max(1, dailyTrend.length - 1)) * (width - padX * 2);
    const val = metric === 'dwell' ? d.dwellMinutes : d.interactions;
    const y = height - padY - (val / maxTrend) * (height - padY * 2);
    return { x, y, val, label: d.label };
  });

  const linePath = pts.reduce((acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`), '');
  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1].x} ${height - padY} L ${pts[0].x} ${height - padY} Z`
      : '';

  return (
    <div className="space-y-5">
      {/* Metric Toggle Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            Product Attention & Buyer Dwell-Time Graphs
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Visualizing which products buyers stayed on longest and tapped most on your storefront.
          </p>
        </div>

        <div className="flex bg-slate-100 dark:bg-navy-950 p-1 rounded-xl text-xs font-bold self-start">
          <button
            type="button"
            onClick={() => setMetric('dwell')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              metric === 'dwell'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            <span>Time Spent (Dwell)</span>
          </button>
          <button
            type="button"
            onClick={() => setMetric('interactions')}
            className={`px-3 py-1.5 rounded-lg flex items-center gap-1.5 transition-all ${
              metric === 'interactions'
                ? 'bg-purple-600 text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <MousePointerClick className="w-3.5 h-3.5" />
            <span>Clicks & Orders</span>
          </button>
        </div>
      </div>

      {/* Horizontal Bar Graph of Top Products */}
      <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
          {metric === 'dwell'
            ? 'Top Products by Buyer Viewing Time'
            : 'Top Products by Clicks, Views & WhatsApp Order Taps'}
        </div>

        {topProducts.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No storefront visits recorded yet. Share your Storefront link or QR code to start collecting buyer engagement!
          </div>
        ) : (
          <div className="space-y-3">
            {topProducts.map((item, idx) => {
              const rawVal =
                metric === 'dwell'
                  ? item.totalDwellSeconds
                  : item.views + item.clicks + item.whatsappOrders;
              const pct = Math.max(6, Math.round((rawVal / maxProductVal) * 100));
              const displayLabel =
                metric === 'dwell'
                  ? `${formatDwellDuration(item.totalDwellSeconds)} total (${formatDwellDuration(item.avgDwellSeconds)} avg)`
                  : `${item.views} views • ${item.clicks} clicks • ${item.whatsappOrders} orders`;

              return (
                <div key={item.productId || idx} className="space-y-1">
                  <div className="flex items-center justify-between text-xs gap-2">
                    <span className="font-bold text-slate-800 dark:text-slate-100 truncate">
                      {idx + 1}. {item.productName}
                    </span>
                    <span className="text-[11px] font-mono font-bold text-emerald-600 dark:text-emerald-400 shrink-0">
                      {displayLabel}
                    </span>
                  </div>
                  <div className="w-full h-3.5 rounded-full bg-slate-100 dark:bg-navy-950 overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-500 ${
                        metric === 'dwell'
                          ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                          : 'bg-gradient-to-r from-purple-600 to-pink-500'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* 7-Day Attention Line Graph */}
      <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
          <TrendingUp className="w-4 h-4 text-emerald-500" />
          <span>
            7-Day Storefront {metric === 'dwell' ? 'Attention Time (Minutes)' : 'Buyer Interactions'}
          </span>
        </div>

        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-40 overflow-visible">
          <defs>
            <linearGradient id="ciGrad" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={metric === 'dwell' ? '#10b981' : '#9333ea'} stopOpacity="0.35" />
              <stop offset="100%" stopColor={metric === 'dwell' ? '#10b981' : '#9333ea'} stopOpacity="0" />
            </linearGradient>
          </defs>

          {[0, 0.5, 1].map((t, i) => {
            const y = padY + t * (height - padY * 2);
            return (
              <line
                key={i}
                x1={padX}
                y1={y}
                x2={width - padX}
                y2={y}
                stroke="currentColor"
                strokeOpacity="0.08"
                strokeDasharray="4 4"
              />
            );
          })}

          {areaPath && <path d={areaPath} fill="url(#ciGrad)" />}
          {linePath && (
            <path
              d={linePath}
              fill="none"
              stroke={metric === 'dwell' ? '#10b981' : '#9333ea'}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {pts.map((p, i) => (
            <g key={i}>
              <circle
                cx={p.x}
                cy={p.y}
                r="4"
                fill={metric === 'dwell' ? '#10b981' : '#9333ea'}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <text
                x={p.x}
                y={height - 4}
                textAnchor="middle"
                className="fill-slate-400 text-[10px] font-semibold"
              >
                {p.label}
              </text>
              {p.val > 0 && (
                <text
                  x={p.x}
                  y={p.y - 9}
                  textAnchor="middle"
                  className="fill-slate-600 dark:fill-slate-300 text-[10px] font-bold"
                >
                  {metric === 'dwell' ? `${p.val}m` : p.val}
                </text>
              )}
            </g>
          ))}
        </svg>
      </div>
    </div>
  );
};
