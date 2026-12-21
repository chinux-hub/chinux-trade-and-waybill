'use client';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  BookOpen,
  Plus,
  TrendingUp,
  ArrowLeft,
  FileSpreadsheet,
  Printer,
  Upload,
  Receipt,
  CheckCircle2,
  ShieldCheck,
  Sparkles,
  Trash2,
  AlertCircle,
} from 'lucide-react';
import { storage } from '@/lib/storage';
import { CatalogProduct, SalesLog, TraderProfile } from '@/types';
import { formatNaira } from '@/lib/formatters';
import { extractReceiptAndWipe, ExtractedReceiptData } from '@/lib/receiptOcr';

export default function LogbookPage() {
  const [profile, setProfile] = useState<TraderProfile>(storage.getProfile());
  const [sales, setSales] = useState<SalesLog[]>([]);
  const [catalog, setCatalog] = useState<CatalogProduct[]>([]);

  // Form states
  const [productName, setProductName] = useState('');
  const [costPrice, setCostPrice] = useState('');
  const [sellingPrice, setSellingPrice] = useState('');
  const [quantity, setQuantity] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'cash' | 'transfer' | 'ugwo'>('transfer');
  const [customerName, setCustomerName] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  // Bank Receipt Extractor (ephemeral, zero file retention) + Product Linker
  const receiptInputRef = useRef<HTMLInputElement | null>(null);
  const [isScanningReceipt, setIsScanningReceipt] = useState(false);
  const [receiptError, setReceiptError] = useState('');
  const [extractedReceipt, setExtractedReceipt] = useState<ExtractedReceiptData | null>(null);
  const [receiptAmountInput, setReceiptAmountInput] = useState('');
  const [receiptCustomerInput, setReceiptCustomerInput] = useState('');
  const [receiptRefInput, setReceiptRefInput] = useState('');
  const [linkedProductId, setLinkedProductId] = useState('');
  const [linkedCustomProduct, setLinkedCustomProduct] = useState('');
  const [linkedQty, setLinkedQty] = useState('1');
  const [receiptSavedMsg, setReceiptSavedMsg] = useState('');

  const refreshData = () => {
    setProfile(storage.getProfile());
    setSales(storage.getSalesLogs());
    setCatalog(storage.getCatalog());
  };

  useEffect(() => {
    refreshData();
    const handleRole = () => refreshData();
    window.addEventListener('chinux_role_changed', handleRole);
    return () => window.removeEventListener('chinux_role_changed', handleRole);
  }, []);

  const isOga = profile.activeRole === 'oga';
  const canViewCost = isOga || profile.permissions.apprenticeCanViewCost;
  const canViewProfit = isOga || profile.permissions.apprenticeCanViewProfit;
  const canEditPrice = isOga || profile.permissions.apprenticeCanEditPrice;

  const numCost = parseFloat(costPrice) || 0;
  const numSelling = parseFloat(sellingPrice) || 0;
  const numQty = parseInt(quantity) || 1;

  const liveRevenue = numSelling * numQty;
  const liveCost = numCost * numQty;
  const liveProfit = liveRevenue - liveCost;
  const liveMargin = liveRevenue > 0 ? ((liveProfit / liveRevenue) * 100).toFixed(1) : '0';

  const handleDownloadCSV = () => {
    if (sales.length === 0) {
      alert('No sales records to download yet.');
      return;
    }

    const headers = [
      'Date',
      'Product Name',
      'Quantity',
      'Selling Price (NGN)',
      'Total Revenue (NGN)',
      canViewCost ? 'Cost Price (NGN)' : 'Cost Price',
      canViewProfit ? 'Net Profit (NGN)' : 'Net Profit',
      canViewProfit ? 'Margin (%)' : 'Margin',
      'Payment Method',
      'Customer Name',
      'Logged By',
    ];

    const rows = sales.map((s) => [
      new Date(s.date).toLocaleDateString(),
      `"${s.productName.replace(/"/g, '""')}"`,
      s.quantity,
      s.sellingPrice,
      s.totalRevenue,
      canViewCost ? s.costPrice : 'CONFIDENTIAL',
      canViewProfit ? s.netProfit : 'CONFIDENTIAL',
      canViewProfit ? `${s.profitMarginPercent}%` : 'CONFIDENTIAL',
      s.paymentMethod.toUpperCase(),
      `"${(s.customerName || 'Walk-in').replace(/"/g, '""')}"`,
      `"${s.loggedBy.replace(/"/g, '""')}"`,
    ]);

    const csvContent = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Chinux_Logbook_Sales_${new Date().toISOString().split('T')[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handlePrintReport = () => {
    window.print();
  };

  const handleAddSale = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    // Check daily quota / free trial limit
    const check = storage.checkCanPerformDailyAction();
    if (!check.allowed) {
      setErrorMessage(check.reason || 'Daily action limit reached. Please upgrade to Pro for unlimited entries.');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('chinux-open-subscription'));
      }
      return;
    }

    if (!productName.trim()) return;

    const loggedBy = isOga ? 'Oga Chinua' : 'Apprentice Chinedu';

    const newSale: SalesLog = {
      id: 'sale-' + Date.now(),
      date: new Date().toISOString(),
      productName: productName.trim(),
      costPrice: numCost,
      sellingPrice: numSelling,
      quantity: numQty,
      totalRevenue: liveRevenue,
      totalCost: liveCost,
      netProfit: liveProfit,
      profitMarginPercent: parseFloat(liveMargin),
      paymentMethod,
      customerName: customerName.trim() || 'Walk-in Buyer',
      loggedBy,
    };

    storage.addSaleLog(newSale);
    storage.incrementDailyUsage();
    refreshData();

    // Reset fields
    setProductName('');
    setCostPrice('');
    setSellingPrice('');
    setQuantity('');
    setCustomerName('');
  };

  const handleUploadReceiptFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const inputEl = e.target;
    const file = inputEl.files?.[0];
    if (!file) return;

    setReceiptError('');
    setReceiptSavedMsg('');
    setIsScanningReceipt(true);

    try {
      const extracted = await extractReceiptAndWipe(file);
      setExtractedReceipt(extracted);
      setReceiptAmountInput(extracted.amount > 0 ? String(extracted.amount) : '');
      setReceiptCustomerInput(extracted.senderName);
      setReceiptRefInput(extracted.reference);

      const firstProd = catalog[0];
      if (firstProd && !linkedProductId) {
        setLinkedProductId(firstProd.id);
      }
    } catch (err: any) {
      setReceiptError(err?.message || 'Could not read receipt text.');
      setExtractedReceipt(null);
    } finally {
      // Clear file input immediately so no file handle/buffer remains anywhere
      inputEl.value = '';
      setIsScanningReceipt(false);
    }
  };

  const handleSaveReceiptToSales = (e: React.FormEvent) => {
    e.preventDefault();
    setReceiptError('');
    setReceiptSavedMsg('');

    const check = storage.checkCanPerformDailyAction();
    if (!check.allowed) {
      setReceiptError(check.reason || 'Daily action limit reached. Upgrade to Pro for unlimited entries.');
      window.dispatchEvent(new CustomEvent('chinux-open-subscription'));
      return;
    }

    const totalAmt = parseFloat(receiptAmountInput) || 0;
    const qty = Math.max(1, parseInt(linkedQty, 10) || 1);
    const chosenProd = catalog.find((p) => p.id === linkedProductId);
    const itemName = chosenProd?.name || linkedCustomProduct.trim();

    if (totalAmt <= 0) {
      setReceiptError('Enter or verify the transfer amount from the receipt.');
      return;
    }
    if (!itemName) {
      setReceiptError('Select a product from your catalog or type the item sold.');
      return;
    }

    const unitSell = Math.round(totalAmt / qty);
    const unitCost = chosenProd?.wholesalePrice
      ? Math.round(chosenProd.wholesalePrice * 0.8)
      : Math.round(unitSell * 0.78);
    const totalCost = unitCost * qty;
    const netProfit = totalAmt - totalCost;
    const margin = totalAmt > 0 ? Number(((netProfit / totalAmt) * 100).toFixed(1)) : 0;
    const actor = isOga ? profile.ownerName || 'Oga' : 'Apprentice';

    const newSale: SalesLog = {
      id: 'sale-' + Date.now(),
      date: new Date().toISOString(),
      productName: `${itemName} (Receipt Ref: ${receiptRefInput || 'BANK'})`,
      costPrice: unitCost,
      sellingPrice: unitSell,
      quantity: qty,
      totalRevenue: totalAmt,
      totalCost,
      netProfit,
      profitMarginPercent: margin,
      paymentMethod: 'transfer',
      customerName: receiptCustomerInput.trim() || 'Bank Transfer Customer',
      loggedBy: `${actor} • Receipt Scan`,
    };

    storage.addSaleLog(newSale);
    storage.incrementDailyUsage();

    if (chosenProd) {
      const nextStock = Math.max(0, chosenProd.stockCount - qty);
      storage.updateCatalogProduct({
        ...chosenProd,
        stockCount: nextStock,
        isAvailable: nextStock > 0,
        updatedAt: new Date().toISOString(),
      });
    }

    refreshData();
    setExtractedReceipt(null);
    setReceiptAmountInput('');
    setReceiptCustomerInput('');
    setReceiptRefInput('');
    setLinkedCustomProduct('');
    setLinkedQty('1');
    setReceiptSavedMsg(
      `Saved ${qty}x ${itemName} (${formatNaira(totalAmt)}) to Sales Records${chosenProd ? ' and updated catalog stock' : ''}. Receipt data cleared.`
    );
  };

  const totalRevAll = sales.reduce((acc, curr) => acc + curr.totalRevenue, 0);
  const totalCostAll = sales.reduce((acc, curr) => acc + curr.totalCost, 0);
  const totalProfitAll = sales.reduce((acc, curr) => acc + curr.netProfit, 0);

  return (
    <div className="space-y-6 animate-fadeIn pb-12 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
            <BookOpen className="w-6 h-6 text-emerald-600" />
            Daily Sales & Profit Logbook
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
            Record day-to-day market sales with automatic revenue and profit margin calculations.
          </p>
        </div>

        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800 dark:hover:text-white self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Dashboard</span>
        </Link>
      </div>

      {/* Summary Totals */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-slate-500 text-xs font-semibold">Total Recorded Sales</span>
          <div className="text-2xl font-black text-slate-900 dark:text-white mt-1">
            {formatNaira(totalRevAll)}
          </div>
          <div className="text-[11px] text-emerald-600 font-medium mt-1">
            {sales.length} transactions logged
          </div>
        </div>

        <div className="p-4 rounded-2xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm">
          <span className="text-slate-500 text-xs font-semibold">Total Goods Cost</span>
          <div className="text-2xl font-black text-slate-700 dark:text-slate-300 mt-1">
            {canViewCost ? formatNaira(totalCostAll) : '🔒 Private'}
          </div>
          <div className="text-[11px] text-slate-400 mt-1">Wholesale landed cost</div>
        </div>

        <div className="p-4 rounded-2xl bg-emerald-50/60 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900/60 shadow-sm">
          <span className="text-emerald-800 dark:text-emerald-300 text-xs font-bold flex items-center gap-1">
            <TrendingUp className="w-4 h-4 text-emerald-600" />
            Net Shop Profit
          </span>
          <div className="text-2xl font-black text-emerald-700 dark:text-emerald-300 mt-1">
            {canViewProfit ? formatNaira(totalProfitAll) : '🔒 Private (Oga Only)'}
          </div>
          <div className="text-[11px] text-emerald-700/80 font-medium mt-1">
            {canViewProfit
              ? `${((totalProfitAll / (totalRevAll || 1)) * 100).toFixed(1)}% Average Margin`
              : 'Oga privacy active'}
          </div>
        </div>
      </div>

      {/* Upload Bank Transaction Receipt -> Extract Text -> Delete File -> Link Product & Qty */}
      <div
        id="receipt-upload"
        className="p-6 rounded-3xl bg-white dark:bg-navy-900 border-2 border-emerald-500/30 shadow-sm space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
              <Receipt className="w-4 h-4 text-emerald-500" />
              <span>Upload Bank Receipt &amp; Link to Product Sale</span>
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">
              Upload a transfer receipt screenshot or PDF to extract the transfer details. The receipt file is discarded immediately after reading (never saved in memory or cloud).
            </p>
          </div>
          <span className="text-[10px] font-black uppercase px-2.5 py-1 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 flex items-center gap-1 self-start shrink-0">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Zero-File Retention</span>
          </span>
        </div>

        <input
          type="file"
          ref={receiptInputRef}
          accept="image/*,.pdf,.txt"
          onChange={handleUploadReceiptFile}
          className="hidden"
        />

        {receiptSavedMsg && (
          <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs font-bold flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{receiptSavedMsg}</span>
          </div>
        )}

        {receiptError && (
          <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/60 border border-rose-300 dark:border-rose-800 text-rose-800 dark:text-rose-200 text-xs font-bold flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-rose-500 shrink-0" />
            <span>{receiptError}</span>
          </div>
        )}

        {!extractedReceipt ? (
          <button
            type="button"
            disabled={isScanningReceipt}
            onClick={() => receiptInputRef.current?.click()}
            className="w-full p-5 border-2 border-dashed border-emerald-400 dark:border-emerald-800 rounded-2xl bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors flex flex-col items-center justify-center gap-2 text-center disabled:opacity-60"
          >
            <div className="p-2.5 rounded-full bg-emerald-100 dark:bg-emerald-900/60 text-emerald-600 dark:text-emerald-400">
              <Upload className="w-5 h-5" />
            </div>
            <span className="font-black text-xs text-slate-800 dark:text-slate-100">
              {isScanningReceipt
                ? 'Extracting text from receipt & wiping file...'
                : 'Tap to Upload Bank Transfer Receipt (JPG, PNG, PDF)'}
            </span>
            <span className="text-[10px] text-slate-500">
              Extracts Amount, Sender &amp; Reference locally • File deleted immediately after scan
            </span>
          </button>
        ) : (
          <form onSubmit={handleSaveReceiptToSales} className="space-y-4 text-xs animate-fadeIn">
            <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 flex items-center justify-between gap-2 text-[11px]">
              <div className="flex items-center gap-2 font-bold text-emerald-600 dark:text-emerald-300">
                <Sparkles className="w-4 h-4 shrink-0" />
                <span>
                  Text extracted{extractedReceipt.bankHint ? ` (${extractedReceipt.bankHint})` : ''} &amp; receipt file deleted from memory! Link product and quantity below:
                </span>
              </div>
              <button
                type="button"
                onClick={() => setExtractedReceipt(null)}
                className="text-rose-500 hover:underline font-bold flex items-center gap-1 shrink-0"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Clear</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Extracted Amount (₦) *
                </label>
                <input
                  type="number"
                  required
                  value={receiptAmountInput}
                  onChange={(e) => setReceiptAmountInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-black"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Sender / Customer
                </label>
                <input
                  type="text"
                  value={receiptCustomerInput}
                  onChange={(e) => setReceiptCustomerInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
                />
              </div>
              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Transfer Reference
                </label>
                <input
                  type="text"
                  value={receiptRefInput}
                  onChange={(e) => setReceiptRefInput(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-mono"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2">
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Link Product Sold *
                </label>
                {catalog.length > 0 ? (
                  <select
                    value={linkedProductId}
                    onChange={(e) => setLinkedProductId(e.target.value)}
                    className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
                  >
                    <option value="">-- Enter Custom Item Below --</option>
                    {catalog.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.stockCount} in stock • {formatNaira(p.wholesalePrice)})
                      </option>
                    ))}
                  </select>
                ) : null}

                {(!linkedProductId || catalog.length === 0) && (
                  <input
                    type="text"
                    required={!linkedProductId}
                    placeholder="Type product name sold..."
                    value={linkedCustomProduct}
                    onChange={(e) => setLinkedCustomProduct(e.target.value)}
                    className={`w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white ${
                      catalog.length > 0 ? 'mt-2' : ''
                    }`}
                  />
                )}
              </div>

              <div>
                <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Quantity Sold *
                </label>
                <input
                  type="number"
                  required
                  min="1"
                  value={linkedQty}
                  onChange={(e) => setLinkedQty(e.target.value)}
                  className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-black"
                />
              </div>
            </div>

            {extractedReceipt.rawText && (
              <details className="rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 p-2.5 text-[10px] text-slate-500">
                <summary className="cursor-pointer font-bold">View Raw Extracted Receipt Text</summary>
                <pre className="whitespace-pre-wrap font-mono mt-1.5 text-[10px]">
                  {extractedReceipt.rawText}
                </pre>
              </details>
            )}

            <button
              type="submit"
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black rounded-xl shadow-lg shadow-emerald-600/20 flex items-center justify-center gap-2"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>Confirm Product &amp; Save Transfer Sale to Logbook</span>
            </button>
          </form>
        )}
      </div>

      {/* Quick Entry Form */}
      <div className="p-6 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
            <Plus className="w-4 h-4 text-emerald-600" />
            Record Transaction (Instant Profit Calculator)
          </h2>
          {!isOga && (
            <span className="text-[11px] text-amber-600 dark:text-amber-400 font-bold bg-amber-50 dark:bg-amber-950/60 px-2 py-0.5 rounded-lg border border-amber-200 dark:border-amber-800">
              Logged as Apprentice Chinedu
            </span>
          )}
        </div>

        <form onSubmit={handleAddSale} className="space-y-4 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Product / Item Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Toyota Hilux Brake Pads"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Quantity Sold
              </label>
              <input
                type="number"
                required
                min="1"
                placeholder="Quantity (cartons)"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Customer Name
              </label>
              <input
                type="text"
                placeholder="e.g. Chidi Auto"
                value={customerName}
                onChange={(e) => setCustomerName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Cost Price */}
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cost Price (₦) per unit {canViewCost ? '' : '(Locked by Oga)'}
              </label>
              <input
                type={canViewCost ? 'number' : 'password'}
                disabled={!canViewCost}
                placeholder={canViewCost ? 'Cost price (₦)' : '••••••'}
                value={costPrice}
                onChange={(e) => setCostPrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            {/* Selling Price */}
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Selling Price (₦) per unit
              </label>
              <input
                type="number"
                required
                disabled={!canEditPrice}
                placeholder="Selling price (₦)"
                value={sellingPrice}
                onChange={(e) => setSellingPrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            {/* Payment Method */}
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Payment Method
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value as any)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
              >
                <option value="transfer">Bank Transfer (Instant)</option>
                <option value="cash">Cash in Shop</option>
                <option value="ugwo">Ugwo (Credit - Pay Later)</option>
              </select>
            </div>
          </div>

          {/* Error / Limit Banner */}
          {errorMessage && (
            <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-900/60 flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-shake">
              <p className="text-xs font-semibold text-red-700 dark:text-red-300">
                {errorMessage}
              </p>
              <button
                type="button"
                onClick={() => {
                  if (typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('chinux-open-subscription'));
                  }
                }}
                className="px-4 py-2 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-md transition-all whitespace-nowrap"
              >
                Upgrade to Pro (₦3,500/mo)
              </button>
            </div>
          )}

          {/* Real-Time Live Calculation Display */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-navy-950/80 border border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
            <div>
              <span className="text-slate-400 block text-[10px]">Calculated Revenue:</span>
              <span className="text-lg font-black text-slate-900 dark:text-white">
                {formatNaira(liveRevenue)}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px]">Total Cost:</span>
              <span className="text-lg font-black text-slate-600 dark:text-slate-400">
                {canViewCost ? formatNaira(liveCost) : '🔒 Private'}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px]">Net Profit:</span>
              <span className="text-lg font-black text-emerald-600 dark:text-emerald-400">
                {canViewProfit ? formatNaira(liveProfit) : '🔒 Private'}
              </span>
            </div>

            <div>
              <span className="text-slate-400 block text-[10px]">Profit Margin:</span>
              <span className="text-sm font-extrabold text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950 px-2 py-0.5 rounded-md">
                {canViewProfit ? `${liveMargin}%` : '🔒 Private'}
              </span>
            </div>

            <button
              type="submit"
              className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl shadow-md transition-all self-end sm:self-auto"
            >
              Save Sale to Logbook
            </button>
          </div>
        </form>
      </div>

      {/* Sales Table */}
      <div className="bg-white dark:bg-navy-900 rounded-3xl border border-slate-200 dark:border-slate-800 overflow-hidden shadow-sm">
        <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-extrabold text-sm text-slate-900 dark:text-white">Recent Logged Sales</h3>
            <span className="text-[10px] text-slate-400">Total {sales.length} entries recorded in shop ledger</span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleDownloadCSV}
              className="px-3 py-1.5 bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 text-emerald-700 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all shadow-sm"
              title="Download formatted Excel/CSV file of your sales"
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Download CSV / Excel</span>
            </button>

            <button
              type="button"
              onClick={handlePrintReport}
              className="px-3 py-1.5 bg-slate-100 dark:bg-navy-800 hover:bg-slate-200 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 font-bold rounded-xl text-xs flex items-center gap-1.5 transition-all"
              title="Print or Save as PDF"
            >
              <Printer className="w-3.5 h-3.5 text-slate-500" />
              <span>Print / PDF</span>
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-navy-950 text-slate-500 uppercase text-[10px] font-bold">
              <tr>
                <th className="p-3.5">Date & Item</th>
                <th className="p-3.5">Qty</th>
                <th className="p-3.5">Selling Price</th>
                <th className="p-3.5">Total Revenue</th>
                <th className="p-3.5">Net Profit</th>
                <th className="p-3.5">Payment</th>
                <th className="p-3.5">Logged By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800 text-slate-700 dark:text-slate-300">
              {sales.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50/50 dark:hover:bg-navy-950/50 transition-colors">
                  <td className="p-3.5">
                    <div className="font-bold text-slate-900 dark:text-white">{s.productName}</div>
                    <div className="text-[10px] text-slate-400">
                      {new Date(s.date).toLocaleDateString()} • {s.customerName}
                    </div>
                  </td>
                  <td className="p-3.5 font-bold">{s.quantity}</td>
                  <td className="p-3.5 font-semibold">{formatNaira(s.sellingPrice)}</td>
                  <td className="p-3.5 font-black text-slate-900 dark:text-white">
                    {formatNaira(s.totalRevenue)}
                  </td>
                  <td className="p-3.5">
                    {canViewProfit ? (
                      <span className="font-bold text-emerald-600 dark:text-emerald-400">
                        {formatNaira(s.netProfit)} ({s.profitMarginPercent}%)
                      </span>
                    ) : (
                      <span className="text-slate-400 font-mono text-[11px]">🔒 Private</span>
                    )}
                  </td>
                  <td className="p-3.5">
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                        s.paymentMethod === 'ugwo'
                          ? 'bg-red-100 dark:bg-red-950 text-red-700'
                          : s.paymentMethod === 'transfer'
                          ? 'bg-blue-100 dark:bg-blue-950 text-blue-700'
                          : 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700'
                      }`}
                    >
                      {s.paymentMethod}
                    </span>
                  </td>
                  <td className="p-3.5 text-slate-400 text-[11px] font-medium">{s.loggedBy}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
