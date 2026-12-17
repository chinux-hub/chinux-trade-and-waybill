'use client';

import React, { useState, useEffect } from 'react';
import { X, Sparkles, Check, Zap, Shield, Crown, Building2, CreditCard, AlertCircle, ChevronDown, ChevronUp } from 'lucide-react';
import { storage } from '@/lib/storage';
import { formatNaira } from '@/lib/formatters';

interface SubscriptionModalProps {
  isOpen: boolean;
  onClose: () => void;
  reason?: string;
  initialTier?: 'daily' | 'weekly' | 'monthly' | 'yearly';
}

export const SubscriptionModal: React.FC<SubscriptionModalProps> = ({
  isOpen,
  onClose,
  reason,
  initialTier,
}) => {
  const [selectedTier, setSelectedTier] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>(initialTier || 'monthly');
  const [showOtherPlans, setShowOtherPlans] = useState<boolean>(
    initialTier === 'daily' || initialTier === 'weekly'
  );

  useEffect(() => {
    if (isOpen && initialTier) {
      setSelectedTier(initialTier);
      if (initialTier === 'daily' || initialTier === 'weekly') {
        setShowOtherPlans(true);
      }
    }
  }, [isOpen, initialTier]);
  const [isSuccess, setIsSuccess] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isVerifying, setIsVerifying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const policy = storage.getPolicy() || {};
  const profile = storage.getProfile() || {};
  const trialDaysLeft = storage.getTrialDaysRemaining() || 0;
  const isSubscribed = storage.isUserSubscribed();
  const dailyPrice = policy.proPlanDailyPrice || 200;
  const weeklyPrice = policy.proPlanWeeklyPrice || 1000;
  const monthlyPrice = policy.proPlanMonthlyPrice || 3500;
  const yearlyPrice = policy.proPlanYearlyPrice || 35000;
  const currentUser = storage.getCurrentUser();

  const planPrices: Record<'daily' | 'weekly' | 'monthly' | 'yearly', number> = {
    daily: dailyPrice,
    weekly: weeklyPrice,
    monthly: monthlyPrice,
    yearly: yearlyPrice,
  };

  useEffect(() => {
    if (!isOpen || isSubscribed) return;
    const params = new URLSearchParams();
    if (currentUser?.id && !currentUser.id.startsWith('local-')) params.set('userId', currentUser.id);
    if (currentUser?.email) params.set('email', currentUser.email);
    if (profile?.phone) params.set('phone', profile.phone);
    if (!params.toString()) return;

    fetch(`/api/payments/status?${params.toString()}`)
      .then((res) => res.json())
      .then((data) => {
        if (data?.active) {
          const t = data.tier;
          const tier = t === 'daily' || t === 'weekly' || t === 'yearly' ? t : 'monthly';
          storage.activateSubscription(tier, 'VERIFIED-SERVER-SYNC');
          setIsSuccess(true);
        }
      })
      .catch(() => {});
  }, [isOpen, isSubscribed, currentUser?.id, currentUser?.email, profile?.phone]);

  if (!isOpen) return null;

  const verifyPaystackPayment = async (reference: string) => {
    setIsVerifying(true);
    setPayError(null);
    try {
      const res = await fetch('/api/payments/paystack/verify', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reference,
          tier: selectedTier,
          email: currentUser?.email || 'trader@chinux.ng',
          phone: profile?.phone || '',
          userId: currentUser?.id && !currentUser.id.startsWith('local-') ? currentUser.id : undefined,
          businessName: profile?.businessName || currentUser?.businessName || '',
        }),
      });

      const data = await res.json();
      if (!res.ok || !data?.verified) {
        setPayError(
          data?.error ||
            'Could not confirm your Paystack payment. If you were debited, please wait 1 minute or contact support with reference: ' +
              reference
        );
        setIsProcessing(false);
        setIsVerifying(false);
        return;
      }

      storage.activateSubscription(selectedTier, reference);
      setIsProcessing(false);
      setIsVerifying(false);
      setIsSuccess(true);
      setTimeout(() => {
        setIsSuccess(false);
        onClose();
      }, 2500);
    } catch (err: any) {
      setPayError('Network error while verifying payment with server. Please check your connection and try again.');
      setIsProcessing(false);
      setIsVerifying(false);
    }
  };

  const handleSubscribe = () => {
    setPayError(null);
    const amount = planPrices[selectedTier];
    const email = currentUser?.email || 'trader@chinux.ng';
    const paystackKey = process.env.NEXT_PUBLIC_PAYSTACK_PUBLIC_KEY || policy.paystackPublicKey;

    if (!paystackKey || typeof window === 'undefined') {
      setPayError(
        'Online payment checkout is not yet configured. Please contact Chinux support or configure Paystack API keys.'
      );
      return;
    }

    setIsProcessing(true);

    const triggerPaystackPopup = () => {
      // @ts-ignore
      if (window.PaystackPop) {
        // @ts-ignore
        const handler = window.PaystackPop.setup({
          key: paystackKey,
          email: email,
          amount: amount * 100, // Paystack requires amount in Kobo
          currency: 'NGN',
          ref: 'CHX-' + Date.now() + '-' + Math.floor(Math.random() * 100000),
          metadata: {
            custom_fields: [
              {
                display_name: 'Business Name',
                variable_name: 'business_name',
                value: profile.businessName || currentUser?.businessName || 'Chinux Trader',
              },
              {
                display_name: 'Plan Tier',
                variable_name: 'plan_tier',
                value: selectedTier,
              },
              {
                display_name: 'Phone',
                variable_name: 'phone',
                value: profile.phone || '',
              },
              {
                display_name: 'User ID',
                variable_name: 'user_id',
                value: currentUser?.id || '',
              },
            ],
          },
          callback: (response: { reference: string }) => {
            verifyPaystackPayment(response.reference);
          },
          onClose: () => {
            setIsProcessing(false);
            setPayError('Payment window closed before checkout was completed.');
          },
        });
        handler.openIframe();
      } else {
        setIsProcessing(false);
        setPayError('Could not initialize Paystack checkout. Please disable ad blockers or refresh the page.');
      }
    };

    // Dynamically load Paystack Inline JS if not yet loaded
    // @ts-ignore
    if (!window.PaystackPop) {
      const script = document.createElement('script');
      script.src = 'https://js.paystack.co/v1/inline.js';
      script.async = true;
      script.onload = () => triggerPaystackPopup();
      script.onerror = () => {
        setIsProcessing(false);
        setPayError('Unable to reach Paystack servers. Please check your internet connection to upgrade.');
      };
      document.body.appendChild(script);
    } else {
      triggerPaystackPopup();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg bg-white dark:bg-navy-900 rounded-3xl p-6 sm:p-7 shadow-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-center pb-2 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2">
            <div className="w-9 h-9 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center font-bold shadow-md shadow-amber-500/20">
              <Crown className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                Chinux Pro Trader Membership
              </h3>
              <p className="text-[10px] text-slate-400">
                {trialDaysLeft > 0
                  ? `Active ${policy.freeTrialDays || 30}-Day Free Trial: ${trialDaysLeft} days remaining`
                  : 'Free Trial Expired • Choose a Subscription Plan'}
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-black dark:hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {reason && (
          <div className="p-3 bg-amber-50 dark:bg-amber-950/70 border border-amber-200 dark:border-amber-800 text-amber-900 dark:text-amber-200 rounded-2xl font-bold flex items-center gap-2">
            <Zap className="w-4 h-4 text-amber-500 flex-shrink-0" />
            <span>{reason}</span>
          </div>
        )}

        {isSuccess ? (
          <div className="p-8 text-center space-y-3 bg-emerald-50 dark:bg-emerald-950/60 rounded-2xl border border-emerald-300 dark:border-emerald-800">
            <div className="w-12 h-12 rounded-full bg-emerald-500 text-white flex items-center justify-center mx-auto text-xl">
              ✓
            </div>
            <h4 className="font-extrabold text-base text-emerald-900 dark:text-emerald-200">
              Pro Subscription Active!
            </h4>
            <p className="text-xs text-emerald-800 dark:text-emerald-300">
              All daily limits removed. Unlimited waybills, WhatsApp debt recovery, and automated stock broadcasts are unlocked.
            </p>
          </div>
        ) : (
          <div className="space-y-3.5">
            {/* Primary Plans: Monthly & Yearly */}
            <div className="grid grid-cols-2 gap-3">
              {/* Monthly Plan */}
              <div
                onClick={() => setSelectedTier('monthly')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-1 ${
                  selectedTier === 'monthly'
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 shadow-sm ring-1 ring-emerald-500/40'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-navy-950'
                }`}
              >
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-900 dark:text-white">Monthly Plan</span>
                  <input
                    type="radio"
                    checked={selectedTier === 'monthly'}
                    onChange={() => setSelectedTier('monthly')}
                    className="accent-emerald-600"
                  />
                </div>
                <div className="text-lg font-black text-slate-900 dark:text-white">
                  {formatNaira(monthlyPrice)}
                  <span className="text-[10px] text-slate-400 font-normal"> / month</span>
                </div>
                <span className="text-[10px] text-slate-500 block">Billed monthly via Paystack</span>
              </div>

              {/* Yearly Plan (Best Value) */}
              <div
                onClick={() => setSelectedTier('yearly')}
                className={`p-4 rounded-2xl border cursor-pointer transition-all space-y-1 relative overflow-hidden ${
                  selectedTier === 'yearly'
                    ? 'border-emerald-500 bg-emerald-50/50 dark:bg-emerald-950/40 shadow-sm ring-1 ring-emerald-500/40'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-navy-950'
                }`}
              >
                <span className="absolute top-0 right-0 bg-amber-500 text-slate-900 text-[9px] font-black uppercase px-2 py-0.5 rounded-bl-lg">
                  Save ₦7,000
                </span>
                <div className="flex justify-between items-center">
                  <span className="font-bold text-slate-900 dark:text-white">Yearly Plan</span>
                  <input
                    type="radio"
                    checked={selectedTier === 'yearly'}
                    onChange={() => setSelectedTier('yearly')}
                    className="accent-emerald-600"
                  />
                </div>
                <div className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                  {formatNaira(yearlyPrice)}
                  <span className="text-[10px] text-slate-400 font-normal"> / year</span>
                </div>
                <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-bold block">
                  2 Months Free Included
                </span>
              </div>
            </div>

            {/* Collapsible "Other Plans" section for Daily & Weekly passes */}
            <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-navy-950/60 overflow-hidden">
              <button
                type="button"
                onClick={() => setShowOtherPlans((prev) => !prev)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between text-[11px] font-bold text-slate-700 dark:text-slate-300 hover:bg-slate-100/70 dark:hover:bg-navy-900/60 transition-colors"
              >
                <span>Other Plans (Daily ₦{dailyPrice} &amp; Weekly ₦{weeklyPrice.toLocaleString()})</span>
                {showOtherPlans ? (
                  <ChevronUp className="w-4 h-4 text-slate-400" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-400" />
                )}
              </button>

              {showOtherPlans && (
                <div className="grid grid-cols-2 gap-2.5 p-3 pt-1 border-t border-slate-200/70 dark:border-slate-800">
                  {(
                    [
                      { id: 'daily', name: 'Daily Pass', price: dailyPrice, unit: '/ day', sub: '24-hour market pass' },
                      { id: 'weekly', name: 'Weekly Pass', price: weeklyPrice, unit: '/ week', sub: '7 days full access' },
                    ] as const
                  ).map((plan) => (
                    <div
                      key={plan.id}
                      onClick={() => setSelectedTier(plan.id)}
                      className={`p-3 rounded-xl border cursor-pointer transition-all space-y-1 ${
                        selectedTier === plan.id
                          ? 'border-emerald-500 bg-emerald-50/60 dark:bg-emerald-950/40 shadow-sm ring-1 ring-emerald-500/40'
                          : 'border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-bold text-slate-900 dark:text-white">{plan.name}</span>
                        <input
                          type="radio"
                          checked={selectedTier === plan.id}
                          onChange={() => setSelectedTier(plan.id)}
                          className="accent-emerald-600"
                        />
                      </div>
                      <div className="text-base font-black text-emerald-600 dark:text-emerald-400">
                        {formatNaira(plan.price)}
                        <span className="text-[10px] text-slate-400 font-normal"> {plan.unit}</span>
                      </div>
                      <span className="text-[10px] text-slate-500 block">{plan.sub}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Features List */}
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 space-y-2">
              <span className="font-bold text-slate-800 dark:text-slate-200 block text-[11px]">
                Everything Included in Chinux Pro:
              </span>
              <ul className="space-y-1.5 text-[11px] text-slate-600 dark:text-slate-300">
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  <span><strong>Customer Intelligence &amp; Dwell-Time Graphs</strong> (smart buyer insights)</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  <span><strong>Unlimited Interstate Digital Waybills</strong> &amp; 4-digit pickup PINs</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  <span><strong>Unlimited 1-Click WhatsApp Ugwo Reminders</strong> (English &amp; Pidgin)</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  <span><strong>Unblurred WhatsApp Stock Broadcasts</strong> &amp; Status Flyer Posting</span>
                </li>
                <li className="flex items-center gap-2">
                  <Check className="w-3.5 h-3.5 text-emerald-500 flex-shrink-0" />
                  <span><strong>Multi-Apprentice Access</strong> with masked cost &amp; profit privacy</span>
                </li>
                <li className="flex items-center gap-2 text-slate-400">
                  <Check className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
                  <span>
                    <strong>Auto Bank Transfer Reconciliation</strong>{' '}
                    <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-500 ml-1">
                      Coming Soon
                    </span>
                  </span>
                </li>
              </ul>
            </div>

            {/* Payment Verification Error */}
            {payError && (
              <div className="p-3 bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 rounded-2xl font-semibold flex items-start gap-2 text-[11px]">
                <AlertCircle className="w-4 h-4 text-rose-500 flex-shrink-0 mt-0.5" />
                <span>{payError}</span>
              </div>
            )}

            {/* Subscribe Action Button */}
            <button
              onClick={handleSubscribe}
              disabled={isProcessing || isVerifying}
              className="w-full py-3.5 bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-extrabold rounded-2xl shadow-lg shadow-emerald-600/30 flex items-center justify-center gap-2 transition-all hover:scale-[1.01] disabled:opacity-60 disabled:cursor-not-allowed"
            >
              {isVerifying ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Confirming Paystack Transaction...</span>
                </>
              ) : isProcessing ? (
                <>
                  <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  <span>Connecting to Paystack Secure Checkout...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    Go Premium • {formatNaira(planPrices[selectedTier])}
                  </span>
                </>
              )}
            </button>

            <div className="text-center text-[10px] text-slate-400">
              🔒 Instant activation via Nigerian Cards, USSD, or Bank Transfer (Paystack Secured)
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
