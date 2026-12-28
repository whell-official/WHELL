import "server-only";
import {
  getStoreSettings,
  listPublishedProducts,
  listVisibleCategories,
  listVisibleCollections,
  listVisibleHomepageSections,
} from "@/lib/services";
import type { Catalog } from "@/lib/products";

/**
 * Loads the live catalogue from Supabase Postgres via Phase 5 centralized services.
 * Preserves existing Catalog shape for RootLayout + CatalogHydrator + /api/orders.
 */
export async function loadCatalog(): Promise<Catalog> {
  const [productsRes, collections, categories, homepageSections, site] = await Promise.all([
    listPublishedProducts({ page: 1, pageSize: 100 }),
    listVisibleCollections(),
    listVisibleCategories(),
    listVisibleHomepageSections(),
    getStoreSettings(),
  ]);

  return {
    products: productsRes.items,
    collections,
    categories,
    homepageSections,
    site,
  };
}
