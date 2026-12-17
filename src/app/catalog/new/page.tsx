'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  CheckCircle,
  Sparkles,
  Upload,
  Video,
  X,
} from 'lucide-react';
import { CatalogProduct, TraderProfile } from '@/types';
import { storage } from '@/lib/storage';
import { scanMediaFileClient } from '@/lib/mediaSecurity';
import { publishStorefrontToCloud } from '@/lib/storefrontSync';

export default function NewCatalogStockPage() {
  const router = useRouter();
  const [profile] = useState<TraderProfile>(() => storage.getProfile());

  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const photoCameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoCameraInputRef = useRef<HTMLInputElement | null>(null);

  const uploadPromiseRef = useRef<Promise<string | null> | null>(null);
  const uploadedPublicUrlRef = useRef<string>('');

  const [name, setName] = useState('');
  const [category, setCategory] = useState('Auto Spare Parts');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [stockCount, setStockCount] = useState('1');
  const [mediaPreviewUrl, setMediaPreviewUrl] = useState('');
  const [persistentLocalUrl, setPersistentLocalUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [immediateBroadcast, setImmediateBroadcast] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const isOga = profile.activeRole === 'oga';
  const actor = isOga ? profile.ownerName || 'Oga' : 'Apprentice';

  const categories = [
    'Auto Spare Parts',
    'Solar & Power',
    'Industrial Haulage',
    'Building Materials',
    'Electronics & Appliances',
    'Clothing & Textiles',
    'Cosmetics & Hair',
  ];

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const input = e.target;
    const file = input.files?.[0];
    if (!file) return;

    const scan = await scanMediaFileClient(file, { allowVideo: true });
    if (!scan.safe || !scan.kind) {
      setErrorMsg(scan.reason || 'File blocked by media security scan.');
      input.value = '';
      return;
    }

    const isVideo = scan.kind === 'video';
    setMediaType(isVideo ? 'video' : 'image');
    setErrorMsg('');
    uploadedPublicUrlRef.current = '';
    setPersistentLocalUrl('');

    // Instant preview without stalling
    if (isVideo) {
      const localObjUrl = URL.createObjectURL(file);
      setMediaPreviewUrl(localObjUrl);
      // Persist compact 5s clip as DataURL fallback so local /catalog never loses the video across page navigation
      if (file.size <= 4.5 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === 'string') {
            setPersistentLocalUrl(ev.target.result);
          }
        };
        reader.readAsDataURL(file);
      }
    } else {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (typeof event.target?.result === 'string') {
          setMediaPreviewUrl(event.target.result);
          setPersistentLocalUrl(event.target.result);
        }
      };
      reader.readAsDataURL(file);
    }

    // Background cloud upload for public WhatsApp & Storefront sharing
    setIsUploadingMedia(true);
    const formData = new FormData();
    formData.append('file', file);
    uploadPromiseRef.current = fetch('/api/upload-image', { method: 'POST', body: formData })
      .then((res) => res.json())
      .then((data) => {
        if (data?.publicUrl && typeof data.publicUrl === 'string') {
          uploadedPublicUrlRef.current = data.publicUrl;
          setMediaPreviewUrl(data.publicUrl);
          return data.publicUrl as string;
        }
        return null;
      })
      .catch(() => null)
      .finally(() => {
        setIsUploadingMedia(false);
      });
  };

  const handleClearMedia = () => {
    setMediaPreviewUrl('');
    setPersistentLocalUrl('');
    uploadedPublicUrlRef.current = '';
    uploadPromiseRef.current = null;
    if (galleryInputRef.current) galleryInputRef.current.value = '';
    if (photoCameraInputRef.current) photoCameraInputRef.current.value = '';
    if (videoCameraInputRef.current) videoCameraInputRef.current.value = '';
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !wholesalePrice) {
      setErrorMsg('Please enter product name and wholesale price.');
      return;
    }

    let finalUrl = uploadedPublicUrlRef.current;
    // Wait briefly if a video or image cloud upload is still finishing so /catalog & /store get the permanent URL right away
    if (!finalUrl && uploadPromiseRef.current) {
      finalUrl = (await uploadPromiseRef.current) || '';
    }
    if (!finalUrl) {
      finalUrl = persistentLocalUrl || mediaPreviewUrl || '';
    }

    const wPrice = parseFloat(wholesalePrice) || 0;
    const rPrice = parseFloat(retailPrice) || Math.round(wPrice * 1.25);
    const count = parseInt(stockCount, 10) || 1;
    const isVideo = mediaType === 'video';
    const prodId = 'prod-' + Date.now();

    const newProd: CatalogProduct = {
      id: prodId,
      name: name.trim(),
      category,
      wholesalePrice: wPrice,
      retailPrice: rPrice,
      stockCount: count,
      isAvailable: count > 0,
      imageUrl: isVideo ? undefined : (finalUrl || undefined),
      videoUrl: isVideo ? (finalUrl || undefined) : undefined,
      mediaType,
      restockSubscribers: [],
      uploadedBy: actor,
      updatedAt: new Date().toISOString(),
    };

    storage.addProductToCatalog(newProd, actor);
    publishStorefrontToCloud().catch(() => {});

    if (immediateBroadcast) {
      router.push(`/catalog?broadcast=${encodeURIComponent(prodId)}`);
    } else {
      router.push('/catalog');
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-16 animate-fadeIn">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-2xl bg-emerald-100 dark:bg-emerald-950/70 text-emerald-600 dark:text-emerald-400">
            <Camera className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-black text-slate-900 dark:text-white">
              Upload New Stock Arrival
            </h1>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Snap directly with your camera, record a 5s video clip, or upload from gallery • Logged by{' '}
              <strong className="text-emerald-600 dark:text-emerald-400">{actor}</strong>
            </p>
          </div>
        </div>

        <Link
          href="/catalog"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-100 dark:bg-navy-900 border border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-700 dark:text-slate-200 hover:border-emerald-500 self-start sm:self-auto"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to Catalog</span>
        </Link>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-2xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center gap-2 font-semibold">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="p-5 sm:p-7 rounded-3xl bg-white dark:bg-navy-900 border border-slate-200 dark:border-slate-800 shadow-lg space-y-5 text-xs"
      >
        {/* Media Upload & Direct Camera Inputs */}
        <div className="space-y-2.5">
          <label className="block font-bold text-slate-800 dark:text-slate-200 text-sm">
            Product Photo or 5-Second Video Clip
          </label>

          {/* 1. Gallery picker: strictly NO capture attribute */}
          <input
            type="file"
            ref={galleryInputRef}
            accept="image/*,video/*"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* 2. Photo Camera input: strictly image/* + capture so mobile opens Camera directly (never Gallery) */}
          <input
            type="file"
            ref={photoCameraInputRef}
            accept="image/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* 3. Video Camera input: strictly video/* + capture so mobile opens Video Camera directly */}
          <input
            type="file"
            ref={videoCameraInputRef}
            accept="video/*"
            capture="environment"
            onChange={handleFileChange}
            className="hidden"
          />

          {mediaPreviewUrl ? (
            <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-black h-64 sm:h-72">
              {mediaType === 'video' ? (
                <video
                  src={mediaPreviewUrl}
                  controls
                  autoPlay
                  loop
                  muted
                  playsInline
                  className="w-full h-full object-contain bg-black"
                />
              ) : (
                <img src={mediaPreviewUrl} alt="Uploaded preview" className="w-full h-full object-contain bg-black" />
              )}

              <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none">
                {mediaType === 'video' && (
                  <span className="px-2.5 py-1 rounded-full bg-indigo-600 text-white text-[10px] font-black uppercase shadow">
                    🎥 5s Video Clip
                  </span>
                )}
                {isUploadingMedia && (
                  <span className="px-2.5 py-1 rounded-full bg-amber-500 text-slate-950 text-[10px] font-black shadow animate-pulse">
                    Uploading to Storefront...
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={handleClearMedia}
                className="absolute top-3 right-3 px-3 py-1.5 rounded-xl bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow flex items-center gap-1"
              >
                <X className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              {/* Snap Live Photo */}
              <button
                type="button"
                onClick={() => photoCameraInputRef.current?.click()}
                className="border-2 border-dashed border-emerald-400 dark:border-emerald-700 rounded-2xl p-4 text-center bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors flex flex-col items-center justify-center gap-1.5"
              >
                <div className="p-2.5 bg-emerald-100 dark:bg-emerald-900/60 rounded-full text-emerald-600">
                  <Camera className="w-5 h-5" />
                </div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Take Photo with Camera
                </span>
                <span className="text-[10px] text-slate-400">
                  Opens camera directly
                </span>
              </button>

              {/* Record 5s Video */}
              <button
                type="button"
                onClick={() => videoCameraInputRef.current?.click()}
                className="border-2 border-dashed border-indigo-400 dark:border-indigo-700 rounded-2xl p-4 text-center bg-indigo-50/40 dark:bg-indigo-950/20 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors flex flex-col items-center justify-center gap-1.5"
              >
                <div className="p-2.5 bg-indigo-100 dark:bg-indigo-900/60 rounded-full text-indigo-600">
                  <Video className="w-5 h-5" />
                </div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Record 5s Video
                </span>
                <span className="text-[10px] text-slate-400">
                  Opens video camera (max 5s)
                </span>
              </button>

              {/* Pick from Gallery */}
              <button
                type="button"
                onClick={() => galleryInputRef.current?.click()}
                className="border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-4 text-center bg-slate-50/50 dark:bg-navy-950/30 hover:bg-slate-100 dark:hover:bg-navy-900 transition-colors flex flex-col items-center justify-center gap-1.5"
              >
                <div className="p-2.5 bg-slate-100 dark:bg-navy-800 rounded-full text-slate-600 dark:text-slate-300">
                  <Upload className="w-5 h-5" />
                </div>
                <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                  Choose from Gallery
                </span>
                <span className="text-[10px] text-slate-400">
                  Photos or max 5s video clips
                </span>
              </button>
            </div>
          )}
        </div>

        {/* Product Name & Category */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Item / Product Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. Original Toyota Brake Pads (MK5)"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Market Category
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
            >
              {categories.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Pricing & Carton Count */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Wholesale Price (₦) *
            </label>
            <input
              type="number"
              required
              placeholder="Wholesale price (₦)"
              value={wholesalePrice}
              onChange={(e) => setWholesalePrice(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Retail / Single Unit Price (₦)
            </label>
            <input
              type="number"
              placeholder="Retail price (₦)"
              value={retailPrice}
              onChange={(e) => setRetailPrice(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
          </div>

          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Cartons in Stock *
            </label>
            <input
              type="number"
              required
              min="1"
              placeholder="Cartons in stock"
              value={stockCount}
              onChange={(e) => setStockCount(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
            />
          </div>
        </div>

        {/* Immediate Broadcast Option */}
        <div className="p-3.5 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/60 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-purple-600" />
            <span className="font-bold text-slate-800 dark:text-slate-200 text-xs">
              Immediately Broadcast Arrival to WhatsApp
            </span>
          </div>
          <input
            type="checkbox"
            checked={immediateBroadcast}
            onChange={(e) => setImmediateBroadcast(e.target.checked)}
            className="w-4 h-4 accent-purple-600 rounded cursor-pointer"
          />
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2">
          <Link
            href="/catalog"
            className="sm:w-1/3 py-3.5 bg-slate-100 dark:bg-navy-950 hover:bg-slate-200 dark:hover:bg-navy-800 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-2xl flex items-center justify-center transition-all"
          >
            Cancel
          </Link>
          <button
            type="submit"
            disabled={isUploadingMedia}
            className="sm:w-2/3 py-3.5 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-2xl shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2 disabled:opacity-60"
          >
            <CheckCircle className="w-4 h-4" />
            <span>{isUploadingMedia ? 'Finishing Media Upload...' : 'Save Arrival to Stock & Catalog'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
