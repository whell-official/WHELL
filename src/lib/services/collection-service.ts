import "server-only";
import { collections as fallbackCollections } from "@/data/collections";
import type { ServiceCollection, ServiceContext } from "./types";
import {
  CACHE_TAGS,
  createCachedPublicQuery,
  revalidatePublicCatalog,
} from "@/lib/cache/public-cache";
import {
  logFallbackUsage,
  resolvePublicSupabase,
  resolveSupabase,
  shouldAllowFallback,
  throwNormalizedDbError,
} from "./service-utils";

const COLLECTION_SELECT =
  "id, slug, name, drop_label, description, image_url, status, created_at, updated_at";

function mapCollectionRow(row: Record<string, unknown>): ServiceCollection {
  const statusRaw = String(row.status ?? "published");
  const status: ServiceCollection["status"] =
    statusRaw === "draft" || statusRaw === "archived" ? statusRaw : "published";

  return {
    id: String(row.id ?? ""),
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    drop: String(row.drop_label ?? ""),
    description: String(row.description ?? ""),
    image: String(row.image_url ?? ""),
    status,
    displayOrder: Number(row.display_order ?? 0),
    isVisible: row.is_visible === undefined ? true : Boolean(row.is_visible),
    bannerMediaId: typeof row.banner_media_id === "string" ? row.banner_media_id : null,
    thumbnailMediaId: typeof row.thumbnail_media_id === "string" ? row.thumbnail_media_id : null,
    seoTitle: typeof row.seo_title === "string" ? row.seo_title : "",
    seoDescription: typeof row.seo_description === "string" ? row.seo_description : "",
  };
}

function mapFallbackCollections(): ServiceCollection[] {
  return structuredClone(fallbackCollections).map((c, idx) => ({
    ...c,
    status: "published",
    displayOrder: idx,
    isVisible: true,
    bannerMediaId: null,
    thumbnailMediaId: null,
    seoTitle: c.name,
    seoDescription: c.description,
  }));
}

async function fetchVisibleCollectionsUncached(ctx?: ServiceContext): Promise<ServiceCollection[]> {
  const supabase = resolvePublicSupabase(ctx);

  if (!supabase) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("collections", "Supabase not configured");
      return mapFallbackCollections();
    }
    throw new Error("Collection service is unavailable.");
  }

  const { data, error } = await supabase
    .from("collections")
    .select(COLLECTION_SELECT)
    .eq("status", "published")
    .order("created_at", { ascending: true });

  if (error) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("collections", "Supabase query failed");
      return mapFallbackCollections();
    }
    throwNormalizedDbError(error, "Failed to load collections.");
  }

  return ((data ?? []) as Record<string, unknown>[]).map(mapCollectionRow);
}

const cachedListVisibleCollections = createCachedPublicQuery(
  () => fetchVisibleCollectionsUncached(),
  ["visible-collections"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.collections] }
);

export async function listVisibleCollections(ctx?: ServiceContext): Promise<ServiceCollection[]> {
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedListVisibleCollections();
  }
  return fetchVisibleCollectionsUncached(ctx);
}

async function fetchCollectionBySlugUncached(
  slug: string,
  ctx?: ServiceContext
): Promise<ServiceCollection | null> {
  if (!slug?.trim()) return null;
  const supabase = resolvePublicSupabase(ctx);

  if (!supabase) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("collections", "Supabase not configured (getBySlug)");
      return mapFallbackCollections().find((c) => c.slug === slug) ?? null;
    }
    throw new Error("Collection service is unavailable.");
  }

  const { data, error } = await supabase
    .from("collections")
    .select(COLLECTION_SELECT)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) {
    throwNormalizedDbError(error, "Failed to load collection.");
  }
  return data ? mapCollectionRow(data as Record<string, unknown>) : null;
}

const cachedGetCollectionBySlug = createCachedPublicQuery(
  (slug: string) => fetchCollectionBySlugUncached(slug),
  ["collection-by-slug"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.collections] }
);

export async function getCollectionBySlug(
  slug: string,
  ctx?: ServiceContext
): Promise<ServiceCollection | null> {
  if (!slug?.trim()) return null;
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedGetCollectionBySlug(slug);
  }
  return fetchCollectionBySlugUncached(slug, ctx);
}

export async function listAdminCollections(ctx?: ServiceContext): Promise<ServiceCollection[]> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin collection service requires Supabase.");

  const { data, error } = await supabase
    .from("collections")
    .select(COLLECTION_SELECT)
    .order("updated_at", { ascending: false });

  if (error) {
    throwNormalizedDbError(error, "Failed to load admin collections.");
  }

  return ((data ?? []) as Record<string, unknown>[]).map(mapCollectionRow);
}

export async function upsertAdminCollection(
  payload: {
    id: string;
    slug: string;
    name: string;
    drop_label?: string;
    description?: string;
    image_url?: string;
    status: "draft" | "published" | "archived";
  },
  ctx?: ServiceContext
): Promise<ServiceCollection> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin collection service requires Supabase.");

  const { data, error } = await supabase
    .from("collections")
    .upsert(payload, { onConflict: "id" })
    .select(COLLECTION_SELECT)
    .single();

  if (error || !data) {
    throwNormalizedDbError(error ?? new Error("Upsert failed"), "Failed to save collection.");
  }

  const saved = mapCollectionRow(data as Record<string, unknown>);
  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.collections]);
  return saved;
}
