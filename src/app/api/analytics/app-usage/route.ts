import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import { normalizeAppSection, pushMemoryAppSectionEvent } from '@/lib/appUsageServer';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`app_usage:${ip}`, 90, 60_000);
    if (!rate.allowed) {
      return NextResponse.json({ ok: false, error: 'Rate limited' }, { status: 429 });
    }

    const body = await req.json();
    const section = normalizeAppSection(typeof body?.section === 'string' ? body.section : '/dashboard');
    const durationSeconds = Math.min(3600, Math.max(1, Math.round(Number(body?.durationSeconds || 0))));
    const visitorId = String(body?.visitorId || ip || 'anon').slice(0, 64);
    const createdAt = new Date().toISOString();

    pushMemoryAppSectionEvent({
      section,
      visitorId,
      durationSeconds,
      createdAt,
    });

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from('app_section_events').insert({
          section,
          visitor_id: visitorId,
          duration_seconds: durationSeconds,
          created_at: createdAt,
        });
      } catch {
        // Fallback cleanly if table isn't created yet
      }
    }

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    return NextResponse.json({ ok: false, error: err?.message || 'Track failed' }, { status: 500 });
  }
}
