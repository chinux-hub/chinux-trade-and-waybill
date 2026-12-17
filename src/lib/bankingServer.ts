import { getSupabaseAdmin } from './supabaseAdmin';

export interface NigerianBankOption {
  name: string;
  code: string;
}

export const NIGERIAN_BANKS: NigerianBankOption[] = [
  { name: 'Moniepoint MFB', code: '50515' },
  { name: 'OPay Digital Bank', code: '999992' },
  { name: 'PalmPay', code: '999991' },
  { name: 'Kuda Microfinance Bank', code: '50211' },
  { name: 'Zenith Bank', code: '057' },
  { name: 'Guaranty Trust Bank (GTBank)', code: '058' },
  { name: 'Access Bank', code: '044' },
  { name: 'First Bank of Nigeria', code: '011' },
  { name: 'United Bank for Africa (UBA)', code: '033' },
  { name: 'Fidelity Bank', code: '070' },
  { name: 'Union Bank of Nigeria', code: '032' },
  { name: 'Stanbic IBTC Bank', code: '221' },
  { name: 'Sterling Bank', code: '232' },
  { name: 'Wema Bank', code: '035' },
  { name: 'Polaris Bank', code: '076' },
  { name: 'FCMB', code: '214' },
  { name: 'Ecobank Nigeria', code: '050' },
  { name: 'Keystone Bank', code: '082' },
  { name: 'Providus Bank', code: '101' },
];

export interface ServerBankTransaction {
  id: string;
  shopKey: string;
  businessName: string;
  traderPhone: string;
  provider: 'paystack_dva' | 'mono' | 'alert_parser' | 'manual';
  amount: number;
  type: 'credit' | 'debit';
  senderName: string;
  narration: string;
  reference: string;
  reconciled: boolean;
  matchedWaybillNumber?: string;
  createdAt: string;
}

export interface ServerVirtualAccount {
  shopKey: string;
  businessName: string;
  phone: string;
  bankName: string;
  accountNumber: string;
  accountName: string;
  provider: 'paystack_dva' | 'mono' | 'nuban_verified';
  providerRef?: string;
  monoAccountId?: string;
  updatedAt: string;
}

const memoryBankTransactions: ServerBankTransaction[] = [];
const memoryVirtualAccounts = new Map<string, ServerVirtualAccount>();

export function normalizeShopKeys(phone?: string | null, shop?: string | null): string[] {
  const keys = new Set<string>();
  if (phone) {
    const digits = phone.replace(/\D/g, '');
    if (digits) {
      keys.add(digits);
      if (digits.length >= 10) {
        const last10 = digits.slice(-10);
        keys.add(last10);
        keys.add(`0${last10}`);
        keys.add(`234${last10}`);
      }
    }
  }
  if (shop) {
    const slug = shop.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (slug) keys.add(slug);
  }
  return Array.from(keys);
}

export async function saveVirtualAccount(account: ServerVirtualAccount): Promise<boolean> {
  const keys = normalizeShopKeys(account.phone, account.businessName);
  const primaryKey = account.shopKey || keys[0] || 'default_shop';
  const entry: ServerVirtualAccount = {
    ...account,
    shopKey: primaryKey,
    updatedAt: new Date().toISOString(),
  };

  for (const k of [primaryKey, ...keys]) {
    memoryVirtualAccounts.set(k, entry);
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) return false;

  let persisted = false;
  for (const k of Array.from(new Set([primaryKey, ...keys]))) {
    try {
      const { error } = await supabaseAdmin.from('virtual_accounts').upsert(
        {
          shop_key: k,
          business_name: entry.businessName,
          phone: entry.phone,
          bank_name: entry.bankName,
          account_number: entry.accountNumber,
          account_name: entry.accountName,
          provider: entry.provider,
          provider_ref: entry.providerRef || '',
          mono_account_id: entry.monoAccountId || '',
          updated_at: entry.updatedAt,
        },
        { onConflict: 'shop_key' }
      );
      if (!error) persisted = true;
    } catch {}
  }
  return persisted;
}

export async function getVirtualAccount(
  phone?: string | null,
  shop?: string | null
): Promise<ServerVirtualAccount | null> {
  const keys = normalizeShopKeys(phone, shop);
  if (keys.length === 0) return null;

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const { data } = await supabaseAdmin
        .from('virtual_accounts')
        .select('*')
        .in('shop_key', keys)
        .order('updated_at', { ascending: false })
        .limit(1)
        .maybeSingle();

      if (data) {
        return {
          shopKey: data.shop_key,
          businessName: data.business_name || '',
          phone: data.phone || '',
          bankName: data.bank_name || '',
          accountNumber: data.account_number || '',
          accountName: data.account_name || '',
          provider: data.provider || 'nuban_verified',
          providerRef: data.provider_ref || '',
          monoAccountId: data.mono_account_id || '',
          updatedAt: data.updated_at || new Date().toISOString(),
        };
      }
    } catch {}
  }

  for (const k of keys) {
    const hit = memoryVirtualAccounts.get(k);
    if (hit) return hit;
  }
  return null;
}

