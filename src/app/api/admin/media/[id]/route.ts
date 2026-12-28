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
