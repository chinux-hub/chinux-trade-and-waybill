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

async function ensureBucketReady(
  supabaseAdmin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  bucket: string
) {
  try {
    await supabaseAdmin.storage.updateBucket(bucket, {
      public: true,
      fileSizeLimit: 20 * 1024 * 1024,
    });
  } catch {
    try {
      await supabaseAdmin.storage.createBucket(bucket, {
        public: true,
        fileSizeLimit: 20 * 1024 * 1024,
      });
    } catch {}
  }
}

async function uploadToPublicBucket(
  supabaseAdmin: NonNullable<ReturnType<typeof getSupabaseAdmin>>,
  cleanName: string,
  buffer: Buffer,
  contentType: string
): Promise<{ publicUrl?: string; error?: string }> {
  const buckets = ['product-photos', 'product-media'];

  for (const bucket of buckets) {
    let { error } = await supabaseAdmin.storage.from(bucket).upload(cleanName, buffer, {
      contentType,
      upsert: true,
    });

    if (error) {
      await ensureBucketReady(supabaseAdmin, bucket);
      const retry = await supabaseAdmin.storage.from(bucket).upload(cleanName, buffer, {
        contentType,
        upsert: true,
      });
      error = retry.error;
    }

    if (!error) {
      const { data: pubData } = supabaseAdmin.storage.from(bucket).getPublicUrl(cleanName);
      return { publicUrl: pubData.publicUrl };
    }
  }

  return { error: 'Cloud storage rejected the upload.' };
}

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

    // Handle JSON payload (either signed-upload handshake OR base64 data)
    if (contentType.includes('application/json')) {
      const payload = await req.json();

      // Signed direct-to-Supabase upload URL for larger 5s videos / photos
      if (payload?.action === 'get_signed_upload') {
        const mime = String(payload?.mimeType || '').toLowerCase().trim();
        const size = Number(payload?.size || 0);
        const origName = String(payload?.filename || 'media');

        const mimeToExt: Record<string, { ext: string; kind: 'image' | 'video' }> = {
          'image/jpeg': { ext: 'jpg', kind: 'image' },
          'image/jpg': { ext: 'jpg', kind: 'image' },
          'image/png': { ext: 'png', kind: 'image' },
          'image/webp': { ext: 'webp', kind: 'image' },
          'image/gif': { ext: 'gif', kind: 'image' },
          'image/heic': { ext: 'heic', kind: 'image' },
          'video/mp4': { ext: 'mp4', kind: 'video' },
          'video/quicktime': { ext: 'mov', kind: 'video' },
          'video/webm': { ext: 'webm', kind: 'video' },
        };

        const resolved = mimeToExt[mime];
        if (!resolved) {
          return NextResponse.json({ error: 'Unsupported media format for signed upload.' }, { status: 400 });
        }
        if (size <= 0 || size > MAX_VIDEO_SIZE_MB * 1024 * 1024) {
          return NextResponse.json({ error: `Media exceeds ${MAX_VIDEO_SIZE_MB}MB limit.` }, { status: 413 });
        }

        const safeBase = origName.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 32) || 'media';
        const cleanName = `prod_${safeBase}_${Date.now()}.${resolved.ext}`;

        for (const bucket of ['product-photos', 'product-media']) {
          await ensureBucketReady(supabaseAdmin, bucket);
          const { data: signedData, error: sigErr } = await supabaseAdmin.storage
            .from(bucket)
            .createSignedUploadUrl(cleanName);
          if (!sigErr && signedData?.signedUrl) {
            const { data: pubData } = supabaseAdmin.storage.from(bucket).getPublicUrl(cleanName);
            return NextResponse.json({
              success: true,
              signedUrl: signedData.signedUrl,
              publicUrl: pubData.publicUrl,
              contentType: mime,
              mediaType: resolved.kind,
            });
          }
        }

        return NextResponse.json({ error: 'Signed upload unavailable' }, { status: 500 });
      }

      const { base64, filename } = payload;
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

      const uploaded = await uploadToPublicBucket(supabaseAdmin, cleanName, buffer, scan.detectedMime);
      if (!uploaded.publicUrl) {
        return NextResponse.json({ error: uploaded.error || 'Storage upload failed' }, { status: 500 });
      }

      return NextResponse.json({
        success: true,
        publicUrl: uploaded.publicUrl,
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
    const uploaded = await uploadToPublicBucket(supabaseAdmin, cleanName, buffer, scan.detectedMime);
    if (!uploaded.publicUrl) {
      return NextResponse.json({ error: uploaded.error || 'Storage upload failed' }, { status: 500 });
    }

    return NextResponse.json({
      success: true,
      publicUrl: uploaded.publicUrl,
      path: cleanName,
      mediaType: scan.kind,
    });
  } catch (err: any) {
    console.error('Upload API handler exception:', err);
    return NextResponse.json({ error: err.message || 'Internal server error' }, { status: 500 });
  }
}