export async function recordBankTransaction(tx: ServerBankTransaction): Promise<ServerBankTransaction> {
  const existingIdx = memoryBankTransactions.findIndex((t) => t.reference === tx.reference);
  if (existingIdx === -1) {
    memoryBankTransactions.unshift(tx);
    if (memoryBankTransactions.length > 500) memoryBankTransactions.pop();
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from('bank_transactions').upsert(
        {
          id: tx.id,
          shop_key: tx.shopKey,
          business_name: tx.businessName,
          trader_phone: tx.traderPhone,
          provider: tx.provider,
          amount_ngn: tx.amount,
          type: tx.type,
          sender_name: tx.senderName,
          narration: tx.narration,
          reference: tx.reference,
          reconciled: tx.reconciled,
          matched_waybill_number: tx.matchedWaybillNumber || '',
          created_at: tx.createdAt,
        },
        { onConflict: 'reference', ignoreDuplicates: true }
      );
    } catch {}
  }

  return tx;
}

export async function listBankTransactions(
  phone?: string | null,
  shop?: string | null
): Promise<ServerBankTransaction[]> {
  const keys = normalizeShopKeys(phone, shop);
  const supabaseAdmin = getSupabaseAdmin();

  if (supabaseAdmin && keys.length > 0) {
    try {
      const { data, error } = await supabaseAdmin
        .from('bank_transactions')
        .select('*')
        .in('shop_key', keys)
        .order('created_at', { ascending: false })
        .limit(100);

      if (!error && Array.isArray(data) && data.length > 0) {
        return data.map((row: any) => ({
          id: row.id,
          shopKey: row.shop_key,
          businessName: row.business_name || '',
          traderPhone: row.trader_phone || '',
          provider: row.provider || 'paystack_dva',
          amount: Number(row.amount_ngn || 0),
          type: row.type === 'debit' ? 'debit' : 'credit',
          senderName: row.sender_name || 'Customer Transfer',
          narration: row.narration || '',
          reference: row.reference,
          reconciled: Boolean(row.reconciled),
          matchedWaybillNumber: row.matched_waybill_number || undefined,
          createdAt: row.created_at,
        }));
      }
    } catch {}
  }

  if (keys.length === 0) return [];
  return memoryBankTransactions.filter((t) => keys.includes(t.shopKey));
}

export async function markServerTransactionsReconciled(
  references: string[],
  matchedWaybillNumber?: string
): Promise<void> {
  if (!Array.isArray(references) || references.length === 0) return;

  for (const t of memoryBankTransactions) {
    if (references.includes(t.reference)) {
      t.reconciled = true;
      if (matchedWaybillNumber) t.matchedWaybillNumber = matchedWaybillNumber;
    }
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      await supabaseAdmin
        .from('bank_transactions')
        .update({
          reconciled: true,
          ...(matchedWaybillNumber ? { matched_waybill_number: matchedWaybillNumber } : {}),
        })
        .in('reference', references);
    } catch {}
  }
}

export interface ParsedBankAlert {
  amount: number;
  senderName: string;
  reference: string;
  narration: string;
  waybillHint?: string;
}

/**
 * Deterministic fast parser for common Nigerian bank SMS / push / email credit alerts
 * (Moniepoint, OPay, GTBank, Zenith, Access, UBA, FirstBank, Kuda).
 */
export function parseNigerianBankAlert(rawText: string): ParsedBankAlert | null {
  const text = (rawText || '').trim();
  if (!text || text.length < 6) return null;

  // Extract Naira amount (e.g. "NGN 145,000.00", "₦50,000", "Amt: 25000.50")
  const amountMatch =
    text.match(/(?:NGN|₦|Naira|Amt[:\s]*|Amount[:\s]*)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ||
    text.match(/\b([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]{1,2})?)\b/);

  const amount = amountMatch
    ? parseFloat(amountMatch[1].replace(/,/g, ''))
    : 0;

  if (!Number.isFinite(amount) || amount <= 0) {
    return null;
  }

  // Extract sender name (e.g., "From CHINEDU OKAFOR", "Sender: ADEBAYO", "TRF FROM ...")
  const senderMatch = text.match(
    /(?:from|sender|by|payer|trf\s+from)[:\s-]+([A-Za-z][A-Za-z\s.'-]{2,40}?)(?:\s*(?:\/|\||-|to|on|via|ref|acct|narration|desc|\d|$))/i
  );
  const senderName = senderMatch
    ? senderMatch[1].trim().replace(/\s+/g, ' ')
    : 'Verified Customer Transfer';

  // Extract waybill hint if customer put WB-1234 in transfer narration
  const wbMatch = text.match(/\b(WB[-_\s]?\d{3,6})\b/i);
  const waybillHint = wbMatch ? wbMatch[1].toUpperCase().replace(/\s+/g, '-') : undefined;

  // Extract reference if present
  const refMatch = text.match(/(?:ref(?:erence)?|session(?:\s*id)?|txnid)[:\s#-]*([A-Za-z0-9_-]{6,32})/i);
  const reference = refMatch
    ? refMatch[1].toUpperCase()
    : `ALERT-${Date.now().toString(36).toUpperCase()}`;

  const descMatch = text.match(/(?:desc(?:ription)?|narration|rem(?:ark)?)[:\s-]+([^\n]{3,80})/i);
  const narration = descMatch
    ? descMatch[1].trim()
    : text.replace(/\s+/g, ' ').slice(0, 80);

  return {
    amount,
    senderName,
    reference,
    narration,
    waybillHint,
  };
}
