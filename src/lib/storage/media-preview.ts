export type PreviewFetchResult =
  | { ok: true; src: string }
  | { ok: false; reason: "missing" | "forbidden" | "error" };

/**
 * Resolves a displayable image src from a public delivery path or authenticated
 * presigned URL endpoint (`/api/admin/media/[id]/url`).
 */
export async function resolveMediaSrc(
  params: { previewUrl?: string | null; publicUrl?: string | null },
  fetchImpl: typeof fetch = fetch
): Promise<PreviewFetchResult> {
  if (params.publicUrl) {
    return { ok: true, src: params.publicUrl };
  }
  if (!params.previewUrl) {
    return { ok: false, reason: "missing" };
  }
  try {
    const res = await fetchImpl(params.previewUrl, { cache: "no-store" });
    if (res.status === 401 || res.status === 403) {
      return { ok: false, reason: "forbidden" };
    }
    if (!res.ok) {
      return { ok: false, reason: "error" };
    }
    const data = (await res.json()) as { ok?: boolean; signedUrl?: string };
    if (!data?.ok || typeof data.signedUrl !== "string" || !data.signedUrl) {
      return { ok: false, reason: "error" };
    }
    return { ok: true, src: data.signedUrl };
  } catch {
    return { ok: false, reason: "error" };
  }
}
