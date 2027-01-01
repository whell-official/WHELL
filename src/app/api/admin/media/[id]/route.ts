import { NextRequest, NextResponse } from "next/server";
import { DeleteObjectCommand } from "@aws-sdk/client-s3";
import {
  checkMemoryRateLimit,
  isSameOriginJsonRequest,
  jsonError,
  recordMediaAudit,
  requireMediaActor,
} from "@/lib/auth/admin-api";
import { normalizeError } from "@/lib/errors/app-error";
import { getR2Client } from "@/lib/storage/r2-client";
import { isValidR2ObjectKey } from "@/lib/storage/object-keys";
import { isPrivateOnlyCategory, toSafeMediaResponse } from "@/lib/storage/media-delivery";
import { CACHE_TAGS, revalidatePublicCatalog } from "@/lib/cache/public-cache";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginJsonRequest(req)) {
    return jsonError("Request origin not allowed.", 403, "FORBIDDEN_ORIGIN");
  }

  const auth = await requireMediaActor({ allowStaffRead: false });
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkMemoryRateLimit(`delete:${actor.userId}:${ip}`, 20, 60_000)) {
    return jsonError("Too many deletion requests. Please wait a minute.", 429, "RATE_LIMITED");
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return jsonError("Invalid media ID.", 400, "INVALID_ID");
  }

  const r2 = getR2Client();
  if (!r2) {
    return jsonError("Object storage is not configured.", 503, "STORAGE_NOT_CONFIGURED");
  }

  const { data: asset, error: fetchError } = await actor.supabase
    .from("media_assets")
    .select("id, name, object_key, status")
    .eq("id", id)
    .maybeSingle();

  if (fetchError) {
    const normalized = normalizeError(fetchError, "database", "Could not load media record.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
  if (!asset || asset.status === "deleted") {
    return jsonError("Media asset not found.", 404, "NOT_FOUND");
  }
  if (!isValidR2ObjectKey(asset.object_key)) {
    return jsonError("Asset object key is outside permitted namespace.", 403, "FORBIDDEN_KEY");
  }

  try {
    await r2.client.send(
      new DeleteObjectCommand({
        Bucket: r2.config.bucketName,
        Key: asset.object_key,
      })
    );
  } catch (err) {
    const normalized = normalizeError(err, "storage", "Failed to delete object from storage.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  const { error: updateError } = await actor.supabase
    .from("media_assets")
    .update({ status: "deleted", is_public: false })
    .eq("id", asset.id);

  if (updateError) {
    const normalized = normalizeError(updateError, "database", "Object deleted from storage, but metadata update failed.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  await recordMediaAudit(actor, "MEDIA_DELETED", asset.object_key, {
    mediaId: asset.id,
    name: asset.name,
  });

  return NextResponse.json({ ok: true, id: asset.id });
}

export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  if (!isSameOriginJsonRequest(req)) {
    return jsonError("Request origin not allowed.", 403, "FORBIDDEN_ORIGIN");
  }
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return jsonError("Expected application/json body.", 415, "UNSUPPORTED_MEDIA_TYPE");
  }

  const auth = await requireMediaActor({ allowStaffRead: false });
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkMemoryRateLimit(`patch-media:${actor.userId}:${ip}`, 30, 60_000)) {
    return jsonError("Too many update requests. Please wait a minute.", 429, "RATE_LIMITED");
  }

  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return jsonError("Invalid media ID.", 400, "INVALID_ID");
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return jsonError("Invalid JSON payload.", 400, "INVALID_JSON");
  }

  const { data: asset, error: fetchError } = await actor.supabase
    .from("media_assets")
    .select("id, name, object_key, url, kind, mime, size_bytes, category, status, is_public, product_id, collection_id, created_at, updated_at")
    .eq("id", id)
    .maybeSingle();

  if (fetchError) {
    const normalized = normalizeError(fetchError, "database", "Could not load media record.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
  if (!asset || asset.status === "deleted") {
    return jsonError("Media asset not found.", 404, "NOT_FOUND");
  }
  if (asset.status !== "active") {
    return jsonError("Only active confirmed media assets can be associated or published.", 409, "INVALID_STATUS");
  }
  if (!isValidR2ObjectKey(asset.object_key)) {
    return jsonError("Asset object key is outside permitted namespace.", 403, "FORBIDDEN_KEY");
  }

  const hasProductId = Object.prototype.hasOwnProperty.call(body, "productId");
  const nextProductId = hasProductId
    ? typeof body.productId === "string" && body.productId.trim()
      ? body.productId.trim()
      : null
    : asset.product_id;

  const hasIsPublic = Object.prototype.hasOwnProperty.call(body, "isPublic");
  const nextIsPublic = hasIsPublic ? Boolean(body.isPublic) : Boolean(asset.is_public);

  if (nextIsPublic && isPrivateOnlyCategory(asset.category)) {
    return jsonError("Admin and temporary media cannot be made public.", 400, "PRIVATE_CATEGORY");
  }

  if (nextProductId) {
    const { data: prod, error: prodErr } = await actor.supabase
      .from("products")
      .select("id, model_url")
      .eq("id", nextProductId)
      .maybeSingle();

    if (prodErr) {
      const normalized = normalizeError(prodErr, "database", "Could not verify target product.");
      return jsonError(normalized.message, normalized.status, normalized.code);
    }
    if (!prod) {
      return jsonError("Target product not found.", 404, "PRODUCT_NOT_FOUND");
    }
  }

  const { data: updatedAsset, error: updateErr } = await actor.supabase
    .from("media_assets")
    .update({
      product_id: nextProductId,
      is_public: nextIsPublic,
    })
    .eq("id", asset.id)
    .eq("status", "active")
    .select("id, name, object_key, url, kind, mime, size_bytes, category, status, is_public, product_id, collection_id, created_at, updated_at")
    .single();

  if (updateErr || !updatedAsset) {
    const normalized = normalizeError(updateErr, "database", "Failed to update media asset.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  const publicDeliveryPath = `/api/media/public/${asset.id}`;
  if (updatedAsset.kind === "glb" && nextProductId) {
    if (nextIsPublic) {
      const { error: prodUpdateErr } = await actor.supabase
        .from("products")
        .update({ model_url: publicDeliveryPath })
        .eq("id", nextProductId);
      if (prodUpdateErr) {
        const normalized = normalizeError(prodUpdateErr, "database", "Media updated, but product model assignment failed.");
        return jsonError(normalized.message, normalized.status, normalized.code);
      }
      revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.products]);
    } else {
      const { data: prod } = await actor.supabase
        .from("products")
        .select("model_url")
        .eq("id", nextProductId)
        .maybeSingle();
      if (prod?.model_url === publicDeliveryPath) {
        await actor.supabase.from("products").update({ model_url: null }).eq("id", nextProductId);
        revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.products]);
      }
    }
  }

  await recordMediaAudit(actor, "MEDIA_ASSOCIATED", asset.object_key, {
    mediaId: asset.id,
    productId: nextProductId,
    isPublic: nextIsPublic,
  });

  return NextResponse.json({
    ok: true,
    asset: toSafeMediaResponse(updatedAsset),
  });
}
