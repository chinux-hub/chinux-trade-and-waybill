import { storage } from './storage';

let lastSyncMs = 0;

export async function syncIncomingBankTransfers(
  force = false
): Promise<{ reconciledCount: number; message?: string }> {
  if (typeof window === 'undefined') return { reconciledCount: 0 };

  const bank = storage.getConnectedBank();
  const profile = storage.getProfile();
  if (!bank || (!profile.phone && !profile.businessName)) {
    return { reconciledCount: 0 };
  }

  const now = Date.now();
  if (!force && now - lastSyncMs < 30_000) {
    return { reconciledCount: 0 };
  }
  lastSyncMs = now;

  try {
    const q = new URLSearchParams();
    if (profile.phone) q.set('phone', profile.phone);
    if (profile.businessName) q.set('shop', profile.businessName);

    const res = await fetch(`/api/banking/transactions?${q.toString()}`);
    if (!res.ok) return { reconciledCount: 0 };

    const data = await res.json();
    const serverTxs: any[] = Array.isArray(data?.transactions) ? data.transactions : [];

    let newlyReconciled = 0;
    const syncedRefs: string[] = [];

    for (const item of serverTxs) {
      if (item.type !== 'credit' || Number(item.amount) <= 0) continue;
      const result = storage.reconcileIncomingBankTransfer({
        amount: Number(item.amount),
        senderName: item.senderName || 'Bank Transfer',
        narration: item.narration || 'Open Banking Credit',
        reference: item.reference,
        waybillNumber: item.matchedWaybillNumber,
        sourceLabel: item.provider === 'mono' ? 'Mono Open Banking' : 'Open Banking Sync',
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

    return {
      reconciledCount: newlyReconciled,
      message:
        newlyReconciled > 0
          ? `Synced & auto-reconciled ${newlyReconciled} new transfer(s) from your bank.`
          : 'All incoming credits are already synced and up to date.',
    };
  } catch {
    return { reconciledCount: 0 };
  }
}
