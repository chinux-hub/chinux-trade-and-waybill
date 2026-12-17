// Shop-aware Agentic Assistant Engine for Chinux TradeBill.
// Reads live shop ledger/catalog/waybills/customers/sales/bank data (respecting Oga vs Nwaboyi role locks)
// and directly executes shop actions from natural text or voice commands.

import { storage } from './storage';
import { formatNaira, generatePin, generateWaybillNumber } from './formatters';
import {
  createWhatsAppLink,
  generateUgwoReminderPidgin,
  generateUgwoReminderPolite,
} from './whatsapp';
import { buildStorefrontShareUrl, publishStorefrontToCloud } from './storefrontSync';
import { parseNigerianBankAlert } from './bankingServer';
import { CatalogProduct, Waybill } from '@/types';

export interface AgentActionChip {
  label: string;
  href?: string;
  externalUrl?: string;
  type?: 'navigate' | 'external' | 'copy';
  copyText?: string;
}

export interface AgentResponse {
  reply: string;
  speechSummary: string;
  navigateTo?: string;
  actionPerformed?: string;
  actions?: AgentActionChip[];
}

function parseNairaNumber(raw: string): number {
  const clean = raw.replace(/,/g, '').trim().toLowerCase();
  const mult = clean.endsWith('m') ? 1_000_000 : clean.endsWith('k') ? 1_000 : 1;
  const num = parseFloat(clean.replace(/[km]$/i, ''));
  return Number.isFinite(num) ? Math.round(num * mult) : 0;
}

