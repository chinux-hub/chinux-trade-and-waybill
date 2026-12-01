import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';

export const dynamic = 'force-dynamic';

/**
 * Lightweight database health-check and keep-alive endpoint.
 * Triggered daily via Vercel Cron (vercel.json) so Supabase Free tier
 * maintains regular activity and does not auto-pause.
 */
export async function GET() {
  const supabaseAdmin = getSupabaseAdmin();
  if (!supabaseAdmin) {
    return NextResponse.json({
      ok: true,
      supabase: 'unconfigured',
      timestamp: new Date().toISOString(),
    });
  }

  try {
    const { error } = await supabaseAdmin.from('profiles').select('id').limit(1);
    if (error) {
      return NextResponse.json(
        {
          ok: false,
          supabase: 'unreachable_or_paused',
          message: error.message,
          timestamp: new Date().toISOString(),
        },
        { status: 503 }
      );
    }

    return NextResponse.json({
      ok: true,
      supabase: 'active',
      timestamp: new Date().toISOString(),
    });
  } catch (err: any) {
    return NextResponse.json(
      {
        ok: false,
        supabase: 'error',
        message: err?.message || 'Ping failed',
        timestamp: new Date().toISOString(),
      },
      { status: 500 }
    );
  }
}
