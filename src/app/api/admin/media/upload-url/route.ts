import { NextRequest, NextResponse } from "next/server";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import {
  checkMemoryRateLimit,
  isSameOriginJsonRequest,
  jsonError,
  recordMediaAudit,
  requireMediaActor,
} from "@/lib/auth/admin-api";
import { normalizeError } from "@/lib/errors/app-error";
import { getR2Client } from "@/lib/storage/r2-client";
import {
  buildR2ObjectKey,
  sanitizeFileSlug,
  scopeToCategory,
  validateUploadMetadata,
} from "@/lib/storage/object-keys";

export const runtime = "nodejs";

const MAX_PENDING_PER_USER = 15;
const PRESIGN_EXPIRES_SECONDS = 300;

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
  if (!checkMemoryRateLimit(`upload-url:${actor.userId}:${ip}`, 20, 60_000)) {
    return jsonError("Too many upload requests. Please wait a minute.", 429, "RATE_LIMITED");
  }

  const r2 = getR2Client();
  if (!r2) {
    return jsonError("Object storage is not configured.", 503, "STORAGE_NOT_CONFIGURED");
  }

  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return jsonError("Invalid JSON payload.", 400, "INVALID_JSON");
  }

  const filename = typeof body.filename === "string" ? body.filename.trim() : "";
  const mime = typeof body.mime === "string" ? body.mime.trim().toLowerCase() : "";
  const sizeBytes = Number(body.sizeBytes);
  const scope = typeof body.scope === "string" ? body.scope.trim() : "";
  const productId = typeof body.productId === "string" ? body.productId.trim() : undefined;
  const collectionId = typeof body.collectionId === "string" ? body.collectionId.trim() : undefined;
  const layerMeshName = typeof body.layerMeshName === "string" ? body.layerMeshName.trim().slice(0, 120) : null;

  const validation = validateUploadMetadata({
    mime,
    sizeBytes,
    scope,
    productId,
    filename,
  });
  if (!validation.ok) {
    return jsonError(validation.error, 400, "VALIDATION_ERROR");
  }

  // DB-backed quota: cap concurrent pending uploads per user across all instances.
  const { count: pendingCount, error: countError } = await actor.supabase
    .from("media_assets")
    .select("id", { count: "exact", head: true })
    .eq("uploaded_by", actor.userId)
    .eq("status", "pending");

  if (countError) {
    const normalized = normalizeError(countError, "database", "Could not verify upload quota.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
  if ((pendingCount ?? 0) >= MAX_PENDING_PER_USER) {
    return jsonError(
      "Too many pending uploads. Confirm or cancel existing uploads first.",
      429,
      "PENDING_QUOTA_EXCEEDED"
    );
  }

  let objectKey: string;
  try {
    objectKey = buildR2ObjectKey({
      scope: validation.scope,
      filename,
      ext: validation.ext,
      productId,
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Invalid object key parameters.";
    return jsonError(msg, 400, "INVALID_KEY");
  }

  const publicUrl = `${r2.config.publicUrl}/${objectKey}`;
  const cleanName = `${sanitizeFileSlug(filename)}.${validation.ext}`;

  const { data: inserted, error: insertError } = await actor.supabase
    .from("media_assets")
    .insert({
      name: cleanName,
      object_key: objectKey,
      url: publicUrl,
      kind: validation.kind,
      mime,
      size_bytes: sizeBytes,
      uploaded_by: actor.userId,
      product_id: productId ?? null,
      collection_id: collectionId ?? null,
      category: scopeToCategory(validation.scope),
      original_filename: filename.slice(0, 200),
      status: "pending",
      is_public: false,
      layer_mesh_name: layerMeshName,
    })
    .select("id")
    .single();

  if (insertError || !inserted?.id) {
    const normalized = normalizeError(insertError, "database", "Failed to initialize media upload.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  try {
    const command = new PutObjectCommand({
      Bucket: r2.config.bucketName,
      Key: objectKey,
      ContentType: mime,
      ContentLength: sizeBytes,
    });
    const uploadUrl = await getSignedUrl(r2.client, command, {
      expiresIn: PRESIGN_EXPIRES_SECONDS,
    });

    await recordMediaAudit(actor, "MEDIA_UPLOAD_URL_ISSUED", objectKey, {
      mediaId: inserted.id,
      scope: validation.scope,
      mime,
      sizeBytes,
    });

    return NextResponse.json({
      ok: true,
      mediaId: inserted.id,
      uploadUrl,
      objectKey,
      expiresIn: PRESIGN_EXPIRES_SECONDS,
      requiredHeaders: {
        "Content-Type": mime,
      },
    });
  } catch (err) {
    // Roll back pending DB record if presigning fails.
    await actor.supabase.from("media_assets").delete().eq("id", inserted.id);
    const normalized = normalizeError(err, "storage", "Failed to generate upload URL.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
}
