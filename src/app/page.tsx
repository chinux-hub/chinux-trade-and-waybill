'use client';

import React, { useEffect, useState, Suspense } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { LogIn, UserPlus, Users, Sparkles, ArrowRight } from 'lucide-react';
import WelcomePage from './welcome/page';
import { storage } from '@/lib/storage';
import { AuthModal } from '@/components/AuthModal';

function RootHomePageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isInstalledMode, setIsInstalledMode] = useState(false);
  const [checked, setChecked] = useState(false);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [authDefaultMode, setAuthDefaultMode] = useState<'login' | 'signup'>('signup');

  useEffect(() => {
    const hasProduct = searchParams.get('product') || searchParams.get('id') || searchParams.get('item');
    const isStore = searchParams.get('store');

    if (hasProduct || isStore) {
      router.replace(`/store?${searchParams.toString()}`);
      return;
    }

    // If trader is already signed in on this device/app, route straight to dashboard
    const user = storage.getCurrentUser();
    if (user) {
      router.replace('/dashboard');
      return;
    }

    const standalone =
      typeof window !== 'undefined' &&
      (window.matchMedia('(display-mode: standalone)').matches ||
        (window.navigator as any).standalone === true ||
        searchParams.get('installed') === '1');

    setIsInstalledMode(standalone);
    setChecked(true);
  }, [router, searchParams]);

  if (!checked) {
    return (
      <div className="min-h-screen bg-[#F8F4EC] dark:bg-slate-950 flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-500/40 flex items-center justify-center animate-pulse">
          <span className="font-black text-emerald-600 dark:text-emerald-400 text-lg">CX</span>
        </div>
      </div>
    );
  }

  // On installed app when signed out or first-time launch, skip landing page and show Login / Signup / Apprentice Join
  if (isInstalledMode) {
    return (
      <div className="min-h-screen bg-[#F8F4EC] dark:bg-slate-950 flex flex-col items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white dark:bg-navy-900 rounded-3xl border border-slate-200 dark:border-slate-800 p-6 sm:p-8 shadow-2xl space-y-6 text-center">
          <div className="w-16 h-16 rounded-2xl overflow-hidden bg-white border border-emerald-500/30 shadow-md mx-auto">
            <img src="/chinux-logo.png" alt="Chinux TradeBill" className="w-full h-full object-cover" />
          </div>

          <div className="space-y-1.5">
            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-600 dark:text-emerald-400">
              Chinux TradeBill App
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-slate-900 dark:text-white">
              Welcome to Your Wholesale Desk
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              Create your shop account, sign back into your existing shop, or join your Oga&apos;s store as an apprentice.
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() => {
                setAuthDefaultMode('signup');
                setIsAuthOpen(true);
              }}
              className="w-full py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs sm:text-sm rounded-2xl shadow-lg shadow-emerald-600/25 flex items-center justify-center gap-2 transition-all active:scale-95"
            >
              <UserPlus className="w-4 h-4" />
              <span>Create Business Account (Oga / Shop Owner)</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setAuthDefaultMode('login');
                setIsAuthOpen(true);
              }}
              className="w-full py-3 bg-slate-900 dark:bg-slate-800 hover:bg-slate-800 dark:hover:bg-slate-700 text-white font-bold text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 transition-all"
            >
              <LogIn className="w-4 h-4 text-emerald-400" />
              <span>Sign In to Existing Account</span>
            </button>

            <Link
              href="/join"
              className="w-full py-3 bg-amber-50 dark:bg-amber-950/40 hover:bg-amber-100 dark:hover:bg-amber-950/60 border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-300 font-bold text-xs sm:text-sm rounded-2xl flex items-center justify-center gap-2 transition-all"
            >
              <Users className="w-4 h-4" />
              <span>Join Shop as Apprentice (Nwaboyi)</span>
            </Link>
          </div>

          <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
            <Link
              href="/welcome"
              className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-emerald-600 dark:hover:text-emerald-400 transition-colors"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              <span>View Landing Page (How Chinux Works)</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        </div>

        <AuthModal
          isOpen={isAuthOpen}
          defaultMode={authDefaultMode}
          onClose={() => {
            setIsAuthOpen(false);
            if (storage.getCurrentUser()) {
              router.replace('/dashboard');
            }
          }}
        />
      </div>
    );
  }

  return <WelcomePage />;
}

export default function RootHomePage() {
  return (
    <Suspense fallback={<WelcomePage />}>
      <RootHomePageContent />
    </Suspense>
  );
}
