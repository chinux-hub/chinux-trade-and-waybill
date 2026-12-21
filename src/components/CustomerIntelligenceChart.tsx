'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, MousePointerClick, TrendingUp, Maximize2 } from 'lucide-react';
import type { ProductEngagementRow, DailyEngagementPoint } from '@/lib/storefrontAnalyticsServer';

interface CustomerIntelligenceChartProps {
  products: ProductEngagementRow[];
  dailyTrend: DailyEngagementPoint[];
  isFullPage?: boolean;
  initialFocus?: 'all' | 'products' | 'trend';
  initialMetric?: 'dwell' | 'interactions';
  initialProductId?: string | null;
  initialPointIdx?: number | null;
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
  isFullPage = false,
  initialFocus = 'all',
  initialMetric = 'dwell',
  initialProductId = null,
  initialPointIdx = null,
}) => {
  const router = useRouter();
  const [metric, setMetric] = useState<'dwell' | 'interactions'>(initialMetric);
  const [focusView, setFocusView] = useState<'all' | 'products' | 'trend'>(initialFocus);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialProductId);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(initialPointIdx);

  const visibleProducts = isFullPage ? products.slice(0, 20) : products.slice(0, 6);
  const maxProductVal = Math.max(
    ...visibleProducts.map((p) =>
      metric === 'dwell' ? p.totalDwellSeconds : p.views + p.clicks + p.whatsappOrders
    ),
    1
  );

  // SVG trend geometry
  const trendValues = dailyTrend.map((d) =>
    metric === 'dwell' ? d.dwellMinutes : d.interactions
  );
  const maxTrend = Math.max(...trendValues, 1);
  const width = 540;
  const height = isFullPage ? 220 : 160;
  const padX = 40;
  const padY = 24;

  const pts = dailyTrend.map((d, idx) => {
    const x = padX + (idx / Math.max(1, dailyTrend.length - 1)) * (width - padX * 2);
    const val = metric === 'dwell' ? d.dwellMinutes : d.interactions;
    const y = height - padY - (val / maxTrend) * (height - padY * 2);
    return { x, y, val, label: d.label, date: d.date, raw: d };
  });

  const linePath = pts.reduce((acc, p, i) => (i === 0 ? `M ${p.x} ${p.y}` : `${acc} L ${p.x} ${p.y}`), '');
  const areaPath =
    pts.length > 0
      ? `${linePath} L ${pts[pts.length - 1].x} ${height - padY} L ${pts[0].x} ${height - padY} Z`
      : '';

  const selectedProduct = products.find((p) => p.productId === selectedProductId) || null;

  const openChartPage = (
    focus: 'products' | 'trend' | 'all',
    opts?: { productId?: string; pointIdx?: number }
  ) => {
    if (isFullPage) {
      if (focus !== 'all') setFocusView(focus);
      if (opts?.productId) setSelectedProductId(opts.productId);
      if (typeof opts?.pointIdx === 'number') setSelectedPointIdx(opts.pointIdx);
      return;
    }

    const q = new URLSearchParams();
    q.set('focus', focus);
    q.set('metric', metric);
    if (opts?.productId) q.set('product', opts.productId);
    if (typeof opts?.pointIdx === 'number') q.set('point', String(opts.pointIdx));
    router.push(`/intelligence/chart?${q.toString()}`);
  };

  return (
    <div className="space-y-5">
      {/* Metric Toggle Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white">
            Product Attention &amp; Buyer Dwell-Time Graphs
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            {isFullPage
              ? 'Full-page view of buyer dwell times, interactions, and exact table figures.'
              : 'Click any bar, data point, or Full Page button to open on a dedicated page.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          {isFullPage && (
            <div className="flex bg-slate-100 dark:bg-navy-950 p-1 rounded-xl text-xs font-bold">
              {(['all', 'products', 'trend'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFocusView(tab)}
                  className={`px-2.5 py-1.5 rounded-lg capitalize transition-all ${
                    focusView === tab
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                      : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {tab === 'all' ? 'All Charts' : tab === 'products' ? 'Products' : 'Trend'}
                </button>
              ))}
            </div>
          )}

          <div className="flex bg-slate-100 dark:bg-navy-950 p-1 rounded-xl text-xs font-bold">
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
              <span>Clicks &amp; Orders</span>
            </button>
          </div>
        </div>
      </div>

      {/* 1. Product Attention Bars */}
      {(!isFullPage || focusView === 'all' || focusView === 'products') && (
        <div className="p-5 sm:p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
              {metric === 'dwell'
                ? 'Top Products by Buyer Viewing Time'
                : 'Top Products by Clicks, Views & WhatsApp Order Taps'}
            </div>
            {!isFullPage && products.length > 0 && (
              <button
                type="button"
                onClick={() => openChartPage('products')}
                className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-[11px] font-bold text-white flex items-center gap-1 shadow-sm"
              >
                <Maximize2 className="w-3 h-3" />
                <span>Full Page</span>
              </button>
            )}
          </div>

          {visibleProducts.length === 0 ? (
            <div className="py-8 text-center text-xs text-slate-400">
              No storefront visits recorded yet. Share your Storefront link or QR code to start collecting buyer engagement!
            </div>
          ) : (
            <div className="space-y-2.5">
              {visibleProducts.map((item, idx) => {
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
                  <button
                    type="button"
                    key={item.productId || idx}
                    onClick={() => openChartPage('products', { productId: item.productId })}
                    className={`w-full text-left space-y-1 p-2 rounded-xl transition-colors cursor-pointer ${
                      selectedProductId === item.productId
                        ? 'bg-emerald-500/15 ring-1 ring-emerald-500/40'
                        : 'hover:bg-slate-50 dark:hover:bg-navy-950/60'
                    }`}
                  >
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
                  </button>
                );
              })}
            </div>
          )}

          {isFullPage && selectedProduct && (
            <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="col-span-2 sm:col-span-1">
                <span className="text-[10px] uppercase font-bold text-emerald-500 block">
                  {selectedProduct.category}
                </span>
                <strong className="text-sm text-slate-900 dark:text-white">
                  {selectedProduct.productName}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Total / Avg Dwell</span>
                <strong className="font-mono text-emerald-500">
                  {formatDwellDuration(selectedProduct.totalDwellSeconds)} ({formatDwellDuration(selectedProduct.avgDwellSeconds)})
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">Views / Clicks</span>
                <strong className="font-mono text-slate-900 dark:text-white">
                  {selectedProduct.views} / {selectedProduct.clicks}
                </strong>
              </div>
              <div>
                <span className="text-[10px] text-slate-400 block">WhatsApp Orders</span>
                <strong className="font-mono text-purple-500">{selectedProduct.whatsappOrders}</strong>
              </div>
            </div>
          )}

          {isFullPage && visibleProducts.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-navy-950 text-slate-500 text-[10px] uppercase font-bold">
                  <tr>
                    <th className="px-4 py-2.5">Product</th>
                    <th className="px-4 py-2.5 text-right">Dwell Total</th>
                    <th className="px-4 py-2.5 text-right">Avg / Buyer</th>
                    <th className="px-4 py-2.5 text-right">Views</th>
                    <th className="px-4 py-2.5 text-right">Clicks</th>
                    <th className="px-4 py-2.5 text-right">WA Orders</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {visibleProducts.map((item, idx) => (
                    <tr
                      key={item.productId || idx}
                      onClick={() => setSelectedProductId(item.productId)}
                      className={`cursor-pointer transition-colors ${
                        selectedProductId === item.productId
                          ? 'bg-emerald-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-navy-950/60'
                      }`}
                    >
                      <td className="px-4 py-2 font-bold text-slate-900 dark:text-white">
                        {idx + 1}. {item.productName}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-emerald-500 font-bold">
                        {formatDwellDuration(item.totalDwellSeconds)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono text-slate-500">
                        {formatDwellDuration(item.avgDwellSeconds)}
                      </td>
                      <td className="px-4 py-2 text-right font-mono">{item.views}</td>
                      <td className="px-4 py-2 text-right font-mono">{item.clicks}</td>
                      <td className="px-4 py-2 text-right font-mono text-purple-500 font-bold">
                        {item.whatsappOrders}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* 2. Attention Trend Line Graph */}
      {(!isFullPage || focusView === 'all' || focusView === 'trend') && (
        <div
          onClick={() => !isFullPage && openChartPage('trend')}
          className={`p-5 sm:p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-4 ${
            !isFullPage ? 'cursor-pointer hover:border-emerald-500/40 transition-colors' : ''
          }`}
          title={!isFullPage ? 'Click to open full chart page' : undefined}
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
              <TrendingUp className="w-4 h-4 text-emerald-500" />
              <span>
                Storefront {metric === 'dwell' ? 'Attention Time (Minutes)' : 'Buyer Interactions'}
              </span>
            </div>
            {!isFullPage && (
              <span className="px-3 py-1.5 rounded-xl bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 shadow-sm">
                <Maximize2 className="w-3 h-3" />
                <span>Full Page</span>
              </span>
            )}
          </div>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            className={`w-full overflow-visible ${isFullPage ? 'h-72 sm:h-80' : 'h-40'}`}
          >
            <defs>
              <linearGradient id={`ciGrad-${isFullPage ? 'full' : 'card'}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={metric === 'dwell' ? '#10b981' : '#9333ea'} stopOpacity="0.35" />
                <stop offset="100%" stopColor={metric === 'dwell' ? '#10b981' : '#9333ea'} stopOpacity="0" />
              </linearGradient>
            </defs>

            {[0, 0.5, 1].map((t, i) => {
              const y = padY + t * (height - padY * 2);
              const tick = Number((maxTrend * (1 - t)).toFixed(1));
              return (
                <g key={i}>
                  <line
                    x1={padX}
                    y1={y}
                    x2={width - padX}
                    y2={y}
                    stroke="currentColor"
                    strokeOpacity="0.08"
                    strokeDasharray="4 4"
                  />
                  {isFullPage && (
                    <text x={2} y={y + 3} fontSize="8.5" className="fill-slate-400 font-mono">
                      {metric === 'dwell' ? `${tick}m` : tick}
                    </text>
                  )}
                </g>
              );
            })}

            {areaPath && (
              <path
                d={areaPath}
                fill={`url(#ciGrad-${isFullPage ? 'full' : 'card'})`}
              />
            )}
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
              <g
                key={i}
                onClick={(e) => {
                  e.stopPropagation();
                  openChartPage('trend', { pointIdx: i });
                }}
                className="cursor-pointer"
              >
                <circle
                  cx={p.x}
                  cy={p.y}
                  r={selectedPointIdx === i ? 7 : 4.5}
                  fill={selectedPointIdx === i ? '#f59e0b' : metric === 'dwell' ? '#10b981' : '#9333ea'}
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
                {(p.val > 0 || isFullPage) && (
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

          {isFullPage && dailyTrend.length > 0 && (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 dark:bg-navy-950 text-slate-500 text-[10px] uppercase font-bold">
                  <tr>
                    <th className="px-4 py-2">Period</th>
                    <th className="px-4 py-2 text-right">Buyer Interactions</th>
                    <th className="px-4 py-2 text-right">Dwell Time (Minutes)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {dailyTrend.map((d, idx) => (
                    <tr
                      key={idx}
                      onClick={() => setSelectedPointIdx(idx)}
                      className={`cursor-pointer ${
                        selectedPointIdx === idx
                          ? 'bg-emerald-500/15'
                          : 'hover:bg-slate-50 dark:hover:bg-navy-950/60'
                      }`}
                    >
                      <td className="px-4 py-2 font-bold text-slate-900 dark:text-white">{d.label}</td>
                      <td className="px-4 py-2 text-right font-mono">{d.interactions}</td>
                      <td className="px-4 py-2 text-right font-mono text-emerald-500 font-bold">
                        {d.dwellMinutes}m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
