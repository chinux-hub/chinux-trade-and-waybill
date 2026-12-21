// Keeps every trader's shared storefront link permanently active and ensures
// product images & videos are uploaded to durable public URLs (or compact fallbacks)
// so any buyer with the link can always view the full storefront and images.

import type { CatalogProduct, TraderProfile } from '@/types';

const PROFILE_STORAGE_KEY = 'chinux_profile';
const CATALOG_STORAGE_KEY = 'chinux_catalog';

let syncTimer: ReturnType<typeof setTimeout> | null = null;
let activeSyncPromise: Promise<boolean> | null = null;

export function buildStorefrontShareUrl(
  origin?: string | null,
  profile?: { businessName?: string | null; phone?: string | null }
): string {
  const params = new URLSearchParams();
  const businessName = profile?.businessName?.trim();
  const phone = profile?.phone?.trim();
  if (businessName) params.set('shop', businessName);
  if (phone) params.set('phone', phone);
  const qs = params.toString();
  const cleanOrigin = origin ? origin.replace(/\/+$/, '') : '';
  return `${cleanOrigin}/store${qs ? `?${qs}` : ''}`;
}

export async function createEncapsulatedStorefrontUrl(
  origin: string,
  profile?: { businessName?: string | null; phone?: string | null }
): Promise<string> {
  const fallback = buildStorefrontShareUrl(origin, profile);
  try {
    const res = await fetch('/api/s', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        shop: profile?.businessName?.trim() || undefined,
        phone: profile?.phone?.trim() || undefined,
      }),
    });
    const data = await res.json();
    if (res.ok && data?.shortPath) {
      return `${origin.replace(/\/+$/, '')}${data.shortPath}`;
    }
  } catch {}
  return fallback;
}

async function compressDataImageThumbnail(dataUrl: string, maxDim = 480): Promise<string> {
  if (typeof document === 'undefined' || typeof Image === 'undefined') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    const timer = setTimeout(() => resolve(dataUrl), 1500);
    img.onload = () => {
      clearTimeout(timer);
      try {
        const scale = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, h);
        const compressed = canvas.toDataURL('image/jpeg', 0.72);
        resolve(compressed.length <= 60_000 ? compressed : canvas.toDataURL('image/jpeg', 0.5));
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(dataUrl);
    };
    img.src = dataUrl;
  });
}

async function uploadDataUriToPublicCloud(dataUrl: string, filenameHint: string): Promise<string | null> {
  try {
    const res = await fetch('/api/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ base64: dataUrl, filename: filenameHint }),
    });
    if (!res.ok) return null;
    const data = await res.json();
    if (data?.publicUrl && typeof data.publicUrl === 'string') {
      return data.publicUrl;
    }
  } catch {}
  return null;
}

/**
 * Ensures any local data:image product photos / brand logos are uploaded to public cloud URLs
 * (or compressed into compact <60KB thumbnails if offline) and publishes the full live storefront
 * to `/api/store/data` so anyone opening the link always sees the active shop and images.
 */
export async function publishStorefrontToCloud(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    try {
      const rawProfile = localStorage.getItem(PROFILE_STORAGE_KEY);
      if (!rawProfile) return false;
      const profile: TraderProfile = JSON.parse(rawProfile);
      if (!profile.businessName && !profile.phone) return false;

      const rawCatalog = localStorage.getItem(CATALOG_STORAGE_KEY);
      const catalog: CatalogProduct[] = rawCatalog ? JSON.parse(rawCatalog) : [];

      let catalogChanged = false;
      const syncedCatalog: CatalogProduct[] = [];

      for (const prod of Array.isArray(catalog) ? catalog : []) {
        let updated = { ...prod };

        if (updated.imageUrl && updated.imageUrl.startsWith('data:image/')) {
          const uploadedUrl = await uploadDataUriToPublicCloud(updated.imageUrl, updated.id || 'item');
          if (uploadedUrl) {
            updated.imageUrl = uploadedUrl;
            catalogChanged = true;
          } else if (updated.imageUrl.length > 62_000) {
            const compact = await compressDataImageThumbnail(updated.imageUrl, 480);
            if (compact.length < updated.imageUrl.length) {
              updated.imageUrl = compact;
              catalogChanged = true;
            }
          }
        }

        if (updated.videoUrl && updated.videoUrl.startsWith('data:video/')) {
          const uploadedVideoUrl = await uploadDataUriToPublicCloud(updated.videoUrl, `${updated.id || 'clip'}.mp4`);
          if (uploadedVideoUrl) {
            updated.videoUrl = uploadedVideoUrl;
            catalogChanged = true;
          }
        }

        syncedCatalog.push(updated);
      }

      if (catalogChanged) {
        try {
          localStorage.setItem(CATALOG_STORAGE_KEY, JSON.stringify(syncedCatalog));
        } catch {}
      }

      let logoUrl = profile.brandLogoUrl || '';
      if (logoUrl.startsWith('data:image/')) {
        const uploadedLogo = await uploadDataUriToPublicCloud(logoUrl, 'brand_logo');
        if (uploadedLogo) {
          logoUrl = uploadedLogo;
          try {
            localStorage.setItem(
              PROFILE_STORAGE_KEY,
              JSON.stringify({ ...profile, brandLogoUrl: uploadedLogo })
            );
          } catch {}
        } else if (logoUrl.length > 180_000) {
          logoUrl = await compressDataImageThumbnail(logoUrl, 320);
        }
      }

      const res = await fetch('/api/store/data', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          businessName: profile.businessName,
          phone: profile.phone,
          marketHub: profile.marketLocation,
          storefrontTheme: profile.storefrontTheme || 'dark',
          brandLogoUrl: logoUrl,
          catalog: syncedCatalog,
        }),
      });

      return res.ok;
    } catch {
      return false;
    } finally {
      activeSyncPromise = null;
    }
  })();

  return activeSyncPromise;
}

export function scheduleStorefrontSync(delayMs = 500): void {
  if (typeof window === 'undefined') return;
  if (syncTimer) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    publishStorefrontToCloud().catch(() => {});
  }, delayMs);
}
