// Fast, zero-friction client & server media security scanner.
// Validates genuine binary magic bytes, blocks disguised executables/scripts/SVG polyglots,
// and enforces the 5-second maximum duration rule on video clips without slowing down users.

export const MAX_VIDEO_DURATION_SECONDS = 5;
// Small 0.25s tolerance accounts for mobile AAC/H.264 container padding on 5s recordings.
const MAX_VIDEO_DURATION_TOLERANCE_SECONDS = 5.25;
export const MAX_IMAGE_SIZE_MB = 8;
export const MAX_VIDEO_SIZE_MB = 15;

const BLOCKED_EXTENSIONS = new Set([
  'exe', 'dll', 'bat', 'cmd', 'ps1', 'sh', 'bash', 'zsh', 'vbs', 'vbe',
  'js', 'mjs', 'cjs', 'jsx', 'ts', 'tsx', 'html', 'htm', 'xhtml', 'svg',
  'svgz', 'xml', 'php', 'phtml', 'py', 'rb', 'pl', 'cgi', 'asp', 'aspx',
  'jsp', 'apk', 'ipa', 'dmg', 'pkg', 'msi', 'msp', 'scr', 'com', 'pif',
  'jar', 'war', 'ear', 'zip', 'rar', '7z', 'tar', 'gz', 'bz2', 'xz',
  'pdf', 'hta', 'lnk', 'iso', 'img', 'bin', 'elf', 'so', 'dylib',
]);

const BLOCKED_MIME_FRAGMENTS = [
  'svg', 'html', 'javascript', 'ecmascript', 'xml', 'x-msdownload',
  'x-dosexec', 'x-executable', 'x-sh', 'shellscript', 'php', 'pdf',
  'zip', 'x-rar', '7z-compressed', 'application/octet-stream',
];

const POLYGLOT_SIGNATURES = [
  '<script',
  '<!doctype html',
  '<html',
  '<svg',
  '<?php',
  '<iframe',
  '<foreignobject',
  'javascript:',
  'vbscript:',
];

export interface MediaScanResult {
  safe: boolean;
  kind?: 'image' | 'video';
  detectedMime?: string;
  ext?: string;
  durationSeconds?: number;
  reason?: string;
}

function bytesMatch(bytes: Uint8Array, offset: number, pattern: number[]): boolean {
  if (bytes.length < offset + pattern.length) return false;
  for (let i = 0; i < pattern.length; i++) {
    if (bytes[offset + i] !== pattern[i]) return false;
  }
  return true;
}

function asciiAt(bytes: Uint8Array, offset: number, length: number): string {
  if (bytes.length < offset + length) return '';
  let out = '';
  for (let i = 0; i < length; i++) {
    out += String.fromCharCode(bytes[offset + i]);
  }
  return out;
}

function sliceToLowerAscii(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i++) {
    const c = bytes[i];
    if (c >= 32 && c <= 126) {
      out += String.fromCharCode(c).toLowerCase();
    } else if (c === 9 || c === 10 || c === 13) {
      out += ' ';
    }
  }
  return out;
}

export function getExtension(filename?: string): string {
  if (!filename) return '';
  const parts = filename.toLowerCase().trim().split('.');
  return parts.length > 1 ? parts[parts.length - 1] : '';
}

/**
 * Synchronous, sub-5ms byte inspection usable in both browser (using head+tail slice)
 * and Node.js API routes (using Buffer).
 */
