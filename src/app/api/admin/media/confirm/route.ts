import { NextRequest, NextResponse } from "next/server";
import { DeleteObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import {
  checkMemoryRateLimit,
  isSameOriginJsonRequest,
  jsonError,
  recordMediaAudit,
  requireMediaActor,
} from "@/lib/auth/admin-api";
import { normalizeError } from "@/lib/errors/app-error";
import { getR2Client } from "@/lib/storage/r2-client";
import { toSafeMediaResponse } from "@/lib/storage/media-delivery";
import { ALLOWED_MIME_EXTENSIONS, isValidR2ObjectKey, MEDIA_LIMITS } from "@/lib/storage/object-keys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function POST(req: NextRequest) {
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
  if (!checkMemoryRateLimit(`confirm:${actor.userId}:${ip}`, 30, 60_000)) {
    return jsonError("Too many confirmation requests. Please wait a minute.", 429, "RATE_LIMITED");
  }

  const r2 = getR2Client();
  if (!r2) {
    return jsonError("Object storage is not configured.", 503, "STORAGE_NOT_CONFIGURED");
  }

  const body = await req.json().catch(() => null);
  const mediaId = typeof body?.mediaId === "string" ? body.mediaId.trim() : "";
  if (!UUID_RE.test(mediaId)) {
    return jsonError("Invalid media ID.", 400, "INVALID_ID");
  }

  const { data: asset, error: fetchError } = await actor.supabase
    .from("media_assets")
    .select("id, name, object_key, url, kind, mime, size_bytes, uploaded_by, status, category, is_public, created_at")
    .eq("id", mediaId)
    .maybeSingle();

  if (fetchError) {
    const normalized = normalizeError(fetchError, "database", "Could not load media record.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
  if (!asset) {
    return jsonError("Media upload record not found.", 404, "NOT_FOUND");
  }
  if (asset.status !== "pending") {
    return jsonError("This upload has already been confirmed or removed.", 409, "INVALID_STATUS");
  }
  if (asset.uploaded_by !== actor.userId && actor.role !== "super_admin") {
    return jsonError("You can only confirm uploads you initiated.", 403, "FORBIDDEN");
  }
  if (!isValidR2ObjectKey(asset.object_key)) {
    return jsonError("Invalid storage object key.", 400, "INVALID_KEY");
  }

  let headLength: number | undefined;
  let headType: string | undefined;
  try {
    const head = await r2.client.send(
      new HeadObjectCommand({
        Bucket: r2.config.bucketName,
        Key: asset.object_key,
      })
    );
    headLength = head.ContentLength;
    headType = head.ContentType?.split(";")[0]?.trim().toLowerCase();
  } catch (err) {
    const statusCode = (err as { $metadata?: { httpStatusCode?: number } })?.$metadata?.httpStatusCode;
    const name = (err as { name?: string })?.name;
    if (statusCode === 404 || name === "NotFound" || name === "NoSuchKey") {
      return jsonError("Uploaded object was not found in storage.", 404, "OBJECT_NOT_FOUND");
    }
    const normalized = normalizeError(err, "storage", "Failed to verify uploaded object.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  const spec = ALLOWED_MIME_EXTENSIONS[asset.mime];
  const maxBytes = spec?.kind === "glb" ? MEDIA_LIMITS.glbMaxBytes : MEDIA_LIMITS.imageMaxBytes;
  const lengthValid =
    typeof headLength === "number" &&
    headLength > 0 &&
    headLength <= maxBytes &&
    headLength === Number(asset.size_bytes);
  const typeValid = Boolean(headType && headType === asset.mime.toLowerCase());

  if (!lengthValid || !typeValid) {
    // Clean up mismatched R2 object and mark record deleted.
    try {
      await r2.client.send(
        new DeleteObjectCommand({
          Bucket: r2.config.bucketName,
          Key: asset.object_key,
        })
      );
    } catch {
      // Best-effort cleanup.
    }
    await actor.supabase
      .from("media_assets")
      .update({ status: "deleted", is_public: false })
      .eq("id", asset.id);

    await recordMediaAudit(actor, "MEDIA_UPLOAD_REJECTED", asset.object_key, {
      mediaId: asset.id,
      expectedMime: asset.mime,
      actualMime: headType ?? "unknown",
      expectedBytes: asset.size_bytes,
      actualBytes: headLength ?? 0,
    });

    return jsonError("Uploaded object metadata does not match authorization.", 422, "METADATA_MISMATCH");
  }

  const { data: updated, error: updateError } = await actor.supabase
    .from("media_assets")
    .update({
      status: "active",
      size_bytes: headLength,
      is_public: false,
    })
    .eq("id", asset.id)
    .eq("status", "pending")
    .select("id, name, object_key, kind, mime, size_bytes, category, status, is_public, product_id, collection_id, original_filename, created_at, updated_at")
    .single();

  if (updateError || !updated) {
    const normalized = normalizeError(updateError, "database", "Failed to confirm media upload.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  await recordMediaAudit(actor, "MEDIA_UPLOAD_CONFIRMED", asset.object_key, {
    mediaId: updated.id,
    sizeBytes: updated.size_bytes,
    mime: updated.mime,
  });

  return NextResponse.json({ ok: true, asset: toSafeMediaResponse(updated) });
}
