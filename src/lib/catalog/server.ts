import "server-only";
import {
  getStoreSettings,
  listPublishedProducts,
  listVisibleCategories,
  listVisibleCollections,
  listVisibleHomepageSections,
} from "@/lib/services";
import type { ServiceContext, SupabaseClientLike } from "@/lib/services/types";
import { CACHE_TAGS, createCachedPublicQuery } from "@/lib/cache/public-cache";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { createPublicClient } from "@/lib/supabase/public";
import type { Catalog } from "@/lib/products";

async function fetchCatalogUncached(ctx?: ServiceContext): Promise<Catalog> {
  const [productsRes, collections, categories, homepageSections, site] = await Promise.all([
    listPublishedProducts({ page: 1, pageSize: 100 }, ctx),
    listVisibleCollections(ctx),
    listVisibleCategories(ctx),
    listVisibleHomepageSections(ctx),
    getStoreSettings(ctx),
  ]);

  return {
    products: productsRes.items,
    collections,
    categories,
    homepageSections,
    site,
  };
}

const cachedLoadCatalog = createCachedPublicQuery(
  () => fetchCatalogUncached(),
  ["load-catalog"],
  {
    tags: [
      CACHE_TAGS.catalog,
      CACHE_TAGS.products,
      CACHE_TAGS.collections,
      CACHE_TAGS.categories,
      CACHE_TAGS.homepage,
      CACHE_TAGS.settings,
    ],
  }
);

/**
 * Loads the live catalogue from Supabase Postgres via Phase 5 centralized services.
 * Cached across requests via Next.js Data Cache and deduplicated per request with React.cache().
 */
export async function loadCatalog(): Promise<Catalog> {
  return cachedLoadCatalog();
}

/**
 * Loads fresh uncached catalogue data directly from Supabase (e.g. for checkout stock pre-checks).
 */
export async function loadCatalogFresh(): Promise<Catalog> {
  if (!isSupabaseConfigured()) {
    return fetchCatalogUncached({ allowFallback: true });
  }
  const supabase = createPublicClient() as unknown as SupabaseClientLike;
  return fetchCatalogUncached({ supabase, allowFallback: false });
}