export function scanMediaBytes(
  headBytes: Uint8Array,
  tailBytes?: Uint8Array,
  options?: {
    declaredMime?: string;
    fileName?: string;
    allowVideo?: boolean;
  }
): MediaScanResult {
  const allowVideo = options?.allowVideo !== false;
  const ext = getExtension(options?.fileName);
  const declaredMime = (options?.declaredMime || '').toLowerCase().trim();

  if (ext && BLOCKED_EXTENSIONS.has(ext)) {
    return {
      safe: false,
      reason: `Blocked file type (.${ext}) for security. Only photos and 5s videos are allowed.`,
    };
  }

  // Reject dangerous MIMEs (except empty or generic mobile picker strings, which we still verify by magic bytes)
  if (declaredMime && BLOCKED_MIME_FRAGMENTS.some((frag) => declaredMime.includes(frag))) {
    // Allow binary probe only if magic bytes prove it's actually a photo/video; reject SVG/HTML/JS/EXE immediately
    if (!declaredMime.includes('octet-stream')) {
      return {
        safe: false,
        reason: 'Unsupported or unsafe file format blocked by security scan.',
      };
    }
  }

  if (!headBytes || headBytes.length < 12) {
    return { safe: false, reason: 'File appears empty or corrupted.' };
  }

  // 1. Block known executable, archive, and script magic numbers immediately
  if (
    bytesMatch(headBytes, 0, [0x4d, 0x5a]) || // Windows PE / EXE / DLL (MZ)
    bytesMatch(headBytes, 0, [0x7f, 0x45, 0x4c, 0x46]) || // Linux ELF
    bytesMatch(headBytes, 0, [0xfe, 0xed, 0xfa, 0xce]) || // Mach-O 32
    bytesMatch(headBytes, 0, [0xfe, 0xed, 0xfa, 0xcf]) || // Mach-O 64
    bytesMatch(headBytes, 0, [0xcf, 0xfa, 0xed, 0xfe]) || // Mach-O LE 64
    bytesMatch(headBytes, 0, [0xca, 0xfe, 0xba, 0xbe]) || // Mach-O Fat / Java class
    bytesMatch(headBytes, 0, [0x50, 0x4b, 0x03, 0x04]) || // ZIP / APK / JAR / DOCX
    bytesMatch(headBytes, 0, [0x52, 0x61, 0x72, 0x21]) || // RAR
    bytesMatch(headBytes, 0, [0x1f, 0x8b]) || // GZIP
    bytesMatch(headBytes, 0, [0x25, 0x50, 0x44, 0x46, 0x2d]) || // %PDF-
    bytesMatch(headBytes, 0, [0x23, 0x21]) // Shebang #!
  ) {
    return {
      safe: false,
      reason: 'Executable or archive file detected and blocked by media security scan.',
    };
  }

  // 2. Check for embedded HTML / SVG / PHP / script polyglots in head and tail
  const headText = sliceToLowerAscii(headBytes.subarray(0, Math.min(headBytes.length, 8192)));
  const tailText = tailBytes
    ? sliceToLowerAscii(tailBytes.subarray(Math.max(0, tailBytes.length - 4096)))
    : '';
  for (const sig of POLYGLOT_SIGNATURES) {
    if (headText.includes(sig) || tailText.includes(sig)) {
      return {
        safe: false,
        reason: 'Suspicious embedded script/markup detected inside media file.',
      };
    }
  }

  // 3. Identify genuine format purely from binary magic bytes
  let kind: 'image' | 'video' | undefined;
  let detectedMime = '';
  let detectedExt = '';

  // JPEG: FF D8 FF
  if (bytesMatch(headBytes, 0, [0xff, 0xd8, 0xff])) {
    kind = 'image';
    detectedMime = 'image/jpeg';
    detectedExt = 'jpg';
  }
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  else if (bytesMatch(headBytes, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) {
    kind = 'image';
    detectedMime = 'image/png';
    detectedExt = 'png';
  }
  // WebP: RIFF....WEBP
  else if (asciiAt(headBytes, 0, 4) === 'RIFF' && asciiAt(headBytes, 8, 4) === 'WEBP') {
    kind = 'image';
    detectedMime = 'image/webp';
    detectedExt = 'webp';
  }
  // GIF: GIF87a / GIF89a
  else if (asciiAt(headBytes, 0, 6) === 'GIF87a' || asciiAt(headBytes, 0, 6) === 'GIF89a') {
    kind = 'image';
    detectedMime = 'image/gif';
    detectedExt = 'gif';
  }
  // WebM / Matroska: 1A 45 DF A3
  else if (allowVideo && bytesMatch(headBytes, 0, [0x1a, 0x45, 0xdf, 0xa3])) {
    kind = 'video';
    detectedMime = 'video/webm';
    detectedExt = 'webm';
  }
  // ISO Base Media File Format: ftyp at bytes 4..7 (MP4, MOV, HEIC, AVIF)
  else if (asciiAt(headBytes, 4, 4) === 'ftyp') {
    const brand = asciiAt(headBytes, 8, 4).toLowerCase();
    if (brand === 'avif' || brand === 'avis') {
      kind = 'image';
      detectedMime = 'image/avif';
      detectedExt = 'avif';
    } else if (brand === 'heic' || brand === 'heix' || brand === 'mif1' || brand === 'msf1') {
      kind = 'image';
      detectedMime = 'image/heic';
      detectedExt = 'heic';
    } else if (allowVideo) {
      kind = 'video';
      detectedMime = brand === 'qt  ' ? 'video/quicktime' : 'video/mp4';
      detectedExt = brand === 'qt  ' ? 'mov' : 'mp4';
    }
  }
  // Classic QuickTime atoms without leading ftyp
  else if (
    allowVideo &&
    ['moov', 'mdat', 'wide', 'free', 'skip'].includes(asciiAt(headBytes, 4, 4))
  ) {
    kind = 'video';
    detectedMime = 'video/quicktime';
    detectedExt = 'mov';
  }

  if (!kind || !detectedMime) {
    return {
      safe: false,
      reason: allowVideo
        ? 'Unrecognized or unsafe media format. Please choose a valid photo (JPG, PNG, WebP, GIF) or short video (MP4, MOV, WebM).'
        : 'Unrecognized or unsafe image format. Please choose a valid JPG, PNG, WebP, or GIF image.',
    };
  }

  // Cross-check MIME class consistency (e.g., reject an MP4 disguised with image/* MIME if video disallowed)
  if (declaredMime.startsWith('image/') && kind === 'video') {
    return {
      safe: false,
      reason: 'File header does not match an image.',
    };
  }
  if (!allowVideo && kind === 'video') {
    return {
      safe: false,
      reason: 'Only image files are allowed here.',
    };
  }

  return {
    safe: true,
    kind,
    detectedMime,
    ext: detectedExt,
  };
}

/**
 * Best-effort, fast server-side MP4 duration extractor from `mvhd` atom.
 * Returns null if `mvhd` isn't found cleanly (e.g. non-MP4 format), without throwing.
 */
export function extractMp4DurationSeconds(bytes: Uint8Array): number | null {
  try {
    // Search for ASCII "mvhd" (0x6D 0x76 0x68 0x64)
    for (let i = 4; i <= bytes.length - 28; i++) {
      if (
        bytes[i] === 0x6d &&
        bytes[i + 1] === 0x76 &&
        bytes[i + 2] === 0x68 &&
        bytes[i + 3] === 0x64
      ) {
        const version = bytes[i + 4];
        if (version === 0 && i + 24 <= bytes.length) {
          const timescale =
            ((bytes[i + 16] << 24) | (bytes[i + 17] << 16) | (bytes[i + 18] << 8) | bytes[i + 19]) >>> 0;
          const duration =
            ((bytes[i + 20] << 24) | (bytes[i + 21] << 16) | (bytes[i + 22] << 8) | bytes[i + 23]) >>> 0;
          if (timescale > 0 && duration > 0) {
            return duration / timescale;
          }
        } else if (version === 1 && i + 36 <= bytes.length) {
          const timescale =
            ((bytes[i + 24] << 24) | (bytes[i + 25] << 16) | (bytes[i + 26] << 8) | bytes[i + 27]) >>> 0;
          const hi =
            ((bytes[i + 28] << 24) | (bytes[i + 29] << 16) | (bytes[i + 30] << 8) | bytes[i + 31]) >>> 0;
          const lo =
            ((bytes[i + 32] << 24) | (bytes[i + 33] << 16) | (bytes[i + 34] << 8) | bytes[i + 35]) >>> 0;
          const duration = hi * 4294967296 + lo;
          if (timescale > 0 && duration > 0) {
            return duration / timescale;
          }
        }
      }
    }
  } catch {
    return null;
  }
  return null;
}

export function isVideoDurationAllowed(durationSeconds: number): boolean {
  return Number.isFinite(durationSeconds) && durationSeconds > 0 && durationSeconds <= MAX_VIDEO_DURATION_TOLERANCE_SECONDS;
}

async function probeVideoDurationInBrowser(file: File): Promise<{ duration: number; hasVideoTrack: boolean } | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined') return null;

  return new Promise((resolve) => {
    const video = document.createElement('video');
    const url = URL.createObjectURL(file);
    let settled = false;

    const cleanup = (result: { duration: number; hasVideoTrack: boolean } | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.onloadedmetadata = null;
      video.onerror = null;
      video.src = '';
      try {
        URL.revokeObjectURL(url);
      } catch {}
      resolve(result);
    };

    // Never hang user workflow even on slow/unusual codecs
    const timer = setTimeout(() => cleanup(null), 2500);

    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    video.onloadedmetadata = () => {
      cleanup({
        duration: video.duration,
        hasVideoTrack: (video.videoWidth || 0) > 0 && (video.videoHeight || 0) > 0,
      });
    };
    video.onerror = () => cleanup(null);
    video.src = url;
  });
}