function cleanCustomerToken(raw: string): string {
  return raw
    .replace(/\b(waybill|ugwo|debt|balance|please|now|today|cash|transfer|via|on|to|for)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function findMatchingWaybill(query: string, waybills: Waybill[]): Waybill | undefined {
  const wbMatch = query.match(/\b(wb[-\s]?\d{3,6})\b/i);
  if (wbMatch) {
    const code = wbMatch[1].toUpperCase().replace(/\s+/g, '-');
    const exact = waybills.find((w) => w.waybillNumber.toUpperCase() === code);
    if (exact) return exact;
    const digits = code.replace(/\D/g, '');
    return waybills.find((w) => w.waybillNumber.replace(/\D/g, '') === digits);
  }

  const lower = query.toLowerCase();
  return waybills.find((w) => {
    const firstWord = w.customerName.toLowerCase().split(/\s+/)[0];
    return (
      lower.includes(w.customerName.toLowerCase()) ||
      (firstWord.length >= 3 && lower.includes(firstWord))
    );
  });
}

function findMatchingProduct(query: string, catalog: CatalogProduct[]): CatalogProduct | undefined {
  const lower = query.toLowerCase();
  return catalog.find((p) => {
    const nameLower = p.name.toLowerCase();
    if (lower.includes(nameLower)) return true;
    const words = nameLower.split(/\s+/).filter((w) => w.length >= 4);
    return words.some((w) => lower.includes(w));
  });
}

export function runChinuxAgentCommand(rawQuery: string): AgentResponse {
  const query = (rawQuery || '').trim();
  const lower = query.toLowerCase();

  const profile = storage.getProfile();
  const waybills = storage.getWaybills();
  const catalog = storage.getCatalog();
  const sales = storage.getSalesLogs();
  const customers = storage.getCustomers();
  const bank = storage.getConnectedBank();

  const isOga = profile.activeRole === 'oga';
  const canViewProfit = isOga || profile.permissions.apprenticeCanViewProfit;
  const canViewCost = isOga || profile.permissions.apprenticeCanViewCost;
  const actor = isOga ? profile.ownerName || profile.businessName || 'Oga' : 'Apprentice';
  const shopName = profile.businessName || 'Chinux Wholesale Shop';
  const origin = typeof window !== 'undefined' ? window.location.origin : '';

  const totalUgwo = waybills.reduce((acc, w) => acc + w.ugwoBalance, 0);
  const overdueWaybills = waybills.filter(
    (w) => w.ugwoBalance > 0 && new Date(w.dueDate) < new Date()
  );
  const lowStockItems = catalog.filter((p) => p.stockCount <= 3);
  const todayStr = new Date().toDateString();
  const todaySales = sales.filter((s) => new Date(s.date).toDateString() === todayStr);
  const todayRev = todaySales.reduce((acc, s) => acc + s.totalRevenue, 0);
  const todayProfit = todaySales.reduce((acc, s) => acc + s.netProfit, 0);

  // ==============================================================
  // 1. VOICE / TEXT APP CONTROLS & NAVIGATION COMMANDS
  // ==============================================================
  if (/(switch|turn|enable|set|change).*(dark|light).*(mode|theme)/.test(lower) || lower === 'dark mode' || lower === 'light mode') {
    const targetTheme = lower.includes('light') ? 'light' : 'dark';
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('chinux-toggle-theme', { detail: { theme: targetTheme } }));
    }
    return {
      reply: `Switched display theme to *${targetTheme === 'light' ? 'Light Mode' : 'Dark Mode'}*.`,
      speechSummary: `Display theme switched to ${targetTheme} mode.`,
      actionPerformed: `Theme -> ${targetTheme}`,
    };
  }

  if (/(copy|share).*(store|storefront|shop link|catalog link)/.test(lower)) {
    const storeUrl = buildStorefrontShareUrl(origin, profile);
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(storeUrl).catch(() => {});
    }
    publishStorefrontToCloud().catch(() => {});
    const waShare = `https://wa.me/?text=${encodeURIComponent(
      `Browse our wholesale goods & prices on ${shopName}:\n${storeUrl}`
    )}`;
    return {
      reply: `Copied your live Customer Storefront link to clipboard and synced your latest products to the cloud:\n${storeUrl}`,
      speechSummary: `Copied your storefront link for ${shopName} and synced your products.`,
      actionPerformed: 'Copied & synced storefront link',
      actions: [
        { label: 'Open Storefront', href: buildStorefrontShareUrl('', profile), type: 'navigate' },
        { label: 'Share on WhatsApp', externalUrl: waShare, type: 'external' },
      ],
    };
  }

  if (/\b(open|go to|take me to|show|launch|navigate)\b/.test(lower)) {
    if (lower.includes('upload') || lower.includes('add stock') || lower.includes('new stock') || lower.includes('snap stock')) {
      return {
        reply: `Opening the **Upload New Stock** page now so you can snap a photo, record a 5s clip, or pick from gallery.`,
        speechSummary: 'Opening Upload New Stock page.',
        navigateTo: '/catalog/new',
        actionPerformed: 'Navigated to /catalog/new',
      };
    }
    if (lower.includes('storefront') || lower.includes('customer store')) {
      const relStore = buildStorefrontShareUrl('', profile);
      return {
        reply: `Opening your Customer Storefront for **${shopName}**.`,
        speechSummary: `Opening customer storefront for ${shopName}.`,
        navigateTo: relStore,
        actionPerformed: 'Navigated to Storefront',
      };
    }
    if (lower.includes('bank') || lower.includes('open banking') || lower.includes('transfer check')) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('chinux-open-bank'));
      }
      return {
        reply: `Opened **Bank Transfer Auto-Check** so you can verify your bank name or match incoming alerts.`,
        speechSummary: 'Opened Bank Transfer Auto-Check.',
        actionPerformed: 'Opened Bank Modal',
      };
    }
    if (lower.includes('feedback')) {
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('chinux-open-feedback'));
      }
      return {
        reply: `Opened the **Feedback to Admin** form.`,
        speechSummary: 'Opened the feedback form.',
        actionPerformed: 'Opened Feedback Modal',
      };
    }
    if (lower.includes('intelligence') || lower.includes('dwell') || lower.includes('buyer insight')) {
      return {
        reply: `Opening **Customer Intelligence** to inspect buyer dwell times and suggestions.`,
        speechSummary: 'Opening Customer Intelligence.',
        navigateTo: '/intelligence',
        actionPerformed: 'Navigated to /intelligence',
      };
    }
    if (lower.includes('stats') || lower.includes('chart') || lower.includes('graph')) {
      return {
        reply: `Opening **Stats Chart** (Line, Bar & Pie trade analytics).`,
        speechSummary: 'Opening Stats Chart.',
        navigateTo: '/stats',
        actionPerformed: 'Navigated to /stats',
      };
    }
    if (lower.includes('ugwo') || lower.includes('debtor')) {
      return {
        reply: `Opening **Ugwo Credit & Debt Hub** (${formatNaira(totalUgwo)} outstanding across ${waybills.filter((w) => w.ugwoBalance > 0).length} waybills).`,
        speechSummary: 'Opening Ugwo collection hub.',
        navigateTo: '/ugwo',
        actionPerformed: 'Navigated to /ugwo',
      };
    }
    if (lower.includes('catalog') || lower.includes('stock') || lower.includes('product')) {
      return {
        reply: `Opening **Stock Catalog** (${catalog.length} products listed).`,
        speechSummary: 'Opening Stock Catalog.',
        navigateTo: '/catalog',
        actionPerformed: 'Navigated to /catalog',
      };
    }
    if (lower.includes('logbook') || lower.includes('sales')) {
      return {
        reply: `Opening **Daily Sales Logbook**.`,
        speechSummary: 'Opening Daily Sales Logbook.',
        navigateTo: '/logbook',
        actionPerformed: 'Navigated to /logbook',
      };
    }
    if (lower.includes('create waybill') || lower.includes('new waybill')) {
      return {
        reply: `Opening **Create Waybill** form.`,
        speechSummary: 'Opening Create Waybill form.',
        navigateTo: '/new',
        actionPerformed: 'Navigated to /new',
      };
    }
    if (lower.includes('waybill')) {
      return {
        reply: `Opening **Waybill Tracker** (${waybills.length} records).`,
        speechSummary: 'Opening Waybill Tracker.',
        navigateTo: '/waybill',
        actionPerformed: 'Navigated to /waybill',
      };
    }
    if (lower.includes('setting') || lower.includes('alarm')) {
      return {
        reply: `Opening **Shop Settings**.`,
        speechSummary: 'Opening Shop Settings.',
        navigateTo: '/settings',
        actionPerformed: 'Navigated to /settings',
      };
    }
    if (lower.includes('customer') || lower.includes('crm')) {
      return {
        reply: `Opening **Customer CRM** (${customers.length} customers).`,
        speechSummary: 'Opening Customer CRM.',
        navigateTo: '/customers',
        actionPerformed: 'Navigated to /customers',
      };
    }
  }

  // ==============================================================
  // 2. AGENTIC BANK ALERT AUTO-RECONCILIATION
  // ==============================================================
  if (lower.includes('reconcile') || lower.includes('credit alert') || (lower.includes('alert') && /(ngn|₦|\d{2,3},\d{3})/.test(query))) {
    const parsed = parseNigerianBankAlert(query);
    if (parsed) {
      const outcome = storage.reconcileIncomingBankTransfer({
        amount: parsed.amount,
        senderName: parsed.senderName,
        narration: parsed.narration,
        reference: parsed.reference,
        waybillNumber: parsed.waybillHint,
        sourceLabel: 'Chinux AI Voice/Chat',
      });
      if (outcome.alreadyProcessed) {
        return {
          reply: `Transfer Ref *${parsed.reference}* was already reconciled earlier (duplicate blocked).`,
          speechSummary: `Transfer ${parsed.reference} was already reconciled earlier.`,
        };
      }
      return {
        reply: outcome.matchedWaybill
          ? `✅ *Reconciled ${formatNaira(parsed.amount)}* from *${parsed.senderName}* and settled *${outcome.matchedWaybill.waybillNumber}* (${outcome.matchedWaybill.customerName}). Remaining Ugwo: *${formatNaira(Math.max(0, outcome.matchedWaybill.ugwoBalance - parsed.amount))}*.`
          : `✅ *Reconciled ${formatNaira(parsed.amount)}* transfer from *${parsed.senderName}* directly into your Daily Sales Logbook!`,
        speechSummary: outcome.matchedWaybill
          ? `Reconciled ${parsed.amount} naira from ${parsed.senderName} and settled waybill ${outcome.matchedWaybill.waybillNumber}.`
          : `Recorded ${parsed.amount} naira transfer from ${parsed.senderName} into your sales logbook.`,
        actionPerformed: `Reconciled ₦${parsed.amount.toLocaleString()}`,
        actions: [{ label: 'View Ugwo Hub', href: '/ugwo', type: 'navigate' }],
      };
    }
  }

  // ==============================================================
  // 3. AGENTIC UGWO SETTLEMENT ("settle 50000 ugwo for Chinedu" / "clear WB-8924")
  // ==============================================================
  if (/\b(settle|clear|paid|pay off|record payment)\b/.test(lower) && (lower.includes('ugwo') || lower.includes('debt') || lower.includes('wb') || lower.includes('balance'))) {
    const targetWb = findMatchingWaybill(query, waybills.filter((w) => w.ugwoBalance > 0));
    if (!targetWb) {
      return {
        reply: `I couldn't find an unpaid waybill matching that name or number. Please specify the buyer name or Waybill number (e.g. *"Settle 50000 ugwo for WB-8924"*).`,
        speechSummary: 'I could not find an unpaid waybill matching that name or number.',
        actions: [{ label: 'Open Ugwo Hub', href: '/ugwo', type: 'navigate' }],
      };
    }

    const amtMatch = query.match(/(?:₦|ngn)?\s*(\d[\d,]*(?:\.\d+)?k?m?)\b/i);
    let amount = amtMatch ? parseNairaNumber(amtMatch[1]) : 0;
    if (!amount || lower.includes('clear') || lower.includes('full')) {
      amount = targetWb.ugwoBalance;
    }
    const capped = Math.min(amount, targetWb.ugwoBalance);
    storage.settleUgwo(targetWb.id, capped, `Chinux AI (${actor})`);
    const remaining = Math.max(0, targetWb.ugwoBalance - capped);

    return {
      reply: `✅ *Ugwo Settled by Chinux AI!*\n• Waybill: *${targetWb.waybillNumber}* (${targetWb.customerName})\n• Amount Credited: *${formatNaira(capped)}*\n• Remaining Ugwo Balance: *${formatNaira(remaining)}*`,
      speechSummary: `Settled ${capped} naira for ${targetWb.customerName} on waybill ${targetWb.waybillNumber}. Remaining balance is ${remaining} naira.`,
      actionPerformed: `Settled ₦${capped.toLocaleString()} on ${targetWb.waybillNumber}`,
      actions: [{ label: 'Open Ugwo Hub', href: '/ugwo', type: 'navigate' }],
    };
  }

  // ==============================================================
  // 4. AGENTIC WAYBILL STATUS UPDATE ("mark WB-8924 as arrived / collected / in transit")
  // ==============================================================
  if (/\b(mark|update|set)\b/.test(lower) && /\b(arrived|collected|in transit|transit|loading|delivered)\b/.test(lower)) {
    const targetWb = findMatchingWaybill(query, waybills);
    if (!targetWb) {
      return {
        reply: `Please tell me which Waybill number or customer name to update (e.g. *"Mark WB-8924 as arrived"*).`,
        speechSummary: 'Please specify which waybill number or customer name to update.',
        actions: [{ label: 'View Waybills', href: '/waybill', type: 'navigate' }],
      };
    }

    const newStatus: Waybill['status'] =
      lower.includes('collected') || lower.includes('delivered')
        ? 'collected'
        : lower.includes('arrived')
        ? 'arrived'
        : lower.includes('transit')
        ? 'in_transit'
        : 'loading';

    storage.updateWaybillStatus(targetWb.id, newStatus, `Chinux AI (${actor})`);
    return {
      reply: `✅ Updated *${targetWb.waybillNumber}* (${targetWb.customerName}) to status: *${newStatus.toUpperCase()}*.`,
      speechSummary: `Updated waybill ${targetWb.waybillNumber} for ${targetWb.customerName} to ${newStatus.replace('_', ' ')}.`,
      actionPerformed: `${targetWb.waybillNumber} -> ${newStatus}`,
      actions: [{ label: 'View Waybill', href: `/waybill/${targetWb.id}`, type: 'navigate' }],
    };
  }

  // ==============================================================
  // 5. AGENTIC RECORD SALE ("log sale of 5 cartons brake pads at 45000 for Chinedu")
  // ==============================================================
  if (/\b(log|record|add|sold|sell)\b/.test(lower) && (/\b(sale|sold|sell|carton|cartons|pcs|pieces)\b/.test(lower) || /\bfor\s+₦?\d|\bat\s+₦?\d/.test(lower))) {
    const qtyMatch = query.match(/(\d+)\s*(?:cartons?|pcs?|pieces?|units?|packs?|sets?)?/i);
    const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 1;

    // Extract unit/total price
    const priceMatch = query.match(/(?:at|@|for|price|₦|ngn)\s*₦?\s*(\d[\d,]*(?:\.\d+)?k?m?)/gi);
    let unitOrTotal = 0;
    if (priceMatch && priceMatch.length > 0) {
      const lastPrice = priceMatch[priceMatch.length - 1];
      const numPart = lastPrice.replace(/[^0-9.,km]/gi, '');
      unitOrTotal = parseNairaNumber(numPart);
    }

    const matchedProd = findMatchingProduct(query, catalog);
    const unitPrice = unitOrTotal > 0 ? unitOrTotal : matchedProd?.wholesalePrice || 0;

    if (unitPrice <= 0) {
      return {
        reply: `To log a sale directly, include the price (or pick a product already in your catalog). Example: *"Sold 4 cartons brake pads at 45000"*`,
        speechSummary: 'Please include the selling price or match a product in your catalog to log the sale.',
        actions: [{ label: 'Open Logbook', href: '/logbook', type: 'navigate' }],
      };
    }

    // Guess item name if not matched in catalog
    const productName = matchedProd
      ? matchedProd.name
      : query
          .replace(/^(log|record|add|i)\s+(a\s+)?(sale|sold|sell)\s+(of\s+)?/i, '')
          .replace(/\d+\s*(cartons?|pcs?|pieces?|units?|packs?|sets?)?\s*(of\s+)?/i, '')
          .replace(/\b(at|@|for)\s+₦?\s*\d[\d,]*(?:\.\d+)?k?m?.*$/i, '')
          .trim() || 'Wholesale Stock Sale';

    const paymentMethod: 'cash' | 'transfer' | 'ugwo' = lower.includes('ugwo') || lower.includes('credit')
      ? 'ugwo'
      : lower.includes('transfer')
      ? 'transfer'
      : 'cash';

    const customerMatch = query.match(/\b(?:to|customer)\s+([A-Za-z][A-Za-z\s]{2,25})$/i);
    const customerName = customerMatch ? cleanCustomerToken(customerMatch[1]) : undefined;

    const costUnit = matchedProd?.wholesalePrice
      ? Math.round(matchedProd.wholesalePrice * 0.8)
      : Math.round(unitPrice * 0.78);
    const totalRevenue = unitPrice * qty;
    const totalCost = costUnit * qty;
    const netProfit = totalRevenue - totalCost;
    const margin = totalRevenue > 0 ? Number(((netProfit / totalRevenue) * 100).toFixed(1)) : 0;

    storage.addSaleLog({
      id: 'sale-' + Date.now(),
      date: new Date().toISOString(),
      productName,
      costPrice: costUnit,
      sellingPrice: unitPrice,
      quantity: qty,
      totalRevenue,
      totalCost,
      netProfit,
      profitMarginPercent: margin,
      paymentMethod,
      customerName,
      loggedBy: `Chinux AI (${actor})`,
    });

    if (matchedProd) {
      storage.updateCatalogProduct({
        ...matchedProd,
        stockCount: Math.max(0, matchedProd.stockCount - qty),
        isAvailable: Math.max(0, matchedProd.stockCount - qty) > 0,
        updatedAt: new Date().toISOString(),
      });
    }

    return {
      reply: `✅ *Sale Logged in Daily Logbook!*\n• Item: *${qty}x ${productName}*\n• Total Revenue: *${formatNaira(totalRevenue)}* (${paymentMethod.toUpperCase()})${
        canViewProfit ? `\n• Net Profit: *${formatNaira(netProfit)}* (${margin}%)` : ''
      }${matchedProd ? `\n• Stock updated cleanly in Catalog.` : ''}`,
      speechSummary: `Logged sale of ${qty} ${productName} for ${totalRevenue} naira via ${paymentMethod}.`,
      actionPerformed: `Logged Sale: ${formatNaira(totalRevenue)}`,
      actions: [{ label: 'Open Logbook', href: '/logbook', type: 'navigate' }],
    };
  }

  // ==============================================================
  // 6. AGENTIC RESTOCK OR ADD PRODUCT TO CATALOG
  // ==============================================================
  if (/\b(restock|add stock|add product|increase stock)\b/.test(lower)) {
    const qtyMatch = query.match(/(\d+)\s*(?:cartons?|pcs?|units?)?/i);
    const qty = qtyMatch ? Math.max(1, parseInt(qtyMatch[1], 10)) : 10;
    const matchedProd = findMatchingProduct(query, catalog);

    if (matchedProd) {
      const nextCount = matchedProd.stockCount + qty;
      storage.updateCatalogProduct({
        ...matchedProd,
        stockCount: nextCount,
        isAvailable: true,
        updatedAt: new Date().toISOString(),
      });
      return {
        reply: `✅ *Restocked ${matchedProd.name}!*\nAdded *${qty} cartons* -> New stock total: *${nextCount} cartons* (marked In Stock on your Storefront).`,
        speechSummary: `Restocked ${qty} cartons of ${matchedProd.name}. New total is ${nextCount} cartons.`,
        actionPerformed: `Restocked ${matchedProd.name} (+${qty})`,
        actions: [{ label: 'View Catalog', href: '/catalog', type: 'navigate' }],
      };
    }

    const priceMatch = query.match(/(?:at|@|for|₦|ngn)\s*₦?\s*(\d[\d,]*(?:\.\d+)?k?m?)/i);
    const wPrice = priceMatch ? parseNairaNumber(priceMatch[1]) : 0;
    if (wPrice > 0) {
      const itemName =
        query
          .replace(/^(restock|add\s+stock|add\s+product|increase\s+stock)\s+(of\s+)?/i, '')
          .replace(/\d+\s*(cartons?|pcs?|units?)?\s*(of\s+)?/i, '')
          .replace(/\b(at|@|for)\s+₦?\s*\d[\d,]*(?:\.\d+)?k?m?.*$/i, '')
          .trim() || 'Wholesale Stock Item';

      const newProd: CatalogProduct = {
        id: 'prod-' + Date.now(),
        name: itemName,
        category: 'Wholesale Stock',
        wholesalePrice: wPrice,
        retailPrice: Math.round(wPrice * 1.25),
        stockCount: qty,
        isAvailable: true,
        restockSubscribers: [],
        uploadedBy: `Chinux AI (${actor})`,
        updatedAt: new Date().toISOString(),
      };
      storage.addProductToCatalog(newProd, `Chinux AI (${actor})`);
      return {
        reply: `✅ Added *${itemName}* (${qty} cartons @ *${formatNaira(wPrice)}*) to your Catalog & Storefront!`,
        speechSummary: `Added ${itemName}, ${qty} cartons at ${wPrice} naira to your catalog.`,
        actionPerformed: `Added ${itemName}`,
        actions: [{ label: 'Open Catalog', href: '/catalog', type: 'navigate' }],
      };
    }

    return {
      reply: `Opening the **Upload New Stock** page so you can add a photo or 5s video along with the price.`,
      speechSummary: 'Opening the Upload New Stock page.',
      navigateTo: '/catalog/new',
    };
  }

  // ==============================================================
  // 7. AGENTIC QUICK WAYBILL CREATION
  // ==============================================================
  if (/\b(create|make|new)\b/.test(lower) && lower.includes('waybill')) {
    const destMatch = query.match(/\bto\s+([A-Za-z][A-Za-z\s]{2,20})/i);
    const forMatch = query.match(/\bfor\s+([A-Za-z][A-Za-z\s]{2,25}?)(?=\s+(?:to|at|₦|\d|$))/i);
    const totalMatch = query.match(/(?:worth|value|amount|₦|ngn)\s*₦?\s*(\d[\d,]*(?:\.\d+)?k?m?)/i);

    if (destMatch && forMatch && totalMatch) {
      const destCity = destMatch[1].trim();
      const customerName = cleanCustomerToken(forMatch[1]);
      const totalVal = parseNairaNumber(totalMatch[1]);
      const qtyMatch = query.match(/(\d+)\s*cartons?/i);
      const cartons = qtyMatch ? parseInt(qtyMatch[1], 10) : 1;

      const wb: Waybill = {
        id: 'wb-' + Date.now(),
        waybillNumber: generateWaybillNumber(),
        pickupPin: generatePin(),
        customerName,
        customerPhone: '',
        destinationCity: destCity,
        destinationState: destCity,
        parkName: profile.marketLocation || 'Transport Park',
        driverName: 'Assigned Park Driver',
        driverPhone: '',
        vehicleNumber: 'TBD',
        itemsDescription: 'Wholesale Goods',
        cartonCount: cartons,
        totalValue: totalVal,
        depositPaid: 0,
        ugwoBalance: totalVal,
        dueDate: new Date(Date.now() + 14 * 86400000).toISOString(),
        status: 'loading',
        paymentStatus: 'unpaid',
        createdAt: new Date().toISOString(),
      };
      storage.addWaybill(wb, `Chinux AI (${actor})`);
      return {
        reply: `✅ *Created Waybill ${wb.waybillNumber}!*\n• Buyer: *${wb.customerName}* (${wb.destinationCity})\n• Value: *${formatNaira(wb.totalValue)}* (${wb.cartonCount} cartons)\n• Secret Pickup PIN: *${wb.pickupPin}*`,
        speechSummary: `Created waybill ${wb.waybillNumber} for ${wb.customerName} to ${wb.destinationCity}. Pickup PIN is ${wb.pickupPin.split('').join(' ')}.`,
        actionPerformed: `Created ${wb.waybillNumber}`,
        actions: [{ label: `Open ${wb.waybillNumber}`, href: `/waybill/${wb.id}`, type: 'navigate' }],
      };
    }

    return {
      reply: `Opening the **Create Waybill** page! Tip: You can also say *"Create waybill for Chinedu to Kano worth 250000"* to generate one instantly.`,
      speechSummary: 'Opening the Create Waybill page.',
      navigateTo: '/new',
    };
  }

  // ==============================================================
  // 8. LIVE WHATSAPP REMINDER DRAFTER FOR SPECIFIC BUYER
  // ==============================================================
  if (lower.includes('whatsapp') || lower.includes('remind') || lower.includes('reminder') || lower.includes('draft')) {
    const unpaid = waybills.filter((w) => w.ugwoBalance > 0);
    const targetWb = findMatchingWaybill(query, unpaid) || unpaid[0];

    if (!targetWb) {
      return {
        reply: `You currently have **₦0 unpaid Ugwo**! No debtor reminders are needed right now.`,
        speechSummary: 'You have zero unpaid Ugwo right now. All balances are clear.',
      };
    }

    const isPidgin = lower.includes('pidgin');
    const draftMsg = isPidgin
      ? generateUgwoReminderPidgin(targetWb, profile)
      : generateUgwoReminderPolite(targetWb, profile, origin);

    const waUrl = createWhatsAppLink(targetWb.customerPhone, draftMsg);

    return {
      reply: `💬 *Prepared ${isPidgin ? 'Pidgin' : 'English'} WhatsApp Reminder for ${targetWb.customerName} (${targetWb.waybillNumber} • ${formatNaira(targetWb.ugwoBalance)}):*\n\n${draftMsg}`,
      speechSummary: `Prepared WhatsApp payment reminder for ${targetWb.customerName}, balance ${targetWb.ugwoBalance} naira. Tap Send on WhatsApp below.`,
      actions: [
        { label: `Send to ${targetWb.customerName}`, externalUrl: waUrl, type: 'external' },
        { label: 'Copy Message', copyText: draftMsg, type: 'copy' },
      ],
    };
  }

  // ==============================================================
  // 9. DEEP SHOP BRIEFING & SMART QUERIES (UGWO, INVENTORY, SALES, BANK, CUSTOMERS)
  // ==============================================================
  if (/(brief|summary|report|status|how is|how's|update me|overview|everything)/.test(lower)) {
    const activeTransit = waybills.filter((w) => w.status === 'in_transit' || w.status === 'loading').length;
    const arrivedCount = waybills.filter((w) => w.status === 'arrived').length;
    const topDebtor = [...waybills].filter((w) => w.ugwoBalance > 0).sort((a, b) => b.ugwoBalance - a.ugwoBalance)[0];

    const bankLine = bank
      ? `🏦 Bank Linked: *${bank.bankName}* (${bank.accountNumber})`
      : profile.bankName && profile.accountNumber
      ? `🏦 Shop Account: *${profile.bankName}* (${profile.accountNumber})`
      : `🏦 Bank Account: Not set yet (save in Settings or Bank Transfer Check)`;

    return {
      reply:
        `📊 *Live Shop Intelligence — ${shopName}*\n` +
        `• Today's Sales: *${formatNaira(todayRev)}* (${todaySales.length} transactions)${
          canViewProfit ? ` • Profit: *${formatNaira(todayProfit)}*` : ''
        }\n` +
        `• Unpaid Ugwo: *${formatNaira(totalUgwo)}* (${overdueWaybills.length} overdue)${
          topDebtor ? `\n• Highest Debtor: *${topDebtor.customerName}* (${formatNaira(topDebtor.ugwoBalance)})` : ''
        }\n` +
        `• Waybills: *${activeTransit}* active/in-transit, *${arrivedCount}* arrived awaiting PIN\n` +
        `• Stock Catalog: *${catalog.length}* items (*${lowStockItems.length}* low/out of stock)\n` +
        `${bankLine}`,
      speechSummary: `${shopName} report: Today's sales are ${todayRev} naira. Total unpaid Ugwo is ${totalUgwo} naira with ${overdueWaybills.length} overdue. You have ${catalog.length} products in your catalog.`,
      actions: [
        ...(overdueWaybills.length > 0 ? [{ label: 'Chase Overdue Ugwo', href: '/ugwo', type: 'navigate' as const }] : []),
        { label: 'Upload Stock', href: '/catalog/new', type: 'navigate' as const },
      ],
    };
  }

  if (lower.includes('ugwo') || lower.includes('debt') || lower.includes('owe') || lower.includes('balance')) {
    const debtors = waybills.filter((w) => w.ugwoBalance > 0).sort((a, b) => b.ugwoBalance - a.ugwoBalance);
    const listLines = debtors
      .slice(0, 4)
      .map((w) => `• *${w.customerName}* (${w.waybillNumber}): ${formatNaira(w.ugwoBalance)}`)
      .join('\n');

    return {
      reply:
        `💰 *Ugwo Summary for ${shopName}:*\n` +
        `• Total Outstanding: *${formatNaira(totalUgwo)}*\n` +
        `• Overdue Customers: *${overdueWaybills.length}*\n` +
        (listLines ? `\n*Top Balances:*\n${listLines}\n\nSay *"Settle [amount] ugwo for [name]"* or *"Remind [name]"* to act immediately.` : '\nAll customer debts are settled!'),
      speechSummary: `Total unpaid Ugwo is ${totalUgwo} naira across ${debtors.length} customers, with ${overdueWaybills.length} overdue.`,
      actions: [{ label: 'Open Ugwo Hub', href: '/ugwo', type: 'navigate' }],
    };
  }

  if (lower.includes('stock') || lower.includes('catalog') || lower.includes('inventory') || lower.includes('product')) {
    const totalCartons = catalog.reduce((acc, p) => acc + (p.stockCount || 0), 0);
    const totalStockValue = catalog.reduce((acc, p) => acc + (p.stockCount || 0) * (p.wholesalePrice || 0), 0);
    const lowList = lowStockItems.slice(0, 4).map((p) => `• *${p.name}*: ${p.stockCount} left`).join('\n');

    return {
      reply:
        `📦 *Inventory Report (${catalog.length} products, ${totalCartons} total cartons):*\n` +
        (canViewCost ? `• Estimated Wholesale Value: *${formatNaira(totalStockValue)}*\n` : '') +
        `• Low / Out-of-Stock Alerts: *${lowStockItems.length}*\n` +
        (lowList ? `\n${lowList}\n\nSay *"Restock 20 cartons of [item]"* or *"Upload new stock"*.` : '\nInventory levels look healthy!'),
      speechSummary: `You have ${catalog.length} products totaling ${totalCartons} cartons in stock, with ${lowStockItems.length} low stock alerts.`,
      actions: [
        { label: 'Upload Stock', href: '/catalog/new', type: 'navigate' },
        { label: 'Open Catalog', href: '/catalog', type: 'navigate' },
      ],
    };
  }

  if (lower.includes('profit') || lower.includes('revenue') || lower.includes('sales') || lower.includes('income')) {
    const totalRev = sales.reduce((acc, s) => acc + s.totalRevenue, 0);
    const totalProfit = sales.reduce((acc, s) => acc + s.netProfit, 0);
    return {
      reply:
        `📈 *Financial Performance (${shopName}):*\n` +
        `• Today: *${formatNaira(todayRev)}* (${todaySales.length} sales)${
          canViewProfit ? ` • Net Profit: *${formatNaira(todayProfit)}*` : ''
        }\n` +
        `• Total Recorded Revenue: *${formatNaira(totalRev)}*` +
        (canViewProfit
          ? `\n• Total Net Profit: *${formatNaira(totalProfit)}* (${((totalProfit / (totalRev || 1)) * 100).toFixed(1)}% margin)`
          : `\n• Net Profit & Cost margins are masked in Nwaboyi view.`),
      speechSummary: `Today's sales total ${todayRev} naira. Total recorded revenue is ${totalRev} naira${
        canViewProfit ? ` with net profit of ${totalProfit} naira` : ''
      }.`,
      actions: [{ label: 'Open Stats Chart', href: '/stats', type: 'navigate' }],
    };
  }

  if (lower.includes('waybill') || lower.includes('shipment') || lower.includes('dispatch') || lower.includes('pin') || /\b(kano|abuja|lagos|aba|port harcourt|onitsha|kaduna|jos|ibadan)\b/.test(lower)) {
    const cityMatch = lower.match(/\b(kano|abuja|lagos|aba|port harcourt|onitsha|kaduna|jos|ibadan)\b/i);
    const matched = cityMatch
      ? waybills.filter((w) => w.destinationCity.toLowerCase().includes(cityMatch[1].toLowerCase()))
      : waybills;

    if (matched.length === 0) {
      return {
        reply: cityMatch
          ? `No waybills found for *${cityMatch[1]}*. Want me to create one? Just say *"Create waybill for [Name] to ${cityMatch[1]} worth [Amount]"*.`
          : `No waybills created yet. Tap **Create Waybill** to dispatch your first cargo with a 4-digit PIN.`,
        speechSummary: 'No matching waybills found.',
        actions: [{ label: 'Create Waybill', href: '/new', type: 'navigate' }],
      };
    }

    const lines = matched
      .slice(0, 4)
      .map((w) => `• *${w.waybillNumber}*: ${w.customerName} → ${w.destinationCity} (${w.status.toUpperCase()}, PIN: *${w.pickupPin}*)`)
      .join('\n');

    return {
      reply: `🚚 *${cityMatch ? `${cityMatch[1].toUpperCase()} ` : ''}Waybills (${matched.length}):*\n${lines}`,
      speechSummary: `Found ${matched.length} waybills. Latest is ${matched[0].waybillNumber} for ${matched[0].customerName} to ${matched[0].destinationCity}, status ${matched[0].status.replace('_', ' ')}.`,
      actions: [{ label: 'View All Waybills', href: '/waybill', type: 'navigate' }],
    };
  }

  if (lower.includes('customer') || lower.includes('buyer') || lower.includes('top buyer')) {
    const sorted = [...customers].sort((a, b) => b.totalSpend - a.totalSpend);
    const topList = sorted
      .slice(0, 4)
      .map((c) => `• *${c.name}* (${c.city}): ${formatNaira(c.totalSpend)} spent • Ugwo: ${formatNaira(c.totalUgwo)}`)
      .join('\n');

    return {
      reply: `👥 *Customer Intelligence (${customers.length} buyers in CRM):*\n${topList || 'No customers recorded yet.'}`,
      speechSummary: `You have ${customers.length} customers in your shop CRM${sorted[0] ? `. Your top buyer is ${sorted[0].name}` : ''}.`,
      actions: [{ label: 'Open Customers CRM', href: '/customers', type: 'navigate' }],
    };
  }

  // Fallback with real live context & voice command examples
  return {
    reply:
      `I'm connected live to *${shopName}* (${catalog.length} products, ${waybills.length} waybills, ${formatNaira(totalUgwo)} Ugwo).\n\n` +
      `*Try asking or speaking a command:*\n` +
      `• *"Brief me on the shop today"*\n` +
      `• *"Sold 3 cartons brake pads at 45000"*\n` +
      `• *"Settle 50000 ugwo for Chinedu"*\n` +
      `• *"Mark WB-8924 as arrived"*\n` +
      `• *"Remind [Customer] on WhatsApp"*\n` +
      `• *"Open upload new stock"* or *"Share storefront"*`,
    speechSummary: `I am connected to ${shopName}. You can ask for a shop briefing, or speak commands like log a sale, settle ugwo, mark a waybill arrived, or open any page.`,
  };
}
