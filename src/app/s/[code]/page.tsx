import type { Metadata } from 'next';
import dynamic from 'next/dynamic';
import { Suspense } from 'react';
import { resolveShortLink } from '@/lib/shortLinksServer';

const CustomerStorefrontContent = dynamic(
  () => import('@/components/CustomerStorefrontContent'),
  {
    ssr: false,
    loading: () => (
      <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 text-slate-400 text-xs">
        <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center mb-3 animate-pulse">
          <span className="font-black text-emerald-400 text-lg">CX</span>
        </div>
        <span>Loading Wholesale Storefront...</span>
      </div>
    ),
  }
);

type Props = {
  params: { code: string };
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const link = await resolveShortLink(params.code);
  const origin = process.env.NEXT_PUBLIC_APP_URL || 'https://chinux-tradebill.vercel.app';

  const isProduct = Boolean(link?.product || link?.title || link?.img);
  const ogImageUrl = isProduct
    ? link?.img && link.img.startsWith('http')
      ? link.img
      : `${origin}/api/og?title=${encodeURIComponent(link?.title || 'Wholesale Product')}&price=${encodeURIComponent(
          link?.price || ''
        )}`
    : `${origin}/chinux-logo.png`;

  const pageTitle = isProduct
    ? `${link?.title || 'Wholesale Product'}${link?.price ? ` • ${link.price}` : ''}`
    : `${link?.shop || 'Chinux TradeBill'} | Wholesale Digital Storefront`;

  const pageDescription = isProduct
    ? `${link?.price ? `Wholesale Price: ${link.price} / carton. ` : ''}Order directly from ${
        link?.shop || 'Chinux Wholesale Store'
      } with 4-digit pickup PIN security.`
    : 'Browse verified wholesale products, carton prices, and track nationwide waybill cargo on Chinux.';

  return {
    title: pageTitle,
    description: pageDescription,
    openGraph: {
      title: pageTitle,
      description: pageDescription,
      images: [
        {
          url: ogImageUrl,
          width: 1200,
          height: 630,
          alt: link?.title || link?.shop || 'Chinux TradeBill',
        },
      ],
    },
    twitter: {
      card: isProduct ? 'summary_large_image' : 'summary',
      title: pageTitle,
      description: pageDescription,
      images: [ogImageUrl],
    },
  };
}

export default async function ShortStoreLinkPage({ params }: Props) {
  const resolved = await resolveShortLink(params.code);

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-slate-950 flex flex-col items-center justify-center p-4 text-slate-400 text-xs">
          <div className="w-12 h-12 rounded-2xl bg-emerald-600/20 border border-emerald-500/30 flex items-center justify-center mb-3 animate-pulse">
            <span className="font-black text-emerald-400 text-lg">CX</span>
          </div>
          <span>Opening Wholesale Storefront...</span>
        </div>
      }
    >
      <CustomerStorefrontContent initialQuery={resolved || undefined} />
    </Suspense>
  );
}
