import { NextRequest, NextResponse } from 'next/server';
import { getSupabaseAdmin } from '@/lib/supabaseAdmin';
import { checkRateLimit, getClientIp } from '@/lib/rateLimit';
import {
  extractMp4DurationSeconds,
  isVideoDurationAllowed,
  MAX_VIDEO_DURATION_SECONDS,
  MAX_VIDEO_SIZE_MB,
  scanMediaBytes,
} from '@/lib/mediaSecurity';

export async function POST(req: NextRequest) {
  try {
    const ip = getClientIp(req);
    const rate = checkRateLimit(`upload_img:${ip}`, 20, 60_000);
    if (!rate.allowed) {
      return NextResponse.json(
        { error: 'Upload rate limit reached. Please wait a minute before uploading more media.' },
        { status: 429, headers: { 'Retry-After': String(rate.retryAfterSeconds) } }
      );
    }

    const supabaseAdmin = getSupabaseAdmin();
    if (!supabaseAdmin) {
      return NextResponse.json({ error: 'Supabase storage is not configured' }, { status: 500 });
    }

    const contentType = req.headers.get('content-type') || '';

    // Handle JSON payload with base64 data
    if (contentType.includes('application/json')) {
      const { base64, filename } = await req.json();
      if (!base64 || typeof base64 !== 'string') {
        return NextResponse.json({ error: 'No media data provided' }, { status: 400 });
      }

      const matches = base64.match(/^data:([A-Za-z0-9.+/-]+)(?:;[^,]*)?;base64,(.+)$/);
      let buffer: Buffer;
      let declaredMime = '';

      if (matches && matches.length === 3) {
        declaredMime = matches[1];
        buffer = Buffer.from(matches[2], 'base64');
      } else {
        buffer = Buffer.from(base64, 'base64');
      }

      const scan = scanMediaBytes(buffer, buffer, {
        declaredMime,
        fileName: typeof filename === 'string' ? filename : undefined,
        allowVideo: true,
      });

      if (!scan.safe || !scan.detectedMime || !scan.ext) {
        return NextResponse.json(
          { error: scan.reason || 'File rejected by media security scan.' },
          { status: 400 }
        );
      }

      const maxBytes = scan.kind === 'video' ? MAX_VIDEO_SIZE_MB * 1024 * 1024 : 10 * 1024 * 1024;
      if (buffer.length > maxBytes) {
        return NextResponse.json(
          {
            error:
              scan.kind === 'video'
                ? `Video exceeds maximum size of ${MAX_VIDEO_SIZE_MB}MB`
                : 'Image exceeds maximum size of 10MB',
          },
          { status: 413 }
        );
      }

      if (scan.kind === 'video' && (scan.detectedMime === 'video/mp4' || scan.detectedMime === 'video/quicktime')) {
        const dur = extractMp4DurationSeconds(buffer);
        if (dur !== null && !isVideoDurationAllowed(dur)) {
          return NextResponse.json(
            {
              error: `Only videos up to ${MAX_VIDEO_DURATION_SECONDS} seconds are allowed (${dur.toFixed(1)}s detected).`,
            },
            { status: 400 }
          );
        }
      }

      const cleanSafeFilename = (filename || 'product')
        .replace(/[^a-zA-Z0-9_-]/g, '_')
        .slice(0, 40);
      const cleanName = `prod_${cleanSafeFilename}_${Date.now()}.${scan.ext}`;

      const { error } = await supabaseAdmin.storage
        .from('product-photos')
        .upload(cleanName, buffer, {
          contentType: scan.detectedMime,
          upsert: true,
        });

      if (error) {
        console.error('Supabase storage upload error:', error);
        return NextResponse.json({ error: error.message }, { status: 500 });
      }

      const { data: pubData } = supabaseAdmin.storage.from('product-photos').getPublicUrl(cleanName);

      return NextResponse.json({
        success: true,
        publicUrl: pubData.publicUrl,
        path: cleanName,
        mediaType: scan.kind,
      });
    }

    // Handle multipart form data
    const formData = await req.formData();
    const file = formData.get('file') as File | null;
    if (!file) {
      return NextResponse.json({ error: 'No file found in request' }, { status: 400 });
    }

    if (file.size > MAX_VIDEO_SIZE_MB * 1024 * 1024) {
      return NextResponse.json(
        { error: `Media exceeds maximum size of ${MAX_VIDEO_SIZE_MB}MB` },
        { status: 413 }
      );
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const scan = scanMediaBytes(buffer, buffer, {
      declaredMime: file.type,
      fileName: file.name,
      allowVideo: true,
    });

    if (!scan.safe || !scan.detectedMime || !scan.ext) {
      return NextResponse.json(
        { error: scan.reason || 'File rejected by media security scan.' },
        { status: 400 }
      );
    }

    if (scan.kind === 'image' && buffer.length > 10 * 1024 * 1024) {
      return NextResponse.json({ error: 'Image exceeds maximum size of 10MB' }, { status: 413 });
    }

    if (scan.kind === 'video' && (scan.detectedMime === 'video/mp4' || scan.detectedMime === 'video/quicktime')) {
      const dur = extractMp4DurationSeconds(buffer);
      if (dur !== null && !isVideoDurationAllowed(dur)) {
        return NextResponse.json(
          {
            error: `Only videos up to ${MAX_VIDEO_DURATION_SECONDS} seconds are allowed (${dur.toFixed(1)}s detected).`,
          },
          { status: 400 }
        );
      }
    }

    const cleanName = `prod_${Date.now()}_${Math.floor(Math.random() * 10000)}.${scan.ext}`;

    const { error } = await supabaseAdmin.storage
      .from('product-photos')
      .upload(cleanName, buffer, {
        contentType: scan.detectedMime,
        upsert: true,
      });

    if (error) {
      console.error('Supabase storage upload error:', error);
      return NextResponse.json({ error: error.message }, { status: 500 });
    }

    const { data: pubData } = supabaseAdmin.storage.from('product-photos').getPublicUrl(cleanName);

    return NextResponse.json({
      success: true,
      publicUrl: pubData.publicUrl,
      path: cleanName,
      mediaType: scan.kind,
    });
  } catch (err: any) {
    console.error('Upload API handler exception:', err);
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 });
  }
}
