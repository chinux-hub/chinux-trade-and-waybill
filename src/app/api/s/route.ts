import { NextRequest, NextResponse } from 'next/server';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { createShortLink } from '@/lib/shortLinksServer';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`short_link:${ip}`, 60, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
    }

    const body = await req.json();
    const code = await createShortLink({
      shop: body?.shop,
      phone: body?.phone,
      product: body?.product,
      title: body?.title,
      price: body?.price,
      cat: body?.cat,
      img: body?.img,
      video: body?.video,
    });

    return NextResponse.json({
      success: true,
      code,
      shortPath: `/s/${code}`,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to shorten link' },
      { status: 500 }
    );
  }
}
