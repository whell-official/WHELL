import "server-only";
import { products as fallbackProducts } from "@/data/products";
import type { Product } from "@/types/product";
import type {
  PaginatedResult,
  PaginationParams,
  ServiceContext,
  ServiceProduct,
} from "./types";
import {
  CACHE_TAGS,
  createCachedPublicQuery,
  revalidatePublicCatalog,
} from "@/lib/cache/public-cache";
import {
  logFallbackUsage,
  normalizePagination,
  resolvePublicSupabase,
  resolveSupabase,
  shouldAllowFallback,
  throwNormalizedDbError,
} from "./service-utils";

const PRODUCT_SELECT =
  "id, slug, name, description, short_description, brand, collection_id, category, category_id, price, sale_price, price_is_sample, currency, sku, colors, images, model_url, poster_url, layers, features, materials, care, on_foot_images, release_date, theme, is_home_demo, is_featured, is_new_arrival, is_bestseller, visibility, seo_title, seo_description, status, created_at, updated_at";

const DEFAULT_SIZES = ["UK 6", "UK 7", "UK 8", "UK 9", "UK 10", "UK 11"];

function mapProductRow(
  row: Record<string, unknown>,
  stockByProduct: Map<string, Record<string, number>>
): ServiceProduct {
  const id = String(row.id ?? "");
  const stock = stockByProduct.get(id) ?? {};
  const rawStatus = String(row.status ?? "draft");
  const status: Product["status"] = rawStatus === "published" ? "published" : "draft";

  return {
    id,
    slug: String(row.slug ?? ""),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    collectionId: String(row.collection_id ?? ""),
    category: String(row.category ?? "Runner"),
    price: typeof row.price === "number" ? row.price : null,
    priceIsSample: Boolean(row.price_is_sample),
    currency: "INR",
    colors: Array.isArray(row.colors) ? (row.colors as Product["colors"]) : [],
    sizes: Object.keys(stock).length ? Object.keys(stock) : DEFAULT_SIZES,
    stock,
    images: Array.isArray(row.images) ? (row.images as string[]) : [],
    modelUrl: typeof row.model_url === "string" ? row.model_url : null,
    posterUrl: String(row.poster_url ?? ""),
    layers: Array.isArray(row.layers) ? (row.layers as Product["layers"]) : [],
    features: Array.isArray(row.features) ? (row.features as Product["features"]) : [],
    materials: typeof row.materials === "string" ? row.materials : null,
    care: typeof row.care === "string" ? row.care : null,
    onFootImages: Array.isArray(row.on_foot_images) ? (row.on_foot_images as string[]) : [],
    releaseDate: typeof row.release_date === "string" ? row.release_date : null,
    theme: (row.theme ?? {}) as Product["theme"],
    isHomeDemo: Boolean(row.is_home_demo),
    status,
    archiveStatus:
      rawStatus === "archived" ? "archived" : rawStatus === "published" ? "published" : "draft",
    shortDescription: typeof row.short_description === "string" ? row.short_description : undefined,
    brand: typeof row.brand === "string" ? row.brand : undefined,
    salePrice: typeof row.sale_price === "number" ? row.sale_price : undefined,
    sku: typeof row.sku === "string" ? row.sku : undefined,
    categoryId: typeof row.category_id === "string" ? row.category_id : undefined,
    isFeatured: typeof row.is_featured === "boolean" ? row.is_featured : undefined,
    isNewArrival: typeof row.is_new_arrival === "boolean" ? row.is_new_arrival : undefined,
    isBestseller: typeof row.is_bestseller === "boolean" ? row.is_bestseller : undefined,
    visibility:
      row.visibility === "hidden" || row.visibility === "unlisted" ? row.visibility : "public",
    seoTitle: typeof row.seo_title === "string" ? row.seo_title : undefined,
    seoDescription: typeof row.seo_description === "string" ? row.seo_description : undefined,
  };
}

