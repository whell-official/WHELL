import "server-only";
import type { Category, ServiceContext } from "./types";
import {
  CACHE_TAGS,
  createCachedPublicQuery,
  revalidatePublicCatalog,
} from "@/lib/cache/public-cache";
import {
  isMissingSchemaObjectError,
  logFallbackUsage,
  resolvePublicSupabase,
  resolveSupabase,
  throwNormalizedDbError,
} from "./service-utils";

const CATEGORY_SELECT =
  "id, name, slug, description, thumbnail_media_id, parent_id, display_order, is_visible, seo_title, seo_description, created_at, updated_at";

function mapCategoryRow(row: Record<string, unknown>): Category {
  const thumbnailMediaId =
    typeof row.thumbnail_media_id === "string" ? row.thumbnail_media_id : null;

  return {
    id: String(row.id ?? ""),
    name: String(row.name ?? ""),
    slug: String(row.slug ?? ""),
    description: String(row.description ?? ""),
    thumbnailMediaId,
    thumbnailUrl: thumbnailMediaId ? `/api/media/public/${thumbnailMediaId}` : null,
    parentId: typeof row.parent_id === "string" ? row.parent_id : null,
    displayOrder: Number(row.display_order ?? 0),
    isVisible: row.is_visible === undefined ? true : Boolean(row.is_visible),
    seoTitle: String(row.seo_title ?? ""),
    seoDescription: String(row.seo_description ?? ""),
    createdAt: typeof row.created_at === "string" ? row.created_at : undefined,
    updatedAt: typeof row.updated_at === "string" ? row.updated_at : undefined,
  };
}

async function fetchVisibleCategoriesUncached(ctx?: ServiceContext): Promise<Category[]> {
  const supabase = resolvePublicSupabase(ctx);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("categories")
    .select(CATEGORY_SELECT)
    .eq("is_visible", true)
    .order("display_order", { ascending: true });

  if (error) {
    if (isMissingSchemaObjectError(error)) {
      logFallbackUsage("categories", "categories table not yet migrated");
      return [];
    }
    throwNormalizedDbError(error, "Failed to load categories.");
  }

  return ((data ?? []) as Record<string, unknown>[]).map(mapCategoryRow);
}

const cachedListVisibleCategories = createCachedPublicQuery(
  () => fetchVisibleCategoriesUncached(),
  ["visible-categories"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.categories] }
);

export async function listVisibleCategories(ctx?: ServiceContext): Promise<Category[]> {
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedListVisibleCategories();
  }
  return fetchVisibleCategoriesUncached(ctx);
}

async function fetchCategoryBySlugUncached(
  slug: string,
  ctx?: ServiceContext
): Promise<Category | null> {
  if (!slug?.trim()) return null;
  const supabase = resolvePublicSupabase(ctx);
  if (!supabase) return null;

  const { data, error } = await supabase
    .from("categories")
    .select(CATEGORY_SELECT)
    .eq("slug", slug)
    .eq("is_visible", true)
    .maybeSingle();

  if (error) {
    if (isMissingSchemaObjectError(error)) {
      logFallbackUsage("categories", "categories table not yet migrated (getBySlug)");
      return null;
    }
    throwNormalizedDbError(error, "Failed to load category.");
  }

  return data ? mapCategoryRow(data as Record<string, unknown>) : null;
}

const cachedGetCategoryBySlug = createCachedPublicQuery(
  (slug: string) => fetchCategoryBySlugUncached(slug),
  ["category-by-slug"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.categories] }
);

export async function getCategoryBySlug(
  slug: string,
  ctx?: ServiceContext
): Promise<Category | null> {
  if (!slug?.trim()) return null;
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedGetCategoryBySlug(slug);
  }
  return fetchCategoryBySlugUncached(slug, ctx);
}

export async function upsertAdminCategory(
  payload: {
    id: string;
    name: string;
    slug: string;
    description?: string;
    thumbnail_media_id?: string | null;
    parent_id?: string | null;
    display_order?: number;
    is_visible?: boolean;
    seo_title?: string;
    seo_description?: string;
  },
  ctx?: ServiceContext
): Promise<Category> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin category service requires Supabase.");

  if (payload.parent_id) {
    if (payload.parent_id === payload.id) {
      throw new Error("A category cannot be its own parent.");
    }
    const { data: allCats, error: catErr } = await supabase
      .from("categories")
      .select("id, parent_id");
    if (catErr) {
      throwNormalizedDbError(catErr, "Failed to validate category hierarchy.");
    }
    const parentMap = new Map<string, string | null>(
      ((allCats ?? []) as { id: string; parent_id: string | null }[]).map((c) => [c.id, c.parent_id])
    );
    let cursor: string | null | undefined = payload.parent_id;
    const seen = new Set<string>([payload.id]);
    while (cursor) {
      if (seen.has(cursor)) {
        throw new Error("Category parent relationship would create a cycle.");
      }
      seen.add(cursor);
      cursor = parentMap.get(cursor) ?? null;
    }
  }

  const { data, error } = await supabase
    .from("categories")
    .upsert(payload, { onConflict: "id" })
    .select(CATEGORY_SELECT)
    .single();

  if (error || !data) {
    throwNormalizedDbError(error ?? new Error("Upsert failed"), "Failed to save category.");
  }

  const saved = mapCategoryRow(data as Record<string, unknown>);
  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.categories]);
  return saved;
}

export async function deleteAdminCategory(id: string, ctx?: ServiceContext): Promise<void> {
  if (!id?.trim()) throw new Error("Category ID is required.");
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin category service requires Supabase.");

  const { error } = await supabase.from("categories").delete().eq("id", id);
  if (error) {
    throwNormalizedDbError(error, "Failed to delete category.");
  }
  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.categories]);
}
