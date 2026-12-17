'use client';

import React, { useState } from 'react';
import { TrendingUp, BarChart2, PieChart as PieIcon, LineChart as LineIcon, Lock } from 'lucide-react';
import { formatNaira } from '@/lib/formatters';

interface DataPoint {
  label: string;
  revenue: number;
  profit: number;
}

interface ProfitLineChartProps {
  data: DataPoint[];
  canViewProfit: boolean;
}

const PIE_COLORS = [
  '#10b981', // emerald
  '#3b82f6', // blue
  '#a855f7', // purple
  '#f59e0b', // amber
  '#ec4899', // pink
  '#14b8a6', // teal
  '#6366f1', // indigo
];

export const ProfitLineChart: React.FC<ProfitLineChartProps> = ({ data, canViewProfit }) => {
  const [activeTab, setActiveTab] = useState<'profit' | 'revenue'>('profit');
  const [chartType, setChartType] = useState<'line' | 'bar' | 'pie'>('line');
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!canViewProfit && activeTab === 'profit') {
    return (
      <div className="p-8 rounded-2xl bg-slate-50 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-center space-y-3">
        <div className="w-12 h-12 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-600 dark:text-amber-400 mx-auto flex items-center justify-center">
          <Lock className="w-6 h-6" />
        </div>
        <div className="font-bold text-slate-800 dark:text-slate-200 text-sm">Profit Chart Restricted by Oga</div>
        <p className="text-xs text-slate-500 max-w-sm mx-auto">
          Your Oga has configured apprentice permissions to keep wholesale cost and profit margins private. You can still view sales revenue.
        </p>
        <button
          type="button"
          onClick={() => setActiveTab('revenue')}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold rounded-xl"
        >
          Switch to Revenue Chart
        </button>
      </div>
    );
  }

  if (data.length === 0) {
    return (
      <div className="p-8 text-center text-slate-400 text-xs">
        No sales data recorded yet. Log daily transactions to see your stats chart!
      </div>
    );
  }

  const values = data.map((d) => (activeTab === 'profit' ? d.profit : d.revenue));
  const totalSum = values.reduce((acc, v) => acc + Math.max(0, v), 0);
  const maxValue = Math.max(...values, 10000);
  const height = 190;
  const width = 520;
  const paddingX = 40;
  const paddingY = 26;

  // Line Chart coordinates
  const points = data.map((d, index) => {
    const x = paddingX + (index / (data.length - 1 || 1)) * (width - paddingX * 2);
    const val = activeTab === 'profit' ? d.profit : d.revenue;
    const y = height - paddingY - (Math.max(0, val) / maxValue) * (height - paddingY * 2);
    return { x, y, val, data: d };
  });

  const pathD = points.reduce((acc, pt, i) => {
    return i === 0 ? `M ${pt.x} ${pt.y}` : `${acc} L ${pt.x} ${pt.y}`;
  }, '');

  const areaD =
    points.length > 0
      ? `${pathD} L ${points[points.length - 1].x} ${height - paddingY} L ${points[0].x} ${height - paddingY} Z`
      : '';

  // Pie Chart geometry
  const pieRadius = 70;
  const pieCx = 90;
  const pieCy = 90;
  let cumulativeAngle = -Math.PI / 2;

  const pieSlices = data.map((d, i) => {
    const val = Math.max(0, activeTab === 'profit' ? d.profit : d.revenue);
    const ratio = totalSum > 0 ? val / totalSum : 0;
    const sliceAngle = ratio * Math.PI * 2;
    const startAngle = cumulativeAngle;
    const endAngle = cumulativeAngle + sliceAngle;
    cumulativeAngle = endAngle;

    const x1 = pieCx + pieRadius * Math.cos(startAngle);
    const y1 = pieCy + pieRadius * Math.sin(startAngle);
    const x2 = pieCx + pieRadius * Math.cos(endAngle);
    const y2 = pieCy + pieRadius * Math.sin(endAngle);
    const largeArc = sliceAngle > Math.PI ? 1 : 0;

    const path =
      ratio >= 0.9999
        ? `M ${pieCx} ${pieCy - pieRadius} A ${pieRadius} ${pieRadius} 0 1 1 ${pieCx - 0.01} ${pieCy - pieRadius} Z`
        : ratio > 0
        ? `M ${pieCx} ${pieCy} L ${x1} ${y1} A ${pieRadius} ${pieRadius} 0 ${largeArc} 1 ${x2} ${y2} Z`
        : '';

    return {
      label: d.label,
      val,
      pct: totalSum > 0 ? ((val / totalSum) * 100).toFixed(1) : '0.0',
      color: PIE_COLORS[i % PIE_COLORS.length],
      path,
    };
  });

  const chartAccent = activeTab === 'profit' ? '#059669' : '#2563eb';

  return (
    <div className="w-full bg-white dark:bg-navy-900 p-5 rounded-2xl border border-slate-200 dark:border-slate-800 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="text-xs font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-emerald-500" />
            <span>Trade Performance Stats Chart (Last 7 Days)</span>
          </div>
          <div className="text-lg font-black text-slate-900 dark:text-white mt-0.5">
            {activeTab === 'profit'
              ? formatNaira(data.reduce((acc, curr) => acc + curr.profit, 0)) + ' Net Profit'
              : formatNaira(data.reduce((acc, curr) => acc + curr.revenue, 0)) + ' Total Revenue'}
          </div>
        </div>

        {/* Controls: Chart Form Switcher (Line / Bar / Pie) & Metric Switcher */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Chart Type Switcher */}
          <div className="flex bg-slate-100 dark:bg-navy-950 p-1 rounded-xl text-xs font-bold">
            <button
              type="button"
              onClick={() => setChartType('line')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all ${
                chartType === 'line'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Line Chart"
            >
              <LineIcon className="w-3.5 h-3.5" />
              <span>Line</span>
            </button>
            <button
              type="button"
              onClick={() => setChartType('bar')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all ${
                chartType === 'bar'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Bar Chart"
            >
              <BarChart2 className="w-3.5 h-3.5" />
              <span>Bar</span>
            </button>
            <button
              type="button"
              onClick={() => setChartType('pie')}
              className={`px-2.5 py-1 rounded-lg flex items-center gap-1 transition-all ${
                chartType === 'pie'
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 shadow-sm'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
              title="Pie Chart"
            >
              <PieIcon className="w-3.5 h-3.5" />
              <span>Pie</span>
            </button>
          </div>

          {/* Metric Switch */}
          <div className="flex bg-slate-100 dark:bg-navy-950 p-1 rounded-xl text-xs font-bold">
            {canViewProfit && (
              <button
                type="button"
                onClick={() => setActiveTab('profit')}
                className={`px-3 py-1 rounded-lg transition-all ${
                  activeTab === 'profit'
                    ? 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-white'
                }`}
              >
                Net Profit
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('revenue')}
              className={`px-3 py-1 rounded-lg transition-all ${
                activeTab === 'revenue'
                  ? 'bg-blue-600 text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-black dark:hover:text-white'
              }`}
            >
              Revenue
            </button>
          </div>
        </div>
      </div>

      {/* 1. LINE CHART */}
      {chartType === 'line' && (
        <div className="relative w-full overflow-hidden">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 overflow-visible">
            <defs>
              <linearGradient id="profitGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#10b981" stopOpacity="0.0" />
              </linearGradient>
              <linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#3b82f6" stopOpacity="0.35" />
                <stop offset="100%" stopColor="#3b82f6" stopOpacity="0.0" />
              </linearGradient>
            </defs>

            <line
              x1={paddingX}
              y1={paddingY}
              x2={width - paddingX}
              y2={paddingY}
              stroke="currentColor"
              className="text-slate-100 dark:text-slate-800"
              strokeDasharray="4 4"
            />
            <line
              x1={paddingX}
              y1={height - paddingY}
              x2={width - paddingX}
              y2={height - paddingY}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
            />

            <path
              d={areaD}
              fill={activeTab === 'profit' ? 'url(#profitGrad)' : 'url(#revGrad)'}
            />
            <path
              d={pathD}
              fill="none"
              stroke={chartAccent}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />

            {points.map((pt, i) => (
              <g
                key={i}
                onMouseEnter={() => setHoverIndex(i)}
                onMouseLeave={() => setHoverIndex(null)}
                className="cursor-pointer"
              >
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r={hoverIndex === i ? 6 : 4}
                  fill={chartAccent}
                  stroke="#ffffff"
                  strokeWidth="2"
                  className="transition-all"
                />
                <text
                  x={pt.x}
                  y={height - 8}
                  textAnchor="middle"
                  fontSize="10"
                  className="fill-slate-400 font-mono"
                >
                  {pt.data.label}
                </text>
              </g>
            ))}
          </svg>

          {hoverIndex !== null && points[hoverIndex] && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 rounded-xl shadow-xl text-xs font-mono font-bold pointer-events-none">
              {points[hoverIndex].data.label}: {formatNaira(points[hoverIndex].val)}
            </div>
          )}
        </div>
      )}

      {/* 2. BAR CHART */}
      {chartType === 'bar' && (
        <div className="relative w-full overflow-hidden">
          <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-48 overflow-visible">
            <line
              x1={paddingX}
              y1={paddingY}
              x2={width - paddingX}
              y2={paddingY}
              stroke="currentColor"
              className="text-slate-100 dark:text-slate-800"
              strokeDasharray="4 4"
            />
            <line
              x1={paddingX}
              y1={height - paddingY}
              x2={width - paddingX}
              y2={height - paddingY}
              stroke="currentColor"
              className="text-slate-200 dark:text-slate-800"
            />

            {data.map((d, i) => {
              const val = Math.max(0, activeTab === 'profit' ? d.profit : d.revenue);
              const chartWidth = width - paddingX * 2;
              const slotWidth = chartWidth / data.length;
              const barWidth = Math.min(34, slotWidth * 0.6);
              const x = paddingX + i * slotWidth + (slotWidth - barWidth) / 2;
              const usableH = height - paddingY * 2;
              const barH = Math.max(4, (val / maxValue) * usableH);
              const y = height - paddingY - barH;

              return (
                <g
                  key={i}
                  onMouseEnter={() => setHoverIndex(i)}
                  onMouseLeave={() => setHoverIndex(null)}
                  className="cursor-pointer"
                >
                  <rect
                    x={x}
                    y={y}
                    width={barWidth}
                    height={barH}
                    rx="6"
                    fill={chartAccent}
                    opacity={hoverIndex === i ? 1 : 0.82}
                    className="transition-all"
                  />
                  <text
                    x={x + barWidth / 2}
                    y={height - 8}
                    textAnchor="middle"
                    fontSize="10"
                    className="fill-slate-400 font-mono"
                  >
                    {d.label}
                  </text>
                </g>
              );
            })}
          </svg>

          {hoverIndex !== null && data[hoverIndex] && (
            <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 rounded-xl shadow-xl text-xs font-mono font-bold pointer-events-none">
              {data[hoverIndex].label}:{' '}
              {formatNaira(activeTab === 'profit' ? data[hoverIndex].profit : data[hoverIndex].revenue)}
            </div>
          )}
        </div>
      )}

      {/* 3. PIE CHART */}
      {chartType === 'pie' && (
        <div className="flex flex-col sm:flex-row items-center justify-center gap-6 py-2">
          {totalSum <= 0 ? (
            <div className="py-10 text-center text-xs text-slate-400">
              No positive {activeTab === 'profit' ? 'net profit' : 'revenue'} recorded in the last 7 days for a pie breakdown.
            </div>
          ) : (
            <>
              <svg viewBox="0 0 180 180" className="w-44 h-44 shrink-0">
                {pieSlices.map((s, i) =>
                  s.path ? (
                    <path
                      key={i}
                      d={s.path}
                      fill={s.color}
                      stroke="#0f172a"
                      strokeWidth="1.5"
                      onMouseEnter={() => setHoverIndex(i)}
                      onMouseLeave={() => setHoverIndex(null)}
                      className="cursor-pointer transition-opacity hover:opacity-90"
                    />
                  ) : null
                )}
                <circle cx={pieCx} cy={pieCy} r="28" className="fill-white dark:fill-navy-900" />
                <text
                  x={pieCx}
                  y={pieCy + 3}
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="bold"
                  className="fill-slate-700 dark:fill-slate-200 font-mono"
                >
                  7 Days
                </text>
              </svg>

              <div className="grid grid-cols-2 sm:grid-cols-1 gap-1.5 w-full max-w-xs text-xs">
                {pieSlices.map((s, i) => (
                  <div
                    key={i}
                    onMouseEnter={() => setHoverIndex(i)}
                    onMouseLeave={() => setHoverIndex(null)}
                    className={`flex items-center justify-between px-2.5 py-1.5 rounded-xl border transition-colors ${
                      hoverIndex === i
                        ? 'border-emerald-500 bg-emerald-500/10'
                        : 'border-slate-100 dark:border-slate-800 bg-slate-50/70 dark:bg-navy-950/60'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: s.color }}
                      />
                      <span className="font-bold text-slate-700 dark:text-slate-200">{s.label}</span>
                    </div>
                    <span className="font-mono text-[11px] font-bold text-slate-600 dark:text-slate-300">
                      {formatNaira(s.val)} ({s.pct}%)
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