async function fetchVariantStockMap(
  supabase: NonNullable<Awaited<ReturnType<typeof resolveSupabase>>>,
  productIds: string[]
): Promise<Map<string, Record<string, number>>> {
  const stockByProduct = new Map<string, Record<string, number>>();
  if (!productIds.length) return stockByProduct;

  const { data, error } = await supabase
    .from("product_variants")
    .select("product_id, size, stock")
    .in("product_id", productIds);

  if (error) {
    throwNormalizedDbError(error, "Failed to load variant inventory.");
  }

  for (const row of (data ?? []) as { product_id: string; size: string; stock: number }[]) {
    const entry = stockByProduct.get(row.product_id) ?? {};
    entry[row.size] = Number(row.stock ?? 0);
    stockByProduct.set(row.product_id, entry);
  }
  return stockByProduct;
}

async function fetchPublishedProductsUncached(
  options?: PaginationParams & { collectionId?: string; category?: string; search?: string },
  ctx?: ServiceContext
): Promise<PaginatedResult<ServiceProduct>> {
  const { page, pageSize, from, to } = normalizePagination(options);
  const supabase = resolvePublicSupabase(ctx);

  if (!supabase) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("products", "Supabase not configured");
      const items = structuredClone(fallbackProducts).filter((p) => p.status === "published");
      return {
        items: items.slice(from, to + 1),
        total: items.length,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
      };
    }
    throw new Error("Product service is unavailable.");
  }

  let query = supabase
    .from("products")
    .select(PRODUCT_SELECT, { count: "exact" })
    .eq("status", "published")
    .eq("visibility", "public")
    .order("id", { ascending: true })
    .range(from, to);

  if (options?.collectionId) query = query.eq("collection_id", options.collectionId);
  if (options?.category) query = query.eq("category", options.category);
  if (options?.search?.trim()) {
    const term = options.search.trim().replace(/[%_]/g, "");
    query = query.or(`name.ilike.%${term}%,description.ilike.%${term}%`);
  }

  const { data, error, count } = await query;
  if (error) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("products", "Supabase query failed");
      const items = structuredClone(fallbackProducts).filter((p) => p.status === "published");
      return {
        items: items.slice(from, to + 1),
        total: items.length,
        page,
        pageSize,
        totalPages: Math.max(1, Math.ceil(items.length / pageSize)),
      };
    }
    throwNormalizedDbError(error, "Failed to load products.");
  }

  const rows = (data ?? []) as Record<string, unknown>[];
  const stockMap = await fetchVariantStockMap(
    supabase,
    rows.map((r) => String(r.id))
  );
  const items = rows
    .map((r) => mapProductRow(r, stockMap))
    .filter((p) => p.visibility === "public");
  const total = typeof count === "number" ? Math.min(count, items.length === rows.length ? count : items.length) : items.length;

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

const cachedListPublishedProducts = createCachedPublicQuery(
  (options: PaginationParams & { collectionId?: string; category?: string; search?: string }) =>
    fetchPublishedProductsUncached(options),
  ["published-products"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.products] }
);

export async function listPublishedProducts(
  options?: PaginationParams & { collectionId?: string; category?: string; search?: string },
  ctx?: ServiceContext
): Promise<PaginatedResult<ServiceProduct>> {
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedListPublishedProducts(options ?? {});
  }
  return fetchPublishedProductsUncached(options, ctx);
}

async function fetchPublishedProductBySlugUncached(
  slug: string,
  ctx?: ServiceContext
): Promise<ServiceProduct | null> {
  if (!slug?.trim()) return null;
  const supabase = resolvePublicSupabase(ctx);

  if (!supabase) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("products", "Supabase not configured (getBySlug)");
      return structuredClone(fallbackProducts).find((p) => p.slug === slug && p.status === "published") ?? null;
    }
    throw new Error("Product service is unavailable.");
  }

  const { data, error } = await supabase
    .from("products")
    .select(PRODUCT_SELECT)
    .eq("slug", slug)
    .eq("status", "published")
    .maybeSingle();

  if (error) {
    throwNormalizedDbError(error, "Failed to load product.");
  }
  if (!data) return null;

  const row = data as Record<string, unknown>;
  const stockMap = await fetchVariantStockMap(supabase, [String(row.id)]);
  const product = mapProductRow(row, stockMap);
  return product.visibility === "hidden" ? null : product;
}

