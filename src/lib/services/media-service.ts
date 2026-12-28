import "server-only";
import { toSafeMediaResponse, type MediaAssetRowLike } from "@/lib/storage/media-delivery";
import type { ResolvedMediaItem, ServiceContext } from "./types";
import { resolveSupabase, throwNormalizedDbError } from "./service-utils";

const MEDIA_SELECT =
  "id, name, object_key, kind, mime, size_bytes, category, status, is_public, product_id, collection_id, sort_order";

function mapMediaRow(row: MediaAssetRowLike & Record<string, unknown>): ResolvedMediaItem {
  const safe = toSafeMediaResponse(row);
  return {
    id: String(safe.id),
    name: String(safe.name ?? ""),
    kind: String(safe.kind ?? "image"),
    mime: String(safe.mime ?? ""),
    sizeBytes: Number(safe.size_bytes ?? 0),
    category: String(safe.category ?? "gallery"),
    mediaRole: typeof row.media_role === "string" ? row.media_role : "gallery",
    altText: typeof row.alt_text === "string" ? row.alt_text : "",
    status: String(safe.status ?? "pending"),
    isPublic: Boolean(safe.is_public),
    productId: typeof row.product_id === "string" ? row.product_id : null,
    collectionId: typeof row.collection_id === "string" ? row.collection_id : null,
    sortOrder: Number(row.sort_order ?? 0),
    previewUrl: safe.previewUrl,
    publicUrl: safe.publicUrl,
  };
}

export function buildPublicMediaPath(mediaId: string): string {
  return `/api/media/public/${mediaId}`;
}

export function buildAdminPreviewPath(mediaId: string): string {
  return `/api/admin/media/${mediaId}/url`;
}

export async function resolveMediaByIds(
  ids: string[],
  ctx?: ServiceContext
): Promise<Map<string, ResolvedMediaItem>> {
  const uniqueIds = [...new Set(ids.filter((id) => typeof id === "string" && id.trim().length > 0))];
  const map = new Map<string, ResolvedMediaItem>();
  if (!uniqueIds.length) return map;

  const supabase = await resolveSupabase(ctx);
  if (!supabase) return map;

  const { data, error } = await supabase
    .from("media_assets")
    .select(MEDIA_SELECT)
    .in("id", uniqueIds)
    .neq("status", "deleted");

  if (error) {
    throwNormalizedDbError(error, "Failed to resolve media records.");
  }

  for (const row of (data ?? []) as (MediaAssetRowLike & Record<string, unknown>)[]) {
    map.set(row.id, mapMediaRow(row));
  }
  return map;
}

export async function getPublicMediaForProduct(
  productId: string,
  ctx?: ServiceContext
): Promise<ResolvedMediaItem[]> {
  if (!productId) return [];
  const supabase = await resolveSupabase(ctx);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("media_assets")
    .select(MEDIA_SELECT)
    .eq("product_id", productId)
    .eq("status", "active")
    .eq("is_public", true)
    .order("sort_order", { ascending: true });

  if (error) {
    throwNormalizedDbError(error, "Failed to load product media.");
  }

  return ((data ?? []) as (MediaAssetRowLike & Record<string, unknown>)[])
    .map(mapMediaRow)
    .filter((item) => item.publicUrl !== null);
}

export async function getAdminMediaById(
  mediaId: string,
  ctx?: ServiceContext
): Promise<ResolvedMediaItem | null> {
  if (!mediaId) return null;
  const supabase = await resolveSupabase(ctx);
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("media_assets")
    .select(MEDIA_SELECT)
    .eq("id", mediaId)
    .neq("status", "deleted")
    .maybeSingle();

  if (error) {
    throwNormalizedDbError(error, "Failed to load media asset.");
  }
  if (!data) return null;
  return mapMediaRow(data as MediaAssetRowLike & Record<string, unknown>);
}
