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

// Secondary short-lived fallback if Supabase is paused/offline
const storeRegistry = new Map<string, StoreData>();

function normalizeKey(str?: string | null): string {
  if (!str) return '';
  return str.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function sanitizeSafeMediaUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:')) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 1000);
    }
  } catch {
    return '';
  }
  return '';
}

function sanitizeCatalog(rawCatalog: unknown): any[] {
  if (!Array.isArray(rawCatalog)) return [];
  // Cap catalog snapshot size to 100 items and strip giant/unsafe URIs so DB & edge cache stay safe & fast
  return rawCatalog.slice(0, 100).map((item: any) => {
    const img = sanitizeSafeMediaUrl(item?.imageUrl);
    const vid = sanitizeSafeMediaUrl(item?.videoUrl);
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

    const phoneKey = normalizeKey(phone);
    const shopKey = normalizeKey(shop);

    if (!phoneKey && !shopKey) {
      return NextResponse.json({ success: false, message: 'No shop identifier provided', catalog: [] });
    }

    let store: StoreData | null = null;
    const supabaseAdmin = getSupabaseAdmin();

    // 1. Primary source: Shared Supabase storefronts table (scales across all serverless instances)
    if (supabaseAdmin) {
      try {
        const keys = [phoneKey, shopKey].filter(Boolean);
        const { data } = await supabaseAdmin
          .from('storefronts')
          .select('*')
          .in('store_key', keys)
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
      } catch (dbErr) {
        // Fallback cleanly if Supabase is paused
      }
    }

    // 2. Fallback: Server memory cache (same instance)
    if (!store) {
      store =
        (phoneKey ? storeRegistry.get(phoneKey) : null) ||
        (shopKey ? storeRegistry.get(shopKey) : null) ||
        null;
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
            // Serve spikes of concurrent storefront visitors from Vercel Edge Cache
            'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60',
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
    const rate = checkRateLimit(`store_post:${ip}`, 20, 60_000);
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

    const phoneKey = normalizeKey(phone);
    const shopKey = normalizeKey(businessName);
    const cleanCatalog = sanitizeCatalog(catalog);
    const safeLogo =
      typeof brandLogoUrl === 'string' &&
      (sanitizeSafeMediaUrl(brandLogoUrl) !== '' ||
        (/^data:image\/(jpeg|jpg|png|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(brandLogoUrl) &&
          brandLogoUrl.length <= 200_000))
        ? brandLogoUrl
        : '';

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

    if (phoneKey) storeRegistry.set(phoneKey, storeEntry);
    if (shopKey) storeRegistry.set(shopKey, storeEntry);

    const supabaseAdmin = getSupabaseAdmin();
    let cloudPersisted = false;

    if (supabaseAdmin) {
      const keys = Array.from(new Set([phoneKey, shopKey].filter(Boolean)));
      for (const key of keys) {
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