const cachedGetPublishedProductBySlug = createCachedPublicQuery(
  (slug: string) => fetchPublishedProductBySlugUncached(slug),
  ["published-product-by-slug"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.products] }
);

export async function getPublishedProductBySlug(
  slug: string,
  ctx?: ServiceContext
): Promise<ServiceProduct | null> {
  if (!slug?.trim()) return null;
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    const { items } = await cachedListPublishedProducts({ page: 1, pageSize: 100 });
    const publicMatch = items.find(
      (p) => p.slug === slug && p.status === "published" && p.visibility === "public"
    );
    if (publicMatch) {
      return publicMatch;
    }
    return cachedGetPublishedProductBySlug(slug);
  }
  return fetchPublishedProductBySlugUncached(slug, ctx);
}

export async function getProductById(
  id: string,
  options?: { includeDrafts?: boolean },
  ctx?: ServiceContext
): Promise<ServiceProduct | null> {
  if (!id?.trim()) return null;
  const supabase = await resolveSupabase(ctx);

  if (!supabase) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("products", "Supabase not configured (getById)");
      const found = structuredClone(fallbackProducts).find((p) => p.id === id);
      if (!found) return null;
      return options?.includeDrafts || found.status === "published" ? found : null;
    }
    throw new Error("Product service is unavailable.");
  }

  let query = supabase.from("products").select(PRODUCT_SELECT).eq("id", id);
  if (!options?.includeDrafts) query = query.eq("status", "published");

  const { data, error } = await query.maybeSingle();
  if (error) {
    throwNormalizedDbError(error, "Failed to load product.");
  }
  if (!data) return null;

  const row = data as Record<string, unknown>;
  const stockMap = await fetchVariantStockMap(supabase, [String(row.id)]);
  const product = mapProductRow(row, stockMap);
  return !options?.includeDrafts && product.visibility === "hidden" ? null : product;
}

export async function listAdminProducts(
  options?: PaginationParams & { status?: string },
  ctx?: ServiceContext
): Promise<PaginatedResult<ServiceProduct>> {
  const { page, pageSize, from, to } = normalizePagination(options);
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin product service requires Supabase.");

  let query = supabase
    .from("products")
    .select(PRODUCT_SELECT, { count: "exact" })
    .order("updated_at", { ascending: false })
    .range(from, to);

  if (options?.status && options.status !== "ALL") {
    query = query.eq("status", options.status.toLowerCase());
  }

  const { data, error, count } = await query;
  if (error) {
    throwNormalizedDbError(error, "Failed to load admin products.");
  }

  const rows = (data ?? []) as Record<string, unknown>[];
  const stockMap = await fetchVariantStockMap(
    supabase,
    rows.map((r) => String(r.id))
  );
  const items = rows.map((r) => mapProductRow(r, stockMap));
  const total = typeof count === "number" ? count : items.length;

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function upsertAdminProduct(
  payload: {
    id: string;
    slug: string;
    name: string;
    description: string;
    collection_id: string;
    category: string;
    price: number | null;
    status: "draft" | "published" | "archived";
    poster_url?: string;
    images?: string[];
  },
  ctx?: ServiceContext
): Promise<ServiceProduct> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin product service requires Supabase.");

  const { data, error } = await supabase
    .from("products")
    .upsert(payload, { onConflict: "id" })
    .select(PRODUCT_SELECT)
    .single();

  if (error || !data) {
    throwNormalizedDbError(error ?? new Error("Upsert failed"), "Failed to save product.");
  }

  const row = data as Record<string, unknown>;
  const stockMap = await fetchVariantStockMap(supabase, [String(row.id)]);
  const saved = mapProductRow(row, stockMap);
  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.products]);
  return saved;
}

export async function archiveAdminProduct(id: string, ctx?: ServiceContext): Promise<void> {
  if (!id?.trim()) throw new Error("Product ID is required.");
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin product service requires Supabase.");

  const { error } = await supabase
    .from("products")
    .update({ status: "draft" })
    .eq("id", id);

  if (error) {
    throwNormalizedDbError(error, "Failed to archive product.");
  }
  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.products]);
}