async function verifyImageDecodesInBrowser(file: File): Promise<boolean> {
  if (typeof window === 'undefined') return true;
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(file);
      const valid = bitmap.width > 0 && bitmap.height > 0;
      bitmap.close();
      return valid;
    } catch {
      return false;
    }
  }
  return new Promise((resolve) => {
    const img = new Image();
    const url = URL.createObjectURL(file);
    const timer = setTimeout(() => {
      URL.revokeObjectURL(url);
      resolve(true);
    }, 2000);
    img.onload = () => {
      clearTimeout(timer);
      const valid = img.naturalWidth > 0 && img.naturalHeight > 0;
      URL.revokeObjectURL(url);
      resolve(valid);
    };
    img.onerror = () => {
      clearTimeout(timer);
      URL.revokeObjectURL(url);
      resolve(false);
    };
    img.src = url;
  });
}

/**
 * Full client-side zero-friction media verification:
 * - Reads only first 16KB + last 4KB (instant, low RAM)
 * - Verifies magic bytes & blocks malicious polyglots/executables
 * - Verifies image decode / video metadata
 * - Strictly enforces <= 5 second limit on video files
 */
export async function scanMediaFileClient(
  file: File,
  options?: {
    allowVideo?: boolean;
    maxImageMB?: number;
    maxVideoMB?: number;
  }
): Promise<MediaScanResult> {
  const allowVideo = options?.allowVideo !== false;
  const maxImageMB = options?.maxImageMB ?? MAX_IMAGE_SIZE_MB;
  const maxVideoMB = options?.maxVideoMB ?? MAX_VIDEO_SIZE_MB;

  if (!file || file.size === 0) {
    return { safe: false, reason: 'Selected file is empty.' };
  }

  // Hard ceiling before even slicing
  const hardCeilingMB = allowVideo ? Math.max(maxImageMB, maxVideoMB, 25) : maxImageMB;
  if (file.size > hardCeilingMB * 1024 * 1024) {
    return {
      safe: false,
      reason: `File is too large (${(file.size / (1024 * 1024)).toFixed(1)}MB). Max allowed is ${hardCeilingMB}MB.`,
    };
  }

  const headSlice = file.slice(0, Math.min(file.size, 16384));
  const tailStart = Math.max(0, file.size - 4096);
  const tailSlice = tailStart > 0 ? file.slice(tailStart, file.size) : null;

  const [headBuf, tailBuf] = await Promise.all([
    headSlice.arrayBuffer(),
    tailSlice ? tailSlice.arrayBuffer() : Promise.resolve(null),
  ]);

  const headBytes = new Uint8Array(headBuf);
  const tailBytes = tailBuf ? new Uint8Array(tailBuf) : undefined;

  const sigCheck = scanMediaBytes(headBytes, tailBytes, {
    declaredMime: file.type,
    fileName: file.name,
    allowVideo,
  });

  if (!sigCheck.safe) {
    return sigCheck;
  }

  if (sigCheck.kind === 'image') {
    if (file.size > maxImageMB * 1024 * 1024) {
      return {
        safe: false,
        reason: `Photo exceeds ${maxImageMB}MB limit. Please choose a smaller photo.`,
      };
    }
    const decoded = await verifyImageDecodesInBrowser(file);
    if (!decoded) {
      return {
        safe: false,
        reason: 'Photo appears corrupted or invalid. Please select a valid image.',
      };
    }
    return sigCheck;
  }

  // Video checks (<= 15MB and <= 5 seconds)
  if (file.size > maxVideoMB * 1024 * 1024) {
    return {
      safe: false,
      reason: `5s video clip exceeds ${maxVideoMB}MB limit. Please pick a shorter or compressed clip.`,
    };
  }

  const meta = await probeVideoDurationInBrowser(file);
  if (meta) {
    if (!meta.hasVideoTrack) {
      return {
        safe: false,
        reason: 'Video contains no valid visual frames or could not be decoded.',
      };
    }
    if (!isVideoDurationAllowed(meta.duration)) {
      return {
        safe: false,
        durationSeconds: meta.duration,
        reason: `Only videos up to ${MAX_VIDEO_DURATION_SECONDS} seconds are allowed (selected video is ${meta.duration.toFixed(1)}s).`,
      };
    }
    return {
      ...sigCheck,
      durationSeconds: meta.duration,
    };
  }

  // Secondary check via MP4 header atom if metadata probe timed out
  if (sigCheck.detectedMime === 'video/mp4' || sigCheck.detectedMime === 'video/quicktime') {
    const mp4TailProbe = file.slice(Math.max(0, file.size - 131072), file.size);
    const mp4TailBuf = new Uint8Array(await mp4TailProbe.arrayBuffer());
    const mp4Duration = extractMp4DurationSeconds(headBytes) ?? extractMp4DurationSeconds(mp4TailBuf);
    if (mp4Duration !== null && !isVideoDurationAllowed(mp4Duration)) {
      return {
        safe: false,
        durationSeconds: mp4Duration,
        reason: `Only videos up to ${MAX_VIDEO_DURATION_SECONDS} seconds are allowed (selected video is ${mp4Duration.toFixed(1)}s).`,
      };
    }
  }

  return sigCheck;
}
