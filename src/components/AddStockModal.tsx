'use client';

import React, { useState, useRef } from 'react';
import { Camera, Upload, X, CheckCircle, Sparkles, Video, AlertCircle } from 'lucide-react';
import { CatalogProduct, TraderProfile } from '@/types';
import { storage } from '@/lib/storage';
import { scanMediaFileClient } from '@/lib/mediaSecurity';
import { publishStorefrontToCloud } from '@/lib/storefrontSync';

interface AddStockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onProductAdded: (newProd: CatalogProduct, triggerBroadcast: boolean) => void;
}

export function AddStockModal({ isOpen, onClose, onProductAdded }: AddStockModalProps) {
  const [profile] = useState<TraderProfile>(storage.getProfile());
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const videoCameraInputRef = useRef<HTMLInputElement | null>(null);
  const uploadPromiseRef = useRef<Promise<string | null> | null>(null);
  const uploadedPublicUrlRef = useRef<string>('');
  const persistentLocalRef = useRef<string>('');

  // Form fields
  const [name, setName] = useState('');
  const [category, setCategory] = useState('Auto Spare Parts');
  const [wholesalePrice, setWholesalePrice] = useState('');
  const [retailPrice, setRetailPrice] = useState('');
  const [stockCount, setStockCount] = useState('');
  const [imageUrl, setImageUrl] = useState('');
  const [mediaType, setMediaType] = useState<'image' | 'video'>('image');
  const [immediateBroadcast, setImmediateBroadcast] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  const isOga = profile.activeRole === 'oga';
  const actor = isOga ? 'Oga Chinua' : 'Apprentice Chinedu';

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
      setErrorMsg(scan.reason || 'File blocked by security scan.');
      input.value = '';
      return;
    }

    const isVideo = scan.kind === 'video';
    setMediaType(isVideo ? 'video' : 'image');
    setErrorMsg('');

    // Show immediate preview without waiting on cloud upload
    persistentLocalRef.current = '';
    if (isVideo) {
      const localVideoPreview = URL.createObjectURL(file);
      setImageUrl(localVideoPreview);
      if (file.size <= 4.5 * 1024 * 1024) {
        const reader = new FileReader();
        reader.onload = (ev) => {
          if (typeof ev.target?.result === 'string') {
            persistentLocalRef.current = ev.target.result;
          }
        };
        reader.readAsDataURL(file);
      }
    } else {
      const reader = new FileReader();
      reader.onload = (event) => {
        if (typeof event.target?.result === 'string') {
          setImageUrl(event.target.result);
          persistentLocalRef.current = event.target.result;
        }
      };
      reader.readAsDataURL(file);
    }

    // Upload verified media silently in background for WhatsApp & Storefront sharing
    uploadedPublicUrlRef.current = '';
    const formData = new FormData();
    formData.append('file', file);
    uploadPromiseRef.current = fetch('/api/upload-image', { method: 'POST', body: formData })
      .then((res) => res.json())
      .then((data) => {
        if (data?.publicUrl && typeof data.publicUrl === 'string') {
          uploadedPublicUrlRef.current = data.publicUrl;
          setImageUrl(data.publicUrl);
          return data.publicUrl as string;
        }
        return null;
      })
      .catch((err) => {
        console.log('Cloud upload fallback:', err);
        return null;
      });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !wholesalePrice) {
      setErrorMsg('Please enter product name and wholesale price.');
      return;
    }

    const wPrice = parseFloat(wholesalePrice) || 0;
    const rPrice = parseFloat(retailPrice) || Math.round(wPrice * 1.25);
    const count = parseInt(stockCount) || 1;
    const isVideo = mediaType === 'video';
    const finalUrl = uploadedPublicUrlRef.current || persistentLocalRef.current || imageUrl || '';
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
      mediaType: mediaType,
      restockSubscribers: [],
      uploadedBy: actor,
      updatedAt: new Date().toISOString(),
    };

    storage.addProductToCatalog(newProd, actor);

    // If background cloud upload finishes after modal closes, patch the saved product & republish storefront
    if (!uploadedPublicUrlRef.current && uploadPromiseRef.current) {
      uploadPromiseRef.current.then((publicUrl) => {
        if (publicUrl) {
          storage.updateCatalogProduct({
            ...newProd,
            imageUrl: isVideo ? undefined : publicUrl,
            videoUrl: isVideo ? publicUrl : undefined,
          });
          publishStorefrontToCloud().catch(() => {});
        }
      });
    }

    onProductAdded(newProd, immediateBroadcast);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-fadeIn">
      <div className="bg-white dark:bg-navy-900 w-full max-w-lg rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[92vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-xl bg-emerald-100 dark:bg-emerald-950/60 text-emerald-600">
              <Camera className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">
                Upload New Stock Arrival
              </h2>
              <span className="text-[10px] text-slate-500">
                Pick from device gallery or snap camera • Logged by <strong className="text-emerald-600">{actor}</strong>
              </span>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-full hover:bg-slate-100 dark:hover:bg-navy-800 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="p-3 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 text-red-700 dark:text-red-300 text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4 text-xs">
          {/* Photo Upload Area */}
          <div>
            <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Product Photo or Short Video Clip (Max 5s Video • Device Gallery or Camera)
            </label>
            
            {/* Gallery input: allows picking files from device gallery or file system */}
            <input
              type="file"
              ref={galleryInputRef}
              accept="image/*,video/*"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Photo Camera input: strictly image/* so mobile launches Camera directly (never Gallery) */}
            <input
              type="file"
              ref={cameraInputRef}
              accept="image/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            {/* Video Camera input: strictly video/* so mobile launches Camcorder directly */}
            <input
              type="file"
              ref={videoCameraInputRef}
              accept="video/*"
              capture="environment"
              onChange={handleFileChange}
              className="hidden"
            />

            {imageUrl ? (
              <div className="relative rounded-2xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-navy-950 h-48 group">
                {mediaType === 'video' ? (
                  <video src={imageUrl} controls playsInline className="w-full h-full object-cover" />
                ) : (
                  <img src={imageUrl} alt="Uploaded preview" className="w-full h-full object-cover" />
                )}
                <div className="absolute top-2 left-2 pointer-events-none">
                  {mediaType === 'video' && (
                    <span className="px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[9px] font-black uppercase shadow">
                      🎥 Video Clip
                    </span>
                  )}
                </div>
                <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => galleryInputRef.current?.click()}
                    className="px-3 py-1.5 bg-white text-slate-900 font-bold rounded-xl text-xs shadow-md"
                  >
                    Choose from Gallery
                  </button>
                  <button
                    type="button"
                    onClick={() => cameraInputRef.current?.click()}
                    className="px-3 py-1.5 bg-emerald-600 text-white font-bold rounded-xl text-xs shadow-md"
                  >
                    Take Photo
                  </button>
                  <button
                    type="button"
                    onClick={() => setImageUrl('')}
                    className="px-3 py-1.5 bg-red-600 text-white font-bold rounded-xl text-xs shadow-md"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {/* Option 1: Live Camera Snapshot */}
                <div
                  onClick={() => cameraInputRef.current?.click()}
                  className="cursor-pointer border-2 border-dashed border-emerald-300 dark:border-emerald-800/80 rounded-2xl p-4 text-center bg-emerald-50/40 dark:bg-emerald-950/20 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 transition-colors flex flex-col items-center justify-center gap-1.5"
                >
                  <div className="p-2.5 bg-emerald-100 dark:bg-emerald-900/60 rounded-full text-emerald-600">
                    <Camera className="w-5 h-5" />
                  </div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                    Take Photo with Camera
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Opens camera shutter directly
                  </span>
                </div>

                {/* Option 2: Record 5s Video */}
                <div
                  onClick={() => videoCameraInputRef.current?.click()}
                  className="cursor-pointer border-2 border-dashed border-indigo-300 dark:border-indigo-800/80 rounded-2xl p-4 text-center bg-indigo-50/40 dark:bg-indigo-950/20 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors flex flex-col items-center justify-center gap-1.5"
                >
                  <div className="p-2.5 bg-indigo-100 dark:bg-indigo-900/60 rounded-full text-indigo-600">
                    <Video className="w-5 h-5" />
                  </div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                    Record 5s Video
                  </span>
                  <span className="text-[10px] text-slate-400">
                    Record short clip (max 5s)
                  </span>
                </div>

                {/* Option 3: Gallery / Device File Picker */}
                <div
                  onClick={() => galleryInputRef.current?.click()}
                  className="cursor-pointer border-2 border-dashed border-slate-300 dark:border-slate-700 rounded-2xl p-4 text-center bg-slate-50/50 dark:bg-navy-950/30 hover:bg-slate-100 dark:hover:bg-navy-900 transition-colors flex flex-col items-center justify-center gap-1.5"
                >
                  <div className="p-2.5 bg-slate-100 dark:bg-navy-800 rounded-full text-slate-600 dark:text-slate-300">
                    <Upload className="w-5 h-5" />
                  </div>
                  <span className="font-bold text-slate-800 dark:text-slate-200 block text-xs">
                    Choose from Gallery
                  </span>
                  <span className="text-[10px] text-slate-400">
                    JPG, PNG, WebP or max 5s clip
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Product Name & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Item / Product Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. Original Toyota Brake Pads (MK5)"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Market Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-medium"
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
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Wholesale Price (₦) *
              </label>
              <input
                type="number"
                required
                placeholder="Wholesale price (₦)"
                value={wholesalePrice}
                onChange={(e) => setWholesalePrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Retail / Single Unit Price (₦)
              </label>
              <input
                type="number"
                placeholder="Retail price (₦)"
                value={retailPrice}
                onChange={(e) => setRetailPrice(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Cartons in Stock *
              </label>
              <input
                type="number"
                required
                min="1"
                placeholder="Cartons in stock"
                value={stockCount}
                onChange={(e) => setStockCount(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl bg-slate-50 dark:bg-navy-950 border border-slate-200 dark:border-slate-800 text-slate-900 dark:text-white font-bold"
              />
            </div>
          </div>

          {/* Checkbox: Open WhatsApp broadcast after saving */}
          <div className="p-3 rounded-2xl bg-purple-50 dark:bg-purple-950/30 border border-purple-200 dark:border-purple-900/60 flex items-center justify-between">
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

          {/* Submit */}
          <div className="pt-2">
            <button
              type="submit"
              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-black text-xs rounded-2xl shadow-lg shadow-emerald-600/30 transition-all flex items-center justify-center gap-2"
            >
              <CheckCircle className="w-4 h-4" />
              <span>Save Arrival to Stock & Catalog</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
