'use client';

import React, { useEffect, useState } from 'react';
import {
  X,
  Building2,
  CheckCircle2,
  RefreshCw,
  ShieldCheck,
  ArrowDownLeft,
  SearchCheck,
  Sparkles,
  FileText,
  Landmark,
  AlertCircle,
} from 'lucide-react';
import { storage } from '@/lib/storage';
import { BankTransaction, ConnectedBank, Waybill } from '@/types';
import { formatNaira } from '@/lib/formatters';
import { NIGERIAN_BANKS } from '@/lib/bankingServer';

interface BankConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const BankConnectModal: React.FC<BankConnectModalProps> = ({ isOpen, onClose }) => {
  const [profile, setProfile] = useState(storage.getProfile());
  const [bank, setBank] = useState<ConnectedBank | null>(storage.getConnectedBank());
  const [activeTab, setActiveTab] = useState<'account' | 'alerts' | 'ledger'>('account');

  const [selectedBankCode, setSelectedBankCode] = useState(() => {
    const found = NIGERIAN_BANKS.find((b) => b.name === profile.bankName);
    return found?.code || '50515';
  });
  const [accountNumber, setAccountNumber] = useState(profile.accountNumber || '');
  const [accountName, setAccountName] = useState(profile.accountName || '');

  const [isVerifyingNuban, setIsVerifyingNuban] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isGeneratingDva, setIsGeneratingDva] = useState(false);
  const [isSyncingCredits, setIsSyncingCredits] = useState(false);

  const [statusBanner, setStatusBanner] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [transactions, setTransactions] = useState<BankTransaction[]>([]);
  const [unpaidWaybills, setUnpaidWaybills] = useState<Waybill[]>([]);

  // Smart Bank SMS / Alert Auto-Reconciler
  const [alertText, setAlertText] = useState('');
  const [selectedWaybillForAlert, setSelectedWaybillForAlert] = useState('');
  const [isParsingAlert, setIsParsingAlert] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    const p = storage.getProfile();
    setProfile(p);
    setBank(storage.getConnectedBank());
    setAccountNumber(p.accountNumber || '');
    setAccountName(p.accountName || '');
    setTransactions(storage.getBankTransactions());
    setUnpaidWaybills(storage.getWaybills().filter((w) => w.ugwoBalance > 0));
    setStatusBanner(null);

    if (p.phone || p.businessName) {
      const q = new URLSearchParams();
      if (p.phone) q.set('phone', p.phone);
      if (p.businessName) q.set('shop', p.businessName);
      fetch(`/api/banking/virtual-account?${q.toString()}`)
        .then((r) => r.json())
        .then((d) => {
          if (d?.account?.accountNumber && !storage.getConnectedBank()) {
            const connected = storage.connectBank(
              d.account.bankName,
              d.account.accountNumber,
              d.account.accountName
            );
            setBank(connected);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const selectedBankName =
    NIGERIAN_BANKS.find((b) => b.code === selectedBankCode)?.name || 'Moniepoint MFB';

  const handleVerifyNuban = async () => {
    const cleanAcct = accountNumber.replace(/\D/g, '');
    if (cleanAcct.length !== 10) {
      setStatusBanner({ type: 'error', text: 'Enter a valid 10-digit Nigerian account number.' });
      return;
    }

    setIsVerifyingNuban(true);
    setStatusBanner(null);
    try {
      const res = await fetch(
        `/api/banking/resolve?account_number=${encodeURIComponent(cleanAcct)}&bank_code=${encodeURIComponent(
          selectedBankCode
        )}`
      );
      const data = await res.json();
      if (res.ok && data?.verified && data?.accountName) {
        setAccountName(data.accountName);
        setStatusBanner({
          type: 'success',
          text: `Verified via Nigerian Open Banking: ${data.accountName} (${selectedBankName}).`,
        });
      } else {
        setStatusBanner({
          type: 'error',
          text: data?.error || 'Could not resolve account name. Verify bank & account digits.',
        });
      }
    } catch {
      setStatusBanner({
        type: 'error',
        text: 'Network error while verifying NUBAN account.',
      });
    } finally {
      setIsVerifyingNuban(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanAcct = accountNumber.replace(/\D/g, '');
    if (cleanAcct.length !== 10 || !accountName.trim()) {
      setStatusBanner({ type: 'error', text: 'Enter a 10-digit account number and account holder name.' });
      return;
    }

    setIsConnecting(true);
    setStatusBanner(null);

    try {
      await fetch('/api/banking/virtual-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: 'nuban_verified',
          businessName: profile.businessName || accountName.trim(),
          phone: profile.phone || '',
          bankName: selectedBankName,
          accountNumber: cleanAcct,
          accountName: accountName.trim().toUpperCase(),
        }),
      });
    } catch {}

    const connected = storage.connectBank(selectedBankName, cleanAcct, accountName.trim().toUpperCase());
    setBank(connected);
    setIsConnecting(false);
    setStatusBanner({
      type: 'success',
      text: `Bank account linked (${selectedBankName} • ${cleanAcct}).`,
    });
  };

  const handleGenerateDedicatedVirtualAccount = async () => {
    setIsGeneratingDva(true);
    setStatusBanner(null);
    try {
      const currentUser = storage.getCurrentUser();
      const res = await fetch('/api/banking/virtual-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: profile.businessName || 'Chinux Merchant',
          phone: profile.phone || '',
          email: currentUser?.email || '',
        }),
      });
      const data = await res.json();
      if (res.ok && data?.success && data?.account) {
        const connected = storage.connectBank(
          data.account.bankName,
          data.account.accountNumber,
          data.account.accountName
        );
        setBank(connected);
        setStatusBanner({
          type: 'success',
          text: `Dedicated Virtual Account Ready: ${data.account.bankName} — ${data.account.accountNumber}. Transfers here settle Ugwo automatically!`,
        });
      } else {
        setStatusBanner({
          type: 'error',
          text:
            data?.error ||
            'Dedicated Virtual Account requires live Paystack DVA approval. You can link your own NUBAN & use Smart Alert Auto-Reconciler right now.',
        });
      }
    } catch {
      setStatusBanner({
        type: 'error',
        text: 'Could not reach Paystack Virtual Account service.',
      });
    } finally {
      setIsGeneratingDva(false);
    }
  };

  const handleSyncIncomingTransfers = async () => {
    setIsSyncingCredits(true);
    setStatusBanner(null);
    try {
      const q = new URLSearchParams();
      if (profile.phone) q.set('phone', profile.phone);
      if (profile.businessName) q.set('shop', profile.businessName);

      const res = await fetch(`/api/banking/transactions?${q.toString()}`);
      const data = await res.json();
      const serverTxs: any[] = Array.isArray(data?.transactions) ? data.transactions : [];

      let newlyReconciled = 0;
      const syncedRefs: string[] = [];

      for (const item of serverTxs) {
        if (item.type !== 'credit' || item.amount <= 0) continue;
        const result = storage.reconcileIncomingBankTransfer({
          amount: Number(item.amount),
          senderName: item.senderName || 'Bank Transfer',
          narration: item.narration || 'Open Banking Transfer',
          reference: item.reference,
          waybillNumber: item.matchedWaybillNumber,
          sourceLabel:
            item.provider === 'mono' ? 'Mono Open Banking' : 'Paystack Open Banking Webhook',
        });
        if (!result.alreadyProcessed) {
          newlyReconciled += 1;
          syncedRefs.push(item.reference);
        }
      }

      if (syncedRefs.length > 0) {
        await fetch('/api/banking/transactions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'mark_reconciled',
            references: syncedRefs,
            phone: profile.phone,
            shop: profile.businessName,
          }),
        }).catch(() => {});
      }

      setTransactions(storage.getBankTransactions());
      setUnpaidWaybills(storage.getWaybills().filter((w) => w.ugwoBalance > 0));
      setStatusBanner({
        type: 'success',
        text:
          newlyReconciled > 0
            ? `Synced & auto-reconciled ${newlyReconciled} new bank transfer(s) into Logbook and Ugwo.`
            : 'All incoming Open Banking webhook credits are already synced and up to date.',
      });
    } catch {
      setStatusBanner({ type: 'error', text: 'Could not sync incoming cloud bank credits.' });
    } finally {
      setIsSyncingCredits(false);
    }
  };

  const handleParseAndReconcileAlert = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!alertText.trim()) return;
    setIsParsingAlert(true);
    setStatusBanner(null);

    try {
      const res = await fetch('/api/banking/transactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'parse_alert',
          alertText: alertText.trim(),
          phone: profile.phone || '',
          shop: profile.businessName || '',
          reconciled: true,
        }),
      });
      const data = await res.json();

      if (!res.ok || !data?.parsed) {
        setStatusBanner({
          type: 'error',
          text: data?.error || 'Could not detect an incoming credit amount in that bank alert.',
        });
        setIsParsingAlert(false);
        return;
      }

      const parsed = data.parsed;
      const outcome = storage.reconcileIncomingBankTransfer({
        amount: parsed.amount,
        senderName: parsed.senderName,
        narration: parsed.narration,
        reference: parsed.reference,
        waybillNumber: selectedWaybillForAlert || parsed.waybillHint,
        sourceLabel: 'Smart Alert Auto-Reconciler',
      });

      setTransactions(storage.getBankTransactions());
      setUnpaidWaybills(storage.getWaybills().filter((w) => w.ugwoBalance > 0));
      setAlertText('');
      setSelectedWaybillForAlert('');

      if (outcome.alreadyProcessed) {
        setStatusBanner({
          type: 'error',
          text: `Transfer Ref ${parsed.reference} was already reconciled earlier (duplicate prevented).`,
        });
      } else {
        setStatusBanner({
          type: 'success',
          text: outcome.matchedWaybill
            ? `Matched ${formatNaira(parsed.amount)} from ${parsed.senderName} -> Settled ${outcome.matchedWaybill.waybillNumber} (${outcome.matchedWaybill.customerName})!`
            : `Reconciled ${formatNaira(parsed.amount)} transfer from ${parsed.senderName} into Daily Sales Logbook!`,
        });
      }
    } catch {
      setStatusBanner({ type: 'error', text: 'Failed to parse bank alert.' });
    } finally {
      setIsParsingAlert(false);
    }
  };

  const handleDisconnect = () => {
    storage.disconnectBank();
    setBank(null);
    setStatusBanner({ type: 'success', text: 'Bank connection disconnected.' });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm animate-fadeIn">
      <div className="w-full max-w-lg bg-white dark:bg-navy-900 rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 text-xs space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex justify-between items-center pb-2.5 border-b border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-blue-600 text-white flex items-center justify-center font-bold shadow">
              <Building2 className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">
                  Open Banking &amp; Auto-Reconciliation
                </h3>
                <span className="text-[9px] font-black uppercase px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-500 border border-emerald-500/30">
                  Live Engine
                </span>
              </div>
              <p className="text-[10px] text-slate-400">
                NUBAN account verification, Paystack Virtual Accounts &amp; credit-alert Ugwo matching
              </p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-black dark:hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="grid grid-cols-3 gap-1.5 p-1 rounded-2xl bg-slate-100 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 font-bold text-[11px]">
          <button
            type="button"
            onClick={() => setActiveTab('account')}
            className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1 ${
              activeTab === 'account'
                ? 'bg-blue-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Landmark className="w-3.5 h-3.5" />
            <span>Bank Account</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1 ${
              activeTab === 'alerts'
                ? 'bg-emerald-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Match Credit Alert</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('ledger')}
            className={`py-2 px-2 rounded-xl transition-all flex items-center justify-center gap-1 ${
              activeTab === 'ledger'
                ? 'bg-purple-600 text-white shadow'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            <FileText className="w-3.5 h-3.5" />
            <span>Credits ({transactions.length})</span>
          </button>
        </div>

        {statusBanner && (
          <div
            className={`p-3 rounded-2xl border text-[11px] font-bold flex items-start gap-2 animate-fadeIn ${
              statusBanner.type === 'success'
                ? 'bg-emerald-50 dark:bg-emerald-950/70 border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200'
                : 'bg-rose-50 dark:bg-rose-950/70 border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200'
            }`}
          >
            {statusBanner.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-500" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-500" />
            )}
            <span>{statusBanner.text}</span>
          </div>
        )}

        {/* TAB 1: ACCOUNT CONNECTION & NUBAN / DVA */}
        {activeTab === 'account' && (
          <>
            {bank ? (
              <div className="space-y-3.5">
                <div className="p-4 bg-gradient-to-br from-blue-900/50 via-slate-900 to-navy-950 rounded-2xl border border-blue-500/30 text-white space-y-2">
                  <div className="flex justify-between items-center">
                    <span className="font-black text-sm">{bank.bankName}</span>
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500 text-white flex items-center gap-1 shadow-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse"></span>
                      Connected &amp; Active
                    </span>
                  </div>
                  <div className="text-slate-200 font-mono text-base font-black tracking-wider">
                    {bank.accountNumber}
                  </div>
                  <div className="text-slate-300 uppercase text-[10px] font-bold">{bank.accountName}</div>
                  <div className="text-[10px] text-emerald-400 pt-1 flex items-center gap-1">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Ready for automatic Logbook sales &amp; Ugwo transfer matching.</span>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={handleSyncIncomingTransfers}
                    disabled={isSyncingCredits}
                    className="py-2.5 px-3 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow disabled:opacity-60"
                  >
                    <RefreshCw className={`w-4 h-4 ${isSyncingCredits ? 'animate-spin' : ''}`} />
                    <span>{isSyncingCredits ? 'Syncing...' : 'Sync Incoming Webhooks'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateDedicatedVirtualAccount}
                    disabled={isGeneratingDva}
                    className="py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl flex items-center justify-center gap-1.5 shadow disabled:opacity-60"
                  >
                    <Landmark className="w-4 h-4" />
                    <span>{isGeneratingDva ? 'Creating...' : 'Paystack Virtual NUBAN'}</span>
                  </button>
                </div>

                <div className="flex justify-between items-center pt-1">
                  <button
                    type="button"
                    onClick={handleDisconnect}
                    className="text-red-500 hover:text-red-600 font-bold text-xs"
                  >
                    Change / Disconnect Bank
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('alerts')}
                    className="text-emerald-600 dark:text-emerald-400 font-bold text-xs hover:underline"
                  >
                    Paste Bank Credit Alert →
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleConnect} className="space-y-3">
                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Select Nigerian Bank
                  </label>
                  <select
                    value={selectedBankCode}
                    onChange={(e) => setSelectedBankCode(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
                  >
                    {NIGERIAN_BANKS.map((b) => (
                      <option key={b.code} value={b.code}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    10-Digit Business Account Number (NUBAN)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      required
                      maxLength={10}
                      placeholder="e.g. 8123456789"
                      value={accountNumber}
                      onChange={(e) => setAccountNumber(e.target.value.replace(/\D/g, ''))}
                      className="flex-1 px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono font-bold"
                    />
                    <button
                      type="button"
                      onClick={handleVerifyNuban}
                      disabled={isVerifyingNuban}
                      className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] flex items-center gap-1 shrink-0 disabled:opacity-60"
                    >
                      <SearchCheck className="w-3.5 h-3.5" />
                      <span>{isVerifyingNuban ? 'Checking...' : 'Verify Name'}</span>
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                    Verified Account Name
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="Auto-fills on Verify or type account name"
                    value={accountName}
                    onChange={(e) => setAccountName(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white uppercase font-bold"
                  />
                </div>

                <div className="p-3 bg-blue-50 dark:bg-blue-950/60 rounded-xl border border-blue-200 dark:border-blue-900 text-blue-800 dark:text-blue-300 text-[11px] leading-relaxed flex items-start gap-2">
                  <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-blue-500" />
                  <span>
                    <strong>Live Nigerian NUBAN Lookup:</strong> Uses Paystack&apos;s Open Banking name-inquiry API to confirm your business account holder, plus optional Dedicated Virtual Account generation.
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <button
                    type="submit"
                    disabled={isConnecting}
                    className="py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold rounded-xl shadow-md flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Building2 className="w-4 h-4" />
                    <span>{isConnecting ? 'Linking...' : 'Link Settlement Account'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleGenerateDedicatedVirtualAccount}
                    disabled={isGeneratingDva}
                    className="py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md flex items-center justify-center gap-1.5 transition-all"
                  >
                    <Landmark className="w-4 h-4" />
                    <span>{isGeneratingDva ? 'Creating...' : 'Create Virtual NUBAN'}</span>
                  </button>
                </div>
              </form>
            )}
          </>
        )}

        {/* TAB 2: SMART BANK CREDIT ALERT AUTO-MATCHER */}
        {activeTab === 'alerts' && (
          <form onSubmit={handleParseAndReconcileAlert} className="space-y-3">
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-slate-700 dark:text-slate-300">
              Paste your bank&apos;s SMS, WhatsApp, or app credit notification (Moniepoint, OPay, GTBank, Zenith, Access, UBA). Chinux extracts the amount, sender, and reference to settle Ugwo or log the sale with duplicate protection.
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Paste Incoming Credit Alert Text *
              </label>
              <textarea
                rows={4}
                required
                placeholder="e.g. Credit Alert! Amt: NGN 150,000.00 From CHINEDU OKAFOR Desc: WB-8924 Ref: MONI992831"
                value={alertText}
                onChange={(e) => setAlertText(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white text-xs"
              />
            </div>

            {unpaidWaybills.length > 0 && (
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Apply to Unpaid Ugwo (Optional — auto-matches sender/amount if blank)
                </label>
                <select
                  value={selectedWaybillForAlert}
                  onChange={(e) => setSelectedWaybillForAlert(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
                >
                  <option value="">Auto-Match by Sender Name or Exact Balance</option>
                  {unpaidWaybills.map((wb) => (
                    <option key={wb.id} value={wb.waybillNumber}>
                      {wb.waybillNumber} • {wb.customerName} (Owes {formatNaira(wb.ugwoBalance)})
                    </option>
                  ))}
                </select>
              </div>
            )}

            <button
              type="submit"
              disabled={isParsingAlert}
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl flex items-center justify-center gap-2 shadow-lg shadow-emerald-600/20 disabled:opacity-60"
            >
              <ArrowDownLeft className="w-4 h-4" />
              <span>{isParsingAlert ? 'Matching Credit...' : 'Parse Credit & Auto-Reconcile'}</span>
            </button>
          </form>
        )}

        {/* TAB 3: RECONCILED TRANSFERS LEDGER */}
        {activeTab === 'ledger' && (
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-slate-500">
                Recent Verified Transfers ({transactions.length})
              </span>
              <button
                type="button"
                onClick={handleSyncIncomingTransfers}
                disabled={isSyncingCredits}
                className="px-2.5 py-1 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-bold flex items-center gap-1"
              >
                <RefreshCw className={`w-3 h-3 ${isSyncingCredits ? 'animate-spin' : ''}`} />
                <span>Refresh Webhooks</span>
              </button>
            </div>

            {transactions.length === 0 ? (
              <div className="p-6 text-center rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-400">
                No bank transfers reconciled yet. Link your account, sync webhooks, or paste a bank credit alert.
              </div>
            ) : (
              <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                {transactions.slice(0, 20).map((t) => (
                  <div
                    key={t.id}
                    className="p-3 rounded-2xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 dark:text-white truncate">
                        {t.senderName}
                      </div>
                      <div className="text-[10px] text-slate-500 truncate">{t.narration}</div>
                      <div className="text-[9px] text-slate-400 font-mono mt-0.5">
                        {t.reference} • {new Date(t.timestamp).toLocaleDateString()}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-black text-emerald-500 text-xs">
                        +{formatNaira(t.amount)}
                      </div>
                      <span className="inline-block text-[9px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 mt-0.5">
                        {t.matchedWaybillNumber ? `Settled ${t.matchedWaybillNumber}` : 'Logged Sale'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
