import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { normalizeError } from "@/lib/errors/app-error";
import { getR2Client } from "@/lib/storage/r2-client";
import {
  createPresignedGetUrl,
  isPrivateOnlyCategory,
  PUBLIC_GET_EXPIRES_SECONDS,
  PUBLIC_REDIRECT_MAX_AGE_SECONDS,
} from "@/lib/storage/media-delivery";
import { ALLOWED_MIME_EXTENSIONS, isValidR2ObjectKey } from "@/lib/storage/object-keys";

export const runtime = "nodejs";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  if (!UUID_RE.test(id)) {
    return NextResponse.json({ ok: false, error: "Invalid media ID." }, { status: 400 });
  }

  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Media service is not configured." }, { status: 503 });
  }

  const r2 = getR2Client();
  if (!r2) {
    return NextResponse.json({ ok: false, error: "Object storage is not configured." }, { status: 503 });
  }

  const supabase = await createClient();
  const { data: asset, error } = await supabase
    .from("media_assets")
    .select("id, name, object_key, mime, category, status, is_public")
    .eq("id", id)
    .eq("status", "active")
    .eq("is_public", true)
    .maybeSingle();

  if (error) {
    const normalized = normalizeError(error, "database", "Could not load public media.");
    return NextResponse.json({ ok: false, error: normalized.message }, { status: normalized.status });
  }

  if (
    !asset ||
    asset.status !== "active" ||
    asset.is_public !== true ||
    isPrivateOnlyCategory(asset.category) ||
    !isValidR2ObjectKey(asset.object_key)
  ) {
    return NextResponse.json({ ok: false, error: "Media asset not found." }, { status: 404 });
  }

  const normalizedMime = typeof asset.mime === "string" ? asset.mime.trim().toLowerCase() : "";
  if (!ALLOWED_MIME_EXTENSIONS[normalizedMime]) {
    return NextResponse.json({ ok: false, error: "Media asset not found." }, { status: 404 });
  }

  try {
    const signedUrl = await createPresignedGetUrl({
      client: r2.client,
      bucketName: r2.config.bucketName,
      objectKey: asset.object_key,
      mime: normalizedMime,
      filename: asset.name,
      expiresIn: PUBLIC_GET_EXPIRES_SECONDS,
    });

    const res = NextResponse.redirect(signedUrl, 302);
    res.headers.set(
      "Cache-Control",
      `public, max-age=${PUBLIC_REDIRECT_MAX_AGE_SECONDS}, s-maxage=${PUBLIC_REDIRECT_MAX_AGE_SECONDS}`
    );
    res.headers.set("X-Content-Type-Options", "nosniff");
    return res;
  } catch (err) {
    const normalized = normalizeError(err, "storage", "Failed to deliver public media.");
    return NextResponse.json({ ok: false, error: normalized.message }, { status: normalized.status });
  }
}
