'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  PackageCheck,
  AlertCircle,
  TrendingUp,
  PlusCircle,
  Truck,
  BookOpen,
  Users,
  Layers,
  ShieldCheck,
  ShieldAlert,
  ArrowUpRight,
  Sparkles,
  BarChart3,
  Settings,
  Shield,
  CheckCircle2,
  Share2,
  X,
  Smartphone,
  ArrowRight,
  Activity,
  MessageSquare,
} from 'lucide-react';
import { storage } from '@/lib/storage';
import { Waybill, TraderProfile, SalesLog } from '@/types';
import { formatNaira } from '@/lib/formatters';
import { WaybillCard } from '@/components/WaybillCard';
import { UgwoItem } from '@/components/UgwoItem';
import { StockBroadcastModal } from '@/components/StockBroadcastModal';
import {
  confirmHabitShortcut,
  dismissHabitShortcut,
  evaluateUserHabit,
  HabitEvaluation,
} from '@/lib/habitEngine';
import { publishStorefrontToCloud } from '@/lib/storefrontSync';
import { syncIncomingBankTransfers } from '@/lib/bankAutoSync';

export default function DashboardPage() {
  const router = useRouter();
  const [profile, setProfile] = useState<TraderProfile>(storage.getProfile());
  const [waybills, setWaybills] = useState<Waybill[]>([]);
  const [sales, setSales] = useState<SalesLog[]>([]);
  const [isBroadcastModalOpen, setIsBroadcastModalOpen] = useState(false);
  const [isReminderDismissed, setIsReminderDismissed] = useState(false);
  const [habitEval, setHabitEval] = useState<HabitEvaluation | null>(null);

  const refreshData = () => {
    setProfile(storage.getProfile());
    setWaybills(storage.getWaybills());
    setSales(storage.getSalesLogs());
    setIsReminderDismissed(storage.isStatusReminderDismissedToday());
  };

  useEffect(() => {
    refreshData();
    publishStorefrontToCloud().catch(() => {});
    syncIncomingBankTransfers().then((res) => {
      if (res.reconciledCount > 0) refreshData();
    });

    // Check 10–15+ day usage pattern to reduce friction for frequent workspaces
    try {
      const evaluation = evaluateUserHabit();
      if (evaluation.status === 'auto' && evaluation.section) {
        const alreadyAutoNavigated = sessionStorage.getItem('chinux_habit_auto_opened');
        if (!alreadyAutoNavigated) {
          sessionStorage.setItem('chinux_habit_auto_opened', evaluation.section.path);
          sessionStorage.setItem('chinux_habit_auto_label', evaluation.section.label);
          router.replace(evaluation.section.path);
          return;
        }
      }
      setHabitEval(evaluation);
    } catch {}

    const handleRoleChange = () => refreshData();
    window.addEventListener('chinux_role_changed', handleRoleChange);
    return () => window.removeEventListener('chinux_role_changed', handleRoleChange);
  }, [router]);

  const totalUgwo = waybills.reduce((acc, curr) => acc + curr.ugwoBalance, 0);
  const activeWaybills = waybills.filter((wb) => wb.status !== 'collected');
  const overdueWaybills = waybills.filter(
    (wb) => wb.ugwoBalance > 0 && new Date(wb.dueDate) < new Date()
  );

  const todaySales = sales.filter(
    (s) => new Date(s.date).toDateString() === new Date().toDateString()
  );
  const todayRevenue = todaySales.reduce((acc, curr) => acc + curr.totalRevenue, 0);
  const todayProfit = todaySales.reduce((acc, curr) => acc + curr.netProfit, 0);

  const isOga = profile.activeRole === 'oga';
  const canViewProfit = isOga || profile.permissions.apprenticeCanViewProfit;

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Top Banner / Market Identity */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-br from-emerald-700 via-teal-800 to-navy-900 text-white shadow-xl relative overflow-hidden">
        <div className="relative z-10 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            {/* App brand pill */}
            <span className="text-[11px] font-bold uppercase tracking-wider px-2.5 py-1 rounded-full bg-white/20 backdrop-blur-md text-emerald-100 flex items-center gap-1.5 border border-white/10">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Chinux TradeBill
            </span>

            {/* Role Status Tag */}
            <div className="flex items-center gap-1.5 text-xs bg-black/30 px-3 py-1 rounded-xl backdrop-blur-md">
              {isOga ? (
                <>
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span className="font-bold text-emerald-300">Oga View (Full Access)</span>
                </>
              ) : (
                <>
                  <ShieldAlert className="w-3.5 h-3.5 text-amber-400" />
                  <span className="font-bold text-amber-300">Nwaboyi View (Restricted)</span>
                </>
              )}
            </div>
          </div>

          {/* Business name — only shows when the trader has set it */}
          {profile.businessName ? (
            <>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">{profile.businessName}</h1>
              {profile.tagline && (
                <p className="text-xs text-emerald-100/90 max-w-xl">{profile.tagline}</p>
              )}
            </>
          ) : (
            <>
              <h1 className="text-xl sm:text-2xl font-black tracking-tight">
                CHIN<span className="text-emerald-300">UX</span>{' '}
                <span className="text-emerald-200">TradeBill</span>
              </h1>
              <p className="text-xs text-emerald-100/80 max-w-xl">
                Welcome! Set up your business name and profile in{' '}
                <Link href="/settings" className="underline font-semibold hover:text-white">Settings</Link> to get started.
              </p>
            </>
          )}

          <div className="pt-2 flex flex-wrap gap-2 text-xs">
            <Link
              href="/new"
              className="px-4 py-2 bg-white text-emerald-900 font-extrabold rounded-xl hover:bg-emerald-50 active:scale-95 transition-all shadow-md flex items-center gap-1.5"
            >
              <PlusCircle className="w-4 h-4 text-emerald-700" />
              <span>Create Waybill</span>
            </Link>
            <Link
              href="/logbook"
              className="px-4 py-2 bg-emerald-900/60 hover:bg-emerald-900/80 text-white font-bold rounded-xl border border-emerald-500/30 transition-all flex items-center gap-1.5"
            >
              <BookOpen className="w-4 h-4" />
              <span>Record Sale</span>
            </Link>
            <Link
              href="/stats"
              className="px-3.5 py-2 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-xl transition-all flex items-center gap-1"
            >
              <BarChart3 className="w-4 h-4" />
              <span>Stats Chart</span>
            </Link>
            <Link
              href="/intelligence"
              className="px-3.5 py-2 bg-purple-600/80 hover:bg-purple-600 text-white font-semibold rounded-xl transition-all flex items-center gap-1"
            >
              <Activity className="w-4 h-4" />
              <span>Customer Intelligence</span>
            </Link>
          </div>
        </div>

        {/* Ambient background decoration */}
        <div className="absolute -right-10 -bottom-10 w-64 h-64 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
      </div>

      {/* 🌅 DAILY WHATSAPP STATUS BROADCAST REMINDER (Togglable in Settings) */}
      {profile.messagingSettings?.dailyStatusReminder !== false && !isReminderDismissed && (
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-r from-purple-900/90 via-indigo-950 to-slate-900 border border-purple-500/50 shadow-xl text-white flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 animate-fadeIn">
          <div className="flex items-start gap-3.5">
            <div className="p-2.5 rounded-2xl bg-purple-500/20 text-purple-300 border border-purple-400/30 shrink-0 mt-0.5">
              <Smartphone className="w-5 h-5 text-purple-300" />
            </div>
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="text-xs font-black uppercase tracking-wider text-purple-300">
                  🌅 Morning WhatsApp Status Reminder
                </span>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold">
                  Recommended Daily
                </span>
              </div>
              <p className="text-xs text-slate-300 leading-relaxed max-w-xl">
                Good morning Chief! Keep your retail & interstate buyers active. Select today&apos;s available stock and upload price flyers to your WhatsApp Status before your competitors take their orders.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
            <button
              type="button"
              onClick={() => setIsBroadcastModalOpen(true)}
              className="flex-1 sm:flex-initial px-4 py-2.5 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs rounded-xl shadow-lg shadow-emerald-500/20 transition-all flex items-center justify-center gap-1.5 active:scale-95"
            >
              <Share2 className="w-4 h-4" />
              <span>Select & Post to Status</span>
            </button>
            <Link
              href="/settings#alarm"
              className="px-3 py-2.5 bg-purple-600/40 hover:bg-purple-600/60 border border-purple-400/40 text-purple-100 rounded-xl text-xs font-bold transition-all"
              title="Set custom reminder alarm times"
            >
              Set Alarm
            </Link>
            <button
              type="button"
              onClick={() => {
                storage.dismissStatusReminderForToday();
                setIsReminderDismissed(true);
              }}
              className="px-3 py-2.5 bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 rounded-xl text-xs font-bold transition-all"
              title="Dismiss reminder until tomorrow"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* ⚡ 10–15 DAY SMART ROUTINE SUGGESTION (Reduces friction when pattern holds) */}
      {habitEval?.status === 'prompt' && habitEval.section && (
        <div className="p-4 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fadeIn">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-xl bg-emerald-500/20 text-emerald-400 shrink-0 mt-0.5">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-slate-900 dark:text-white">
                  Jump Straight to {habitEval.section.label}?
                </span>
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                  {habitEval.daysUsingApp}d Routine • {habitEval.sharePercent}% of activity
                </span>
              </div>
              <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-0.5">
                Over your last {habitEval.daysUsingApp} days, you carry out most of your shop work in{' '}
                <strong>{habitEval.section.label}</strong>. Open straight there automatically unless your routine changes?
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (!habitEval.section) return;
                confirmHabitShortcut(habitEval.section.path);
                router.push(habitEval.section.path);
              }}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-sm transition-all flex items-center gap-1"
            >
              <span>Go & Auto-Open Next Time</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
            <Link
              href={habitEval.section.path}
              className="px-3 py-2 rounded-xl bg-slate-200 dark:bg-navy-800 hover:bg-slate-300 dark:hover:bg-navy-700 text-slate-800 dark:text-slate-200 font-bold text-xs transition-all"
            >
              Open Once
            </Link>
            <button
              type="button"
              onClick={() => {
                dismissHabitShortcut(3);
                setHabitEval(null);
              }}
              className="px-2.5 py-2 rounded-xl text-slate-500 hover:text-red-400 text-xs font-semibold transition-all"
            >
              Not Now
            </button>
          </div>
        </div>
      )}

      {/* Financial Metric Cards Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* Active Dispatches */}
        <Link
          href="/waybill"
          className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-emerald-500/50 transition-all group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>In Transit</span>
            <div className="p-1.5 rounded-lg bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 group-hover:scale-110 transition-transform">
              <Truck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">
            {activeWaybills.length}
          </div>
          <div className="text-[11px] text-blue-600 dark:text-blue-400 font-medium mt-1 flex items-center gap-1">
            <span>Active Cargo</span>
            <ArrowUpRight className="w-3 h-3" />
          </div>
        </Link>

        {/* Total Ugwo (Debt) */}
        <Link
          href="/ugwo"
          className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-red-500/50 transition-all group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Unpaid Ugwo</span>
            <div className="p-1.5 rounded-lg bg-red-50 dark:bg-red-950/60 text-red-600 dark:text-red-400 group-hover:scale-110 transition-transform">
              <AlertCircle className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-red-600 dark:text-red-400 mt-2">
            {formatNaira(totalUgwo)}
          </div>
          <div className="text-[11px] text-slate-400 font-medium mt-1 flex items-center gap-1">
            <span>{overdueWaybills.length} Overdue</span>
            <ArrowUpRight className="w-3 h-3 text-red-500" />
          </div>
        </Link>

        {/* Today's Revenue */}
        <Link
          href="/logbook"
          className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm hover:border-emerald-500/50 transition-all group"
        >
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Today's Sales</span>
            <div className="p-1.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600 dark:text-emerald-400 group-hover:scale-110 transition-transform">
              <BookOpen className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-2">
            {formatNaira(todayRevenue)}
          </div>
          <div className="text-[11px] text-emerald-600 dark:text-emerald-400 font-medium mt-1">
            {todaySales.length} Transactions Logged
          </div>
        </Link>

        {/* Today's Net Profit (Oga Privileged) */}
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <div className="flex items-center justify-between text-slate-500 text-xs font-semibold">
            <span>Net Profit</span>
            <div className="p-1.5 rounded-lg bg-teal-50 dark:bg-teal-950/60 text-teal-600 dark:text-teal-400">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-600 dark:text-emerald-400 mt-2">
            {canViewProfit ? formatNaira(todayProfit) : '🔒 Private'}
          </div>
          <div className="text-[11px] text-slate-400 font-medium mt-1">
            {canViewProfit ? (todayRevenue > 0 ? `${((todayProfit / todayRevenue) * 100).toFixed(1)}% Net Margin` : 'Zero sales recorded') : 'Oga view only'}
          </div>
        </div>
      </div>

      {/* Quick Access Feature Hub */}
      <div className="grid grid-cols-3 sm:grid-cols-6 gap-2 text-center text-xs">
        <Link
          href="/catalog"
          className="p-3 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all flex flex-col items-center gap-1.5"
        >
          <div className="p-2 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-600">
            <Layers className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-800 dark:text-slate-200">Catalog</span>
        </Link>

        <Link
          href="/logistics"
          className="p-3 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all flex flex-col items-center gap-1.5"
        >
          <div className="p-2 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-blue-600">
            <Truck className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-800 dark:text-slate-200">Transit</span>
        </Link>

        <Link
          href="/customers"
          className="p-3 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all flex flex-col items-center gap-1.5"
        >
          <div className="p-2 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600">
            <Users className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-800 dark:text-slate-200">Buyers CRM</span>
        </Link>

        <Link
          href="/stats"
          className="p-3 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all flex flex-col items-center gap-1.5"
        >
          <div className="p-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-600">
            <BarChart3 className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-800 dark:text-slate-200">Line Graphs</span>
        </Link>

        <Link
          href="/audit"
          className="p-3 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all flex flex-col items-center gap-1.5"
        >
          <div className="p-2 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-600">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-800 dark:text-slate-200">Audit Log</span>
        </Link>

        <Link
          href="/settings"
          className="p-3 bg-white dark:bg-navy-900 rounded-2xl border border-slate-200 dark:border-slate-800 hover:border-emerald-500 transition-all flex flex-col items-center gap-1.5"
        >
          <div className="p-2 rounded-xl bg-slate-100 dark:bg-navy-950 text-slate-700 dark:text-slate-300">
            <Settings className="w-5 h-5" />
          </div>
          <span className="font-bold text-slate-800 dark:text-slate-200">Shop Settings</span>
        </Link>
      </div>

      {/* Main Split Section: Waybills & Overdue Ugwo */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left 2 Cols: Active Interstate Waybills */}
        <div className="lg:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <PackageCheck className="w-5 h-5 text-emerald-600" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Recent Interstate Dispatches
              </h2>
            </div>
            <Link
              href="/waybill"
              className="text-xs font-bold text-emerald-600 dark:text-emerald-400 hover:underline"
            >
              View All ({waybills.length}) →
            </Link>
          </div>

          <div className="space-y-3">
            {waybills.length === 0 ? (
              <div className="p-8 text-center rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-3">
                <PackageCheck className="w-10 h-10 text-slate-300 dark:text-slate-600 mx-auto" />
                <div className="font-extrabold text-slate-800 dark:text-slate-200 text-sm">No Interstate Dispatches Yet</div>
                <p className="text-xs text-slate-500 max-w-sm mx-auto">
                  Your waybill ledger is clean and ready. Tap below to create your first cargo dispatch with a secret 4-digit pickup PIN!
                </p>
                <Link
                  href="/new"
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs rounded-xl shadow-md transition-all hover:scale-105"
                >
                  <PlusCircle className="w-4 h-4" />
                  <span>Create First Waybill</span>
                </Link>
              </div>
            ) : (
              waybills.slice(0, 3).map((wb) => (
                <WaybillCard
                  key={wb.id}
                  waybill={wb}
                  profile={profile}
                  onStatusChange={() => refreshData()}
                />
              ))
            )}
          </div>
        </div>

        {/* Right 1 Col: Urgent Ugwo / Overdue Debts */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-5 h-5 text-red-500" />
              <h2 className="text-base font-extrabold text-slate-900 dark:text-white">
                Follow-Up Debtors
              </h2>
            </div>
            <Link
              href="/ugwo"
              className="text-xs font-bold text-red-600 dark:text-red-400 hover:underline"
            >
              Ugwo Hub →
            </Link>
          </div>

          <div className="space-y-3">
            {waybills.filter((wb) => wb.ugwoBalance > 0).length === 0 ? (
              <div className="p-6 text-center rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <div className="font-extrabold text-slate-800 dark:text-slate-200 text-xs">🎉 Zero Outstanding Ugwo!</div>
                <p className="text-[11px] text-slate-500">All customer balances are clear. No pending debts to collect.</p>
              </div>
            ) : (
              waybills
                .filter((wb) => wb.ugwoBalance > 0)
                .slice(0, 3)
                .map((wb) => (
                  <UgwoItem
                    key={wb.id}
                    waybill={wb}
                    profile={profile}
                    onPaymentSettled={() => refreshData()}
                  />
                ))
            )}
          </div>
        </div>
      </div>

      {/* WhatsApp Stock Broadcast & Status Modal */}
      <StockBroadcastModal
        isOpen={isBroadcastModalOpen}
        onClose={() => setIsBroadcastModalOpen(false)}
      />
    </div>
  );
}
