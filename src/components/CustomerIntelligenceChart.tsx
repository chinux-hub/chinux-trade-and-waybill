'use client';

import React, { useState } from 'react';
import { Clock, MousePointerClick, TrendingUp, Maximize2, X } from 'lucide-react';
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
  const [expandedModal, setExpandedModal] = useState<'products' | 'trend' | null>(null);
  const [selectedProduct, setSelectedProduct] = useState<ProductEngagementRow | null>(null);
  const [selectedPointIdx, setSelectedPointIdx] = useState<number | null>(null);

  const topProducts = products.slice(0, 6);
  const expandedProducts = products.slice(0, 20);
  const maxProductVal = Math.max(
    ...expandedProducts.map((p) =>
      metric === 'dwell' ? p.totalDwellSeconds : p.views + p.clicks + p.whatsappOrders
    ),
    1
  );

  // SVG trend geometry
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
    return { x, y, val, label: d.label, date: d.date, raw: d };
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
            Product Attention &amp; Buyer Dwell-Time Graphs
          </h2>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Click any bar, data point, or Expand button to view full buyer numbers accurately.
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
            <span>Clicks &amp; Orders</span>
          </button>
        </div>
      </div>

      {/* Horizontal Bar Graph of Top Products (Clickable & Expandable) */}
      <div className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="text-xs font-extrabold text-slate-700 dark:text-slate-200">
            {metric === 'dwell'
              ? 'Top Products by Buyer Viewing Time'
              : 'Top Products by Clicks, Views & WhatsApp Order Taps'}
          </div>
          {products.length > 0 && (
            <button
              type="button"
              onClick={() => setExpandedModal('products')}
              className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 hover:text-emerald-500 flex items-center gap-1"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expand</span>
            </button>
          )}
        </div>

        {topProducts.length === 0 ? (
          <div className="py-8 text-center text-xs text-slate-400">
            No storefront visits recorded yet. Share your Storefront link or QR code to start collecting buyer engagement!
          </div>
        ) : (
          <div className="space-y-2.5">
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
                <button
                  type="button"
                  key={item.productId || idx}
                  onClick={() => {
                    setSelectedProduct(item);
                    setExpandedModal('products');
                  }}
                  className="w-full text-left space-y-1 p-1.5 -mx-1.5 rounded-xl hover:bg-slate-50 dark:hover:bg-navy-950/60 transition-colors cursor-pointer"
                  title="Click bar to inspect exact buyer attention data"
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
      </div>

      {/* Attention Line Graph (Clickable & Expandable) */}
      <div
        onClick={() => setExpandedModal('trend')}
        className="p-5 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3 cursor-zoom-in hover:border-emerald-500/40 transition-colors"
        title="Click graph to expand and inspect exact data points"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-700 dark:text-slate-200">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>
              Storefront {metric === 'dwell' ? 'Attention Time (Minutes)' : 'Buyer Interactions'}
            </span>
          </div>
          <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-[11px] font-bold text-slate-600 dark:text-slate-300 flex items-center gap-1">
            <Maximize2 className="w-3 h-3" />
            <span>Expand</span>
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
            <g
              key={i}
              onClick={(e) => {
                e.stopPropagation();
                setSelectedPointIdx(i);
                setExpandedModal('trend');
              }}
              className="cursor-pointer"
            >
              <circle
                cx={p.x}
                cy={p.y}
                r="4.5"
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

      {/* EXPANDED CUSTOMER INTELLIGENCE MODAL */}
      {expandedModal && (
        <div
          onClick={() => setExpandedModal(null)}
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-6 animate-fadeIn"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 rounded-3xl p-5 sm:p-6 shadow-2xl space-y-5 max-h-[92vh] overflow-y-auto"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div>
                <span className="text-[10px] font-black uppercase tracking-wider text-purple-500">
                  Expanded Accurate Buyer Telemetry
                </span>
                <h3 className="text-lg font-black text-slate-900 dark:text-white">
                  {expandedModal === 'products'
                    ? 'Full Product Attention Breakdown'
                    : `Storefront ${metric === 'dwell' ? 'Attention Time' : 'Buyer Interactions'} Trend`}
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setExpandedModal(null)}
                className="p-2 rounded-xl bg-slate-100 dark:bg-navy-950 text-slate-500 hover:text-white hover:bg-slate-800"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {expandedModal === 'products' ? (
              <div className="space-y-4">
                {selectedProduct && (
                  <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 grid grid-cols-2 sm:grid-cols-5 gap-3 text-xs">
                    <div className="col-span-2 sm:col-span-2">
                      <span className="text-[10px] uppercase font-bold text-emerald-500 block">
                        Selected Product ({selectedProduct.category})
                      </span>
                      <strong className="text-sm text-slate-900 dark:text-white">
                        {selectedProduct.productName}
                      </strong>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 block">Total Dwell</span>
                      <strong className="font-mono text-emerald-500">
                        {formatDwellDuration(selectedProduct.totalDwellSeconds)}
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
                      <strong className="font-mono text-purple-500">
                        {selectedProduct.whatsappOrders}
                      </strong>
                    </div>
                  </div>
                )}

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
                      {expandedProducts.map((item, idx) => (
                        <tr
                          key={item.productId || idx}
                          onClick={() => setSelectedProduct(item)}
                          className={`cursor-pointer transition-colors ${
                            selectedProduct?.productId === item.productId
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
              </div>
            ) : (
              <div className="space-y-4">
                <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-72 overflow-visible">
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
                          strokeOpacity="0.1"
                          strokeDasharray="4 4"
                        />
                        <text x={2} y={y + 3} fontSize="8.5" className="fill-slate-400 font-mono">
                          {metric === 'dwell' ? `${tick}m` : tick}
                        </text>
                      </g>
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
                    <g
                      key={i}
                      onClick={() => setSelectedPointIdx(i)}
                      className="cursor-pointer"
                    >
                      <circle
                        cx={p.x}
                        cy={p.y}
                        r={selectedPointIdx === i ? 7 : 5}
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
                      <text
                        x={p.x}
                        y={p.y - 10}
                        textAnchor="middle"
                        className="fill-slate-300 text-[9.5px] font-mono font-bold"
                      >
                        {metric === 'dwell' ? `${p.val}m` : p.val}
                      </text>
                    </g>
                  ))}
                </svg>

                <div className="overflow-x-auto rounded-2xl border border-slate-200 dark:border-slate-800">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 dark:bg-navy-950 text-slate-500 text-[10px] uppercase font-bold">
                      <tr>
                        <th className="px-4 py-2">Bucket</th>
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
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
