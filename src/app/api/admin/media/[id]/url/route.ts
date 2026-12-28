import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireMediaActor } from "@/lib/auth/admin-api";
import { normalizeError } from "@/lib/errors/app-error";
import { getR2Client } from "@/lib/storage/r2-client";
import {
  createPresignedGetUrl,
  isPrivateOnlyCategory,
  PRIVATE_GET_EXPIRES_SECONDS,
} from "@/lib/storage/media-delivery";
import { ALLOWED_MIME_EXTENSIONS, isValidR2ObjectKey } from "@/lib/storage/object-keys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireMediaActor({ allowStaffRead: true });
  if (!auth.ok) return auth.response;
  const { actor } = auth;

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
    .select("id, name, object_key, mime, category, status, is_public, uploaded_by")
    .eq("id", id)
    .maybeSingle();

  if (fetchError) {
    const normalized = normalizeError(fetchError, "database", "Could not load media record.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
  if (!asset || asset.status === "deleted") {
    return jsonError("Media asset not found.", 404, "NOT_FOUND");
  }

  // Pending uploads are restricted to the initiating uploader or super_admin.
  if (
    asset.status === "pending" &&
    asset.uploaded_by !== actor.userId &&
    actor.role !== "super_admin"
  ) {
    return jsonError("You are not authorized to access this pending upload.", 403, "FORBIDDEN");
  }

  // Administrative and temporary media are restricted to admin and super_admin.
  if (
    isPrivateOnlyCategory(asset.category) &&
    actor.role !== "admin" &&
    actor.role !== "super_admin"
  ) {
    return jsonError("Administrative media requires admin permissions.", 403, "FORBIDDEN");
  }

  if (!isValidR2ObjectKey(asset.object_key)) {
    return jsonError("Asset object key is outside permitted namespace.", 403, "FORBIDDEN_KEY");
  }

  const normalizedMime = typeof asset.mime === "string" ? asset.mime.trim().toLowerCase() : "";
  if (!ALLOWED_MIME_EXTENSIONS[normalizedMime]) {
    return jsonError("Unsupported media MIME type.", 400, "UNSUPPORTED_MEDIA_TYPE");
  }

  try {
    const signedUrl = await createPresignedGetUrl({
      client: r2.client,
      bucketName: r2.config.bucketName,
      objectKey: asset.object_key,
      mime: normalizedMime,
      filename: asset.name,
      expiresIn: PRIVATE_GET_EXPIRES_SECONDS,
    });

    return NextResponse.json(
      {
        ok: true,
        id: asset.id,
        signedUrl,
        expiresIn: PRIVATE_GET_EXPIRES_SECONDS,
      },
      {
        headers: {
          "Cache-Control": "no-store, no-cache, must-revalidate, private",
          Pragma: "no-cache",
          "X-Content-Type-Options": "nosniff",
        },
      }
    );
  } catch (err) {
    const normalized = normalizeError(err, "storage", "Failed to generate media access URL.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }
}
