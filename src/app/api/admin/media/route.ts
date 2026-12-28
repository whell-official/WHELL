import { NextRequest, NextResponse } from "next/server";
import { jsonError, requireMediaActor } from "@/lib/auth/admin-api";
import { normalizeError } from "@/lib/errors/app-error";
import { toSafeMediaResponse } from "@/lib/storage/media-delivery";

export const runtime = "nodejs";

export async function GET(req: NextRequest) {
  const auth = await requireMediaActor({ allowStaffRead: true });
  if (!auth.ok) return auth.response;
  const { actor } = auth;

  const { searchParams } = req.nextUrl;
  const page = Math.max(1, Number.parseInt(searchParams.get("page") ?? "1", 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(searchParams.get("limit") ?? "24", 10) || 24));
  const kind = searchParams.get("kind")?.trim().toLowerCase() ?? "";
  const category = searchParams.get("category")?.trim().toLowerCase() ?? "";
  const status = searchParams.get("status")?.trim().toLowerCase() ?? "";
  const search = searchParams.get("search")?.trim() ?? "";
  const productId = searchParams.get("productId")?.trim() ?? "";

  let query = actor.supabase
    .from("media_assets")
    .select(
      "id, name, object_key, kind, mime, size_bytes, category, status, is_public, product_id, collection_id, original_filename, layer_mesh_name, sort_order, created_at, updated_at",
      { count: "exact" }
    )
    .order("created_at", { ascending: false });

  if (status && ["pending", "active", "deleted"].includes(status)) {
    query = query.eq("status", status);
  } else {
    query = query.neq("status", "deleted");
  }

  if (kind && ["image", "glb", "video", "document"].includes(kind)) {
    query = query.eq("kind", kind);
  }
  if (category) {
    query = query.eq("category", category);
  }
  if (productId) {
    query = query.eq("product_id", productId);
  }
  if (search) {
    const safeSearch = search.replace(/[%_]/g, "");
    if (safeSearch) {
      query = query.ilike("name", `%${safeSearch}%`);
    }
  }

  const from = (page - 1) * limit;
  const to = from + limit - 1;
  const { data, count, error } = await query.range(from, to);

  if (error) {
    const normalized = normalizeError(error, "database", "Failed to load media library.");
    return jsonError(normalized.message, normalized.status, normalized.code);
  }

  return NextResponse.json({
    ok: true,
    items: (data ?? []).map(toSafeMediaResponse),
    total: count ?? 0,
    page,
    limit,
  });
}
