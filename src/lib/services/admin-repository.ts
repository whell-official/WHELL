import "server-only";
import { listAdminProducts, upsertAdminProduct, archiveAdminProduct } from "./product-service";
import { listAdminCollections, upsertAdminCollection } from "./collection-service";
import { listVisibleCategories, upsertAdminCategory, deleteAdminCategory } from "./category-service";
import { listAdminHomepageSections, upsertAdminHomepageSection } from "./homepage-service";
import { getStoreSettings, updateAdminStoreSettings } from "./store-settings-service";
import { getAdminMediaById } from "./media-service";
import { getVariantAvailabilityForProduct } from "./inventory-service";
import { updateOrderStatusViaRpc } from "./order-service";
import type { ServiceContext } from "./types";

/**
 * Centralized repository contract for Admin Command Center modules.
 * Designed to replace localStorage-backed makeDB()/loadDB() in Phase 7.
 */
export function createAdminRepository(ctx?: ServiceContext) {
  return {
    products: {
      list: (options?: { page?: number; pageSize?: number; status?: string }) =>
        listAdminProducts(options, ctx),
      upsert: (payload: Parameters<typeof upsertAdminProduct>[0]) =>
        upsertAdminProduct(payload, ctx),
      archive: (id: string) => archiveAdminProduct(id, ctx),
    },
    collections: {
      list: () => listAdminCollections(ctx),
      upsert: (payload: Parameters<typeof upsertAdminCollection>[0]) =>
        upsertAdminCollection(payload, ctx),
    },
    categories: {
      listVisible: () => listVisibleCategories(ctx),
      upsert: (payload: Parameters<typeof upsertAdminCategory>[0]) =>
        upsertAdminCategory(payload, ctx),
      remove: (id: string) => deleteAdminCategory(id, ctx),
    },
    homepage: {
      listSections: () => listAdminHomepageSections(ctx),
      upsertSection: (payload: Parameters<typeof upsertAdminHomepageSection>[0]) =>
        upsertAdminHomepageSection(payload, ctx),
    },
    settings: {
      get: () => getStoreSettings(ctx),
      update: (payload: Parameters<typeof updateAdminStoreSettings>[0]) =>
        updateAdminStoreSettings(payload, ctx),
    },
    media: {
      getById: (id: string) => getAdminMediaById(id, ctx),
    },
    inventory: {
      getByProduct: (productId: string) => getVariantAvailabilityForProduct(productId, ctx),
    },
    orders: {
      updateStatus: (orderId: string, status: Parameters<typeof updateOrderStatusViaRpc>[1]) =>
        updateOrderStatusViaRpc(orderId, status, ctx),
    },
  };
}
