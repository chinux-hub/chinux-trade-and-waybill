'use client';

import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { QrCode, Download, Copy, Check, Share2 } from 'lucide-react';

interface StorefrontQrCardProps {
  storefrontUrl: string;
  businessName: string;
  brandLogoUrl?: string;
  compact?: boolean;
}

export const StorefrontQrCard: React.FC<StorefrontQrCardProps> = ({
  storefrontUrl,
  businessName,
  brandLogoUrl,
  compact = false,
}) => {
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!storefrontUrl) return;
    QRCode.toDataURL(storefrontUrl, {
      width: 320,
      margin: 2,
      color: {
        dark: '#064e3b',
        light: '#ffffff',
      },
    })
      .then((url) => setQrDataUrl(url))
      .catch((err) => console.error('QR generation failed:', err));
  }, [storefrontUrl]);

  const handleCopy = () => {
    navigator.clipboard.writeText(storefrontUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadPoster = async () => {
    if (!qrDataUrl) return;
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 820;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Clean branded poster card
    ctx.fillStyle = '#064e3b';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    ctx.fillStyle = '#ffffff';
    ctx.fillRect(36, 36, canvas.width - 72, canvas.height - 72);

    // Header
    ctx.fillStyle = '#064e3b';
    ctx.font = 'bold 30px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText((businessName || 'CHINUX WHOLESALE STORE').toUpperCase().slice(0, 28), 320, 110);

    ctx.fillStyle = '#059669';
    ctx.font = 'bold 18px sans-serif';
    ctx.fillText('SCAN TO VIEW PRICES & ORDER ON WHATSAPP', 320, 148);

    const qrImg = new Image();
    qrImg.crossOrigin = 'anonymous';
    qrImg.onload = () => {
      ctx.drawImage(qrImg, 130, 190, 380, 380);

      ctx.fillStyle = '#1e293b';
      ctx.font = 'bold 20px sans-serif';
      ctx.fillText('Open Camera & Scan QR Code', 320, 625);

      ctx.fillStyle = '#64748b';
      ctx.font = '15px sans-serif';
      ctx.fillText('Powered by Chinux TradeBill Digital Storefront', 320, 735);

      const link = document.createElement('a');
      link.download = `${(businessName || 'chinux_store').replace(/[^a-zA-Z0-9]/g, '_')}_qr_code.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
    };
    qrImg.src = qrDataUrl;
  };

  return (
    <div
      className={`rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-950 ${
        compact ? 'p-3.5' : 'p-5'
      } space-y-3`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 font-extrabold text-xs sm:text-sm text-slate-900 dark:text-white">
          <QrCode className="w-4 h-4 text-emerald-600" />
          <span>Storefront QR Code</span>
        </div>
        {brandLogoUrl && (
          <img
            src={brandLogoUrl}
            alt="Brand Logo"
            className="w-7 h-7 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
          />
        )}
      </div>

      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="bg-white p-2.5 rounded-2xl border border-slate-200 shadow-sm shrink-0">
          {qrDataUrl ? (
            <img
              src={qrDataUrl}
              alt="Storefront QR Code"
              className={compact ? 'w-28 h-28' : 'w-36 h-36'}
            />
          ) : (
            <div className={`${compact ? 'w-28 h-28' : 'w-36 h-36'} flex items-center justify-center text-[10px] text-slate-400`}>
              Generating QR...
            </div>
          )}
        </div>

        <div className="space-y-2 flex-1 text-center sm:text-left">
          <p className="text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
            Print this QR code for your shop counter, cartons, or flyers. Buyers scan it to open{' '}
            <strong className="text-slate-900 dark:text-white">{businessName || 'your storefront'}</strong>{' '}
            instantly.
          </p>
          <div className="flex flex-wrap justify-center sm:justify-start gap-2">
            <button
              type="button"
              onClick={handleDownloadPoster}
              className="px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] rounded-xl shadow-sm flex items-center gap-1.5 transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download QR Poster</span>
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="px-3 py-2 bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 font-bold text-[11px] rounded-xl flex items-center gap-1.5"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Link Copied!' : 'Copy Link'}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const text = encodeURIComponent(`Scan or tap to view ${businessName || 'our'} wholesale store:\n${storefrontUrl}`);
                window.open(`https://wa.me/?text=${text}`, '_blank');
              }}
              className="px-3 py-2 bg-purple-600 hover:bg-purple-700 text-white font-bold text-[11px] rounded-xl flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>WhatsApp</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
