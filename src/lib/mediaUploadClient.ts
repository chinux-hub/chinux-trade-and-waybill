// Shared client upload helper with direct Supabase Signed Upload fallback
// so 5s video clips (up to 15MB) never fail on serverless payload caps.

export async function uploadVerifiedMediaToCloud(file: File): Promise<string | null> {
  try {
    // 1. Request a direct signed upload URL so large images & 5s videos upload straight to Supabase Storage
    const sigRes = await fetch('/api/upload-image', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'get_signed_upload',
        filename: file.name,
        mimeType: file.type,
        size: file.size,
      }),
    });

    if (sigRes.ok) {
      const sigData = await sigRes.json();
      if (sigData?.signedUrl && sigData?.publicUrl) {
        const putRes = await fetch(sigData.signedUrl, {
          method: 'PUT',
          headers: {
            'Content-Type': sigData.contentType || file.type || 'application/octet-stream',
          },
          body: file,
        });
        if (putRes.ok) {
          return sigData.publicUrl as string;
        }
      }
    }
  } catch {}

  // 2. Fallback: direct FormData POST (works seamlessly for files <= 4.5MB)
  try {
    const formData = new FormData();
    formData.append('file', file);
    const res = await fetch('/api/upload-image', { method: 'POST', body: formData });
    const data = await res.json();
    if (res.ok && data?.publicUrl && typeof data.publicUrl === 'string') {
      return data.publicUrl as string;
    }
  } catch {}

  return null;
}
