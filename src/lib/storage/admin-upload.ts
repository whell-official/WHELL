export interface UploadedMediaAsset {
  id: string;
  name: string;
  object_key: string;
  previewUrl?: string | null;
  publicUrl?: string | null;
  kind: "image" | "glb" | "video" | "document";
  mime: string;
  size_bytes: number;
  category: string;
  status: "pending" | "active" | "deleted";
  is_public: boolean;
  product_id?: string | null;
  created_at: string;
}

export interface UploadToR2Params {
  file: File;
  mime: string;
  scope: string;
  productId?: string;
  collectionId?: string;
}

export type UploadToR2Result =
  | { ok: true; asset: UploadedMediaAsset }
  | { ok: false; error: string; code?: string; status?: number };

/**
 * Shared browser-to-R2 presigned upload + server confirmation helper.
 * Used by both MediaLibrary and Studio3D.
 */
export async function uploadMediaToR2(params: UploadToR2Params): Promise<UploadToR2Result> {
  try {
    const initRes = await fetch("/api/admin/media/upload-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        filename: params.file.name,
        mime: params.mime,
        sizeBytes: params.file.size,
        scope: params.scope,
        ...(params.productId ? { productId: params.productId } : {}),
        ...(params.collectionId ? { collectionId: params.collectionId } : {}),
      }),
    });
    const initData = await initRes.json().catch(() => null);
    if (!initRes.ok || !initData?.ok) {
      return {
        ok: false,
        error: initData?.error || `Upload authorization failed for ${params.file.name}.`,
        code: initData?.code,
        status: initRes.status,
      };
    }

    const putRes = await fetch(initData.uploadUrl, {
      method: "PUT",
      headers: initData.requiredHeaders || { "Content-Type": params.mime },
      body: params.file,
    });
    if (!putRes.ok) {
      return {
        ok: false,
        error: `Direct upload to R2 failed for ${params.file.name} (${putRes.status}).`,
        status: putRes.status,
      };
    }

    const confirmRes = await fetch("/api/admin/media/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mediaId: initData.mediaId }),
    });
    const confirmData = await confirmRes.json().catch(() => null);
    if (!confirmRes.ok || !confirmData?.ok || !confirmData.asset) {
      return {
        ok: false,
        error: confirmData?.error || `Upload confirmation failed for ${params.file.name}.`,
        code: confirmData?.code,
        status: confirmRes.status,
      };
    }

    return { ok: true, asset: confirmData.asset as UploadedMediaAsset };
  } catch {
    return {
      ok: false,
      error: `Network error uploading ${params.file.name}.`,
    };
  }
}

export async function associateMediaWithProduct(params: {
  mediaId: string;
  productId: string | null;
  isPublic?: boolean;
}): Promise<UploadToR2Result> {
  try {
    const res = await fetch(`/api/admin/media/${encodeURIComponent(params.mediaId)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        productId: params.productId,
        ...(typeof params.isPublic === "boolean" ? { isPublic: params.isPublic } : {}),
      }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok || !data.asset) {
      return {
        ok: false,
        error: data?.error || "Failed to associate media with product.",
        code: data?.code,
        status: res.status,
      };
    }
    return { ok: true, asset: data.asset as UploadedMediaAsset };
  } catch {
    return {
      ok: false,
      error: "Network error associating media with product.",
    };
  }
}
