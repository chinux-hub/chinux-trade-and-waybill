import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { isAdminRequestAuthenticated } from '@/lib/adminSession';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  addMemoryFeedback,
  memoryFeedbacks,
  resolveMemoryFeedback,
} from '@/lib/feedbackServer';
import { FeedbackItem } from '@/types';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  if (!isAdminRequestAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const supabaseAdmin = getSupabaseAdmin();
  if (supabaseAdmin) {
    try {
      const { data, error } = await supabaseAdmin
        .from('feedbacks')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);

      if (!error && Array.isArray(data)) {
        const mapped: FeedbackItem[] = data.map((row: any) => ({
          id: row.id,
          timestamp: row.created_at || new Date().toISOString(),
          userName: row.user_name || 'Trader',
          userPhone: row.user_phone || '',
          userRole: row.user_role || 'trader',
          rating: Number(row.rating || 5),
          category: row.category || 'general',
          message: row.message || '',
          status: row.status === 'resolved' ? 'resolved' : 'open',
          adminResponse: row.admin_response || undefined,
        }));
        return NextResponse.json({ success: true, feedbacks: mapped });
      }
    } catch {
      // Fallback to memory
    }
  }

  return NextResponse.json({ success: true, feedbacks: memoryFeedbacks });
}

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`feedback_post:${ip}`, 10, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many feedback submissions. Please wait a minute.' },
        { status: 429 }
      );
    }

    const body = await req.json();
    const message = typeof body?.message === 'string' ? body.message.trim().slice(0, 1500) : '';
    if (!message) {
      return NextResponse.json({ success: false, error: 'Feedback message is required.' }, { status: 400 });
    }

    const item: FeedbackItem = {
      id: typeof body?.id === 'string' && body.id ? body.id.slice(0, 64) : 'fb-' + Date.now(),
      timestamp: new Date().toISOString(),
      userName: String(body?.userName || 'Anonymous Trader').slice(0, 100),
      userPhone: String(body?.userPhone || '').slice(0, 30),
      userRole:
        body?.userRole === 'buyer' || body?.userRole === 'driver' ? body.userRole : 'trader',
      rating: Math.min(5, Math.max(1, Number(body?.rating || 5))),
      category:
        body?.category === 'driver_dispute' ||
        body?.category === 'feature_request' ||
        body?.category === 'bug'
          ? body.category
          : 'general',
      message,
      status: 'open',
    };

    addMemoryFeedback(item);

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        await supabaseAdmin.from('feedbacks').insert({
          id: item.id,
          user_name: item.userName,
          user_phone: item.userPhone,
          user_role: item.userRole,
          rating: item.rating,
          category: item.category,
          message: item.message,
          status: item.status,
          created_at: item.timestamp,
        });
      } catch {
        // Non-blocking fallback if table hasn't been migrated yet
      }
    }

    return NextResponse.json({ success: true, feedback: item });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed' }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  if (!isAdminRequestAuthenticated(req)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const body = await req.json();
    const id = typeof body?.id === 'string' ? body.id.trim() : '';
    const adminResponse = typeof body?.adminResponse === 'string' ? body.adminResponse.trim().slice(0, 1000) : '';
    if (!id) {
      return NextResponse.json({ success: false, error: 'Feedback id required' }, { status: 400 });
    }

    resolveMemoryFeedback(id, adminResponse);

    const supabaseAdmin = getSupabaseAdmin();
    if (supabaseAdmin) {
      try {
        await supabaseAdmin
          .from('feedbacks')
          .update({
            status: 'resolved',
            admin_response: adminResponse,
          })
          .eq('id', id);
      } catch {}
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Update failed' }, { status: 500 });
  }
}
