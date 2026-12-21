// Ephemeral in-memory Bank Transaction Receipt extractor.
// Processes receipt screenshots (Tesseract OCR) or PDFs locally in the browser,
// extracts transfer details, and immediately wipes temporary image/canvas/worker memory
// so the receipt file itself is never uploaded or retained.

import { parseNigerianBankAlert } from './bankingServer';

export interface ExtractedReceiptData {
  rawText: string;
  amount: number;
  senderName: string;
  reference: string;
  narration: string;
  bankHint?: string;
}

function parseReceiptTextToFields(rawText: string): ExtractedReceiptData {
  const cleanText = (rawText || '').replace(/\r/g, '\n').trim();
  const base = parseNigerianBankAlert(cleanText);

  // Additional Nigerian receipt-specific extraction (OPay, Moniepoint, Kuda, GTBank, Zenith, Access, PalmPay)
  let amount = base?.amount || 0;
  if (!amount) {
    const amtMatch =
      cleanText.match(/(?:amount|total|paid|sum|transfer(?:red)?)\s*[:\-\s]*[₦N]?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) ||
      cleanText.match(/[₦N]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/);
    if (amtMatch) {
      amount = parseFloat(amtMatch[1].replace(/,/g, '')) || 0;
    }
  }

  let senderName = base?.senderName || '';
  if (!senderName || senderName === 'Verified Customer Transfer') {
    const senderLine = cleanText.match(
      /(?:sender(?:\s*name)?|from|paid\s*by|account\s*name|originator)\s*[:\-]\s*([A-Za-z][A-Za-z\s.'-]{2,45})/i
    );
    if (senderLine) {
      senderName = senderLine[1].split('\n')[0].trim();
    }
  }

  let reference = base?.reference || '';
  if (!reference || reference.startsWith('ALERT-')) {
    const refLine = cleanText.match(
      /(?:session\s*id|transaction\s*(?:id|ref(?:erence)?)|reference|ref\s*(?:no|id)?|receipt\s*no)\s*[:#\-]?\s*([A-Za-z0-9_-]{6,36})/i
    );
    if (refLine) {
      reference = refLine[1].toUpperCase();
    }
  }

  const bankMatch = cleanText.match(
    /\b(Moniepoint|OPay|PalmPay|Kuda|Zenith\s*Bank|GTBank|Guaranty\s*Trust|Access\s*Bank|First\s*Bank|UBA|Fidelity|Sterling|Wema|Polaris|FCMB)\b/i
  );

  return {
    rawText: cleanText,
    amount,
    senderName: senderName || 'Bank Transfer Customer',
    reference: reference || `RCPT-${Date.now().toString(36).toUpperCase()}`,
    narration: base?.narration || cleanText.replace(/\s+/g, ' ').slice(0, 90),
    bankHint: bankMatch ? bankMatch[1] : undefined,
  };
}

async function extractTextFromPdfBuffer(buf: ArrayBuffer): Promise<string> {
  try {
    const bytes = new Uint8Array(buf);
    const decoded = new TextDecoder('latin1').decode(bytes);
    const chunks: string[] = [];

    // Extract text literals inside PDF content streams: (...) Tj / TJ
    const regex = /\(([^()]{2,200})\)\s*Tj/g;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(decoded)) !== null) {
      const cleaned = match[1]
        .replace(/\\[nrt]/g, ' ')
        .replace(/[^\x20-\x7E]/g, ' ')
        .trim();
      if (cleaned) chunks.push(cleaned);
    }

    if (chunks.length > 0) {
      return chunks.join(' ');
    }

    // Fallback: collect printable ASCII sequences from uncompressed PDFs
    const asciiRuns = decoded.match(/[A-Za-z0-9₦.,:/\- ]{5,}/g) || [];
    return asciiRuns.filter((r) => !r.includes('endobj') && !r.includes('/Font')).slice(0, 80).join('\n');
  } catch {
    return '';
  }
}

/**
 * Extracts text from a receipt file completely in volatile browser memory,
 * then immediately revokes object URLs, clears canvases, and terminates OCR workers.
 */
export async function extractReceiptAndWipe(file: File): Promise<ExtractedReceiptData> {
  let tempUrl: string | null = null;
  let canvas: HTMLCanvasElement | null = null;
  let worker: any = null;

  try {
    if (!file || file.size === 0) {
      throw new Error('Selected receipt file is empty.');
    }
    if (file.size > 12 * 1024 * 1024) {
      throw new Error('Receipt file is larger than 12MB. Please select a smaller screenshot or PDF.');
    }

    // 1. Plain text receipt
    if (file.type === 'text/plain' || file.name.toLowerCase().endsWith('.txt')) {
      const text = await file.text();
      return parseReceiptTextToFields(text);
    }

    // 2. PDF receipt
    if (file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf')) {
      const buf = await file.arrayBuffer();
      const text = await extractTextFromPdfBuffer(buf);
      if (!text.trim()) {
        throw new Error('Could not read text from that PDF receipt. Please upload a screenshot image of the receipt instead.');
      }
      return parseReceiptTextToFields(text);
    }

    // 3. Image receipt (PNG / JPG / WebP) via Tesseract OCR
    if (!file.type.startsWith('image/')) {
      throw new Error('Unsupported receipt format. Upload a screenshot image (JPG/PNG) or PDF receipt.');
    }

    tempUrl = URL.createObjectURL(file);

    // Draw into an ephemeral canvas to normalize orientation and bound resolution for fast OCR
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      const timer = setTimeout(() => reject(new Error('Timed out loading receipt image.')), 5000);
      el.onload = () => {
        clearTimeout(timer);
        resolve(el);
      };
      el.onerror = () => {
        clearTimeout(timer);
        reject(new Error('Could not decode receipt image.'));
      };
      el.src = tempUrl!;
    });

    const maxWidth = 1400;
    const scale = Math.min(1, maxWidth / Math.max(img.width || 1, 1));
    canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Browser canvas unavailable for OCR.');
    }
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

    const { createWorker } = await import('tesseract.js');
    worker = await createWorker('eng');
    const result = await worker.recognize(canvas);
    const extractedText = result?.data?.text || '';

    if (!extractedText.trim()) {
      throw new Error('No readable text detected in this receipt image.');
    }

    return parseReceiptTextToFields(extractedText);
  } finally {
    // Strictly wipe receipt traces from browser memory immediately
    if (worker) {
      try {
        await worker.terminate();
      } catch {}
    }
    if (canvas) {
      try {
        const ctx = canvas.getContext('2d');
        ctx?.clearRect(0, 0, canvas.width, canvas.height);
        canvas.width = 0;
        canvas.height = 0;
      } catch {}
    }
    if (tempUrl) {
      try {
        URL.revokeObjectURL(tempUrl);
      } catch {}
    }
  }
}
