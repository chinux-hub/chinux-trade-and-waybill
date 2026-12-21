import crypto from 'crypto';
import { getSupabaseAdmin } from './supabaseAdmin';

export interface ShortLinkPayload {
  shop?: string;
  phone?: string;
  product?: string;
  title?: string;
  price?: string;
  cat?: string;
  img?: string;
  video?: string;
}

const memoryShortLinks = new Map<string, ShortLinkPayload>();

function generateDeterministicCode(payload: ShortLinkPayload): string {
  const canonical = JSON.stringify({
    s: payload.shop || '',
    p: payload.phone || '',
    id: payload.product || '',
    t: payload.title || '',
    pr: payload.price || '',
    c: payload.cat || '',
    i: payload.img || '',
    v: payload.video || '',
  });
  return crypto.createHash('sha256').update(canonical).digest('base64url').slice(0, 7);
}

export async function createShortLink(payload: ShortLinkPayload): Promise<string> {
  const clean: ShortLinkPayload = {
    shop: payload.shop ? String(payload.shop).slice(0, 120) : undefined,
    phone: payload.phone ? String(payload.phone).slice(0, 30) : undefined,
    product: payload.product ? String(payload.product).slice(0, 80) : undefined,
    title: payload.title ? String(payload.title).slice(0, 120) : undefined,
    price: payload.price ? String(payload.price).slice(0, 40) : undefined,
    cat: payload.cat ? String(payload.cat).slice(0, 60) : undefined,
    img:
      payload.img && /^https?:\/\//i.test(payload.img)
        ? String(payload.img).slice(0, 1000)
        : undefined,
    video:
      payload.video && /^https?:\/\//i.test(payload.video)
        ? String(payload.video).slice(0, 1000)
        : undefined,
  };

  const code = generateDeterministicCode(clean);
  memoryShortLinks.set(code, clean);

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      await supabaseAdmin.from('short_links').upsert(
        {
          code,
          shop: clean.shop || '',
          phone: clean.phone || '',
          product_id: clean.product || '',
          title: clean.title || '',
          price: clean.price || '',
          category: clean.cat || '',
          img: clean.img || '',
          video: clean.video || '',
          created_at: new Date().toISOString(),
        },
        { onConflict: 'code' }
      );
    } catch {}
  }

  return code;
}

export async function resolveShortLink(code: string): Promise<ShortLinkPayload | null> {
  const cleanCode = (code || '').trim();
  if (!cleanCode) return null;

  const mem = memoryShortLinks.get(cleanCode);
  if (mem) return mem;

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const { data } = await supabaseAdmin
        .from('short_links')
        .select('*')
        .eq('code', cleanCode)
        .maybeSingle();

      if (data) {
        const resolved: ShortLinkPayload = {
          shop: data.shop || undefined,
          phone: data.phone || undefined,
          product: data.product_id || undefined,
          title: data.title || undefined,
          price: data.price || undefined,
          cat: data.category || undefined,
          img: data.img || undefined,
          video: data.video || undefined,
        };
        memoryShortLinks.set(cleanCode, resolved);
        return resolved;
      }
    } catch {}
  }

  return null;
}
