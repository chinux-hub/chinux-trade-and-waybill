import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';

interface StoreData {
  businessName: string;
  phone: string;
  marketHub?: string;
  storefrontTheme?: string;
  brandLogoUrl?: string;
  catalog: any[];
  updatedAt: string;
}

// Secondary in-memory fallback if Supabase is paused/offline
const storeRegistry = new Map<string, StoreData>();

function normalizeKey(str?: string | null): string {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function getPhoneLookupKeys(phone?: string | null): string[] {
  if (!phone) return [];
  const digits = phone.replace(/\D/g, '');
  if (!digits) return [];
  const keys = new Set<string>([digits]);
  if (digits.length >= 10) {
    const last10 = digits.slice(-10);
    keys.add(last10);
    keys.add(`0${last10}`);
    keys.add(`234${last10}`);
  }
  return Array.from(keys);
}

function sanitizeSafeMediaUrl(url: unknown, maxDataLength = 85_000): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (
    /^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(trimmed) &&
    trimmed.length <= maxDataLength
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1200);
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeSafeVideoUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (
    /^data:video\/(mp4|quicktime|webm)(?:;[^,]*)?;base64,[A-Za-z0-9+/=]+$/.test(trimmed) &&
    trimmed.length <= 450_000
  ) {
    return trimmed;
  }
  if (trimmed.startsWith('data:') || trimmed.startsWith('blob:')) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1200);
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeCatalog(rawCatalog: unknown): any[] {
  if (!Array.isArray(rawCatalog)) return [];
  // Cap catalog snapshot size to 100 items and strip unsafe/oversized URIs while keeping cloud video & compact fallbacks
  return rawCatalog.slice(0, 100).map((item: any) => {
    const img = sanitizeSafeMediaUrl(item?.imageUrl, 65_000);
    const vid = sanitizeSafeVideoUrl(item?.videoUrl);
    return {
      id: String(item?.id || ''),
      name: String(item?.name || 'Wholesale Stock').slice(0, 120),
      category: String(item?.category || 'Wholesale Stock').slice(0, 60),
      wholesalePrice: Number(item?.wholesalePrice || 0),
      retailPrice: Number(item?.retailPrice || 0),
      stockCount: Number(item?.stockCount ?? 1),
      isAvailable: item?.isAvailable !== false,
      imageUrl: img,
      videoUrl: vid,
      mediaType: vid ? 'video' : 'image',
    };
  });
}

export async function GET(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`store_get:${ip}`, 120, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many requests', catalog: [] },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const { searchParams } = new URL(request.url);
    const phone = searchParams.get('phone');
    const shop = searchParams.get('shop');

    const phoneKeys = getPhoneLookupKeys(phone);
    const shopKey = normalizeKey(shop);
    const allKeys = Array.from(new Set([...phoneKeys, shopKey].filter(Boolean)));

    if (allKeys.length === 0) {
      return NextResponse.json({ success: false, message: 'No shop identifier provided', catalog: [] });
    }

    let store: StoreData | null = null;
    const supabaseAdmin = getSupabaseAdmin();

    // 1. Primary source: Shared Supabase storefronts table (scales across all serverless instances)
    if (supabaseAdmin) {
      try {
        const { data } = await supabaseAdmin
          .from('storefronts')
          .select('*')
          .in('store_key', allKeys)
          .order('updated_at', { ascending: false })
          .limit(1)
          .maybeSingle();

        if (data) {
          store = {
            businessName: data.business_name || shop || '',
            phone: data.phone || phone || '',
            marketHub: data.market_hub,
            storefrontTheme: data.storefront_theme || 'dark',
            brandLogoUrl: data.brand_logo_url || '',
            catalog: Array.isArray(data.catalog_snapshot) ? data.catalog_snapshot : [],
            updatedAt: data.updated_at || new Date().toISOString(),
          };
        }
      } catch {
        // Fallback cleanly if storefronts table or connection fails
      }

      // 1b. Secondary DB fallback: read catalog_snapshot from public.profiles if storefronts row missing
      if (!store) {
        try {
          let profQuery = supabaseAdmin
            .from('profiles')
            .select('business_name, phone, market_location, storefront_theme, brand_logo_url, catalog_snapshot, updated_at');

          if (phone) {
            profQuery = profQuery.eq('phone', phone.trim());
          } else if (shop) {
            profQuery = profQuery.ilike('business_name', shop.trim());
          }

          const { data: profData } = await profQuery.limit(1).maybeSingle();
          if (profData) {
            store = {
              businessName: profData.business_name || shop || '',
              phone: profData.phone || phone || '',
              marketHub: profData.market_location || 'Onitsha Main Market',
              storefrontTheme: profData.storefront_theme || 'dark',
              brandLogoUrl: profData.brand_logo_url || '',
              catalog: Array.isArray(profData.catalog_snapshot) ? profData.catalog_snapshot : [],
              updatedAt: profData.updated_at || new Date().toISOString(),
            };
          }
        } catch {
          // Ignore non-fatal fallback errors
        }
      }
    }

    // 2. Fallback: Server memory cache (same instance)
    if (!store) {
      for (const k of allKeys) {
        const hit = storeRegistry.get(k);
        if (hit) {
          store = hit;
          break;
        }
      }
    }

    if (store) {
      return NextResponse.json(
        {
          success: true,
          businessName: store.businessName,
          phone: store.phone,
          marketHub: store.marketHub,
          catalog: store.catalog,
          storefrontTheme: store.storefrontTheme || 'dark',
          brandLogoUrl: store.brandLogoUrl || '',
          updatedAt: store.updatedAt,
        },
        {
          headers: {
            // Keep edge cache super fresh (5s) so newly added items & photos appear almost immediately for buyers
            'Cache-Control': 'public, max-age=0, s-maxage=5, stale-while-revalidate=15',
          },
        }
      );
    }

    return NextResponse.json({
      success: false,
      message: 'Store not found in public registry',
      catalog: [],
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch store data', catalog: [] },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const ip = getClientIp(request);
    const rate = checkRateLimit(`store_post:${ip}`, 30, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many storefront updates. Please wait a minute.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const body = await request.json();
    const { businessName, phone, marketHub, catalog, storefrontTheme, brandLogoUrl } = body;

    if (!businessName && !phone) {
      return NextResponse.json(
        { success: false, error: 'Business name or phone is required' },
        { status: 400 }
      );
    }

    const phoneKeys = getPhoneLookupKeys(phone);
    const shopKey = normalizeKey(businessName);
    const allKeys = Array.from(new Set([...phoneKeys, shopKey].filter(Boolean)));
    const cleanCatalog = sanitizeCatalog(catalog);
    const safeLogo = sanitizeSafeMediaUrl(brandLogoUrl, 200_000);

    const allowedThemes = ['dark', 'light', 'emerald_luxury', 'pink'];
    const storeEntry: StoreData = {
      businessName: String(businessName || 'Wholesale Store').slice(0, 120),
      phone: String(phone || '').slice(0, 30),
      marketHub: String(marketHub || 'Onitsha Main Market').slice(0, 120),
      catalog: cleanCatalog,
      storefrontTheme: allowedThemes.includes(storefrontTheme) ? storefrontTheme : 'dark',
      brandLogoUrl: safeLogo,
      updatedAt: new Date().toISOString(),
    };

    for (const key of allKeys) {
      storeRegistry.set(key, storeEntry);
    }

    const supabaseAdmin = getSupabaseAdmin();
    let cloudPersisted = false;

    if (supabaseAdmin) {
      for (const key of allKeys) {
        try {
          const { error } = await supabaseAdmin.from('storefronts').upsert(
            {
              store_key: key,
              business_name: storeEntry.businessName,
              phone: storeEntry.phone,
              market_hub: storeEntry.marketHub,
              storefront_theme: storeEntry.storefrontTheme,
              brand_logo_url: storeEntry.brandLogoUrl,
              catalog_snapshot: storeEntry.catalog,
              updated_at: storeEntry.updatedAt,
            },
            { onConflict: 'store_key' }
          );
          if (!error) cloudPersisted = true;
        } catch {
          // Non-blocking fallback
        }
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Storefront published successfully',
      itemCount: storeEntry.catalog.length,
      cloudPersisted,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save store data' },
      { status: 500 }
    );
  }
}
