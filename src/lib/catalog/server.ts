import "server-only";
import { products as defaultProducts } from "@/data/products";
import { site as defaultSite, type Site } from "@/data/site";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { normalizeError } from "@/lib/errors/app-error";
import type { Catalog } from "@/lib/products";
import type { Product } from "@/types/product";

const defaults = (): Catalog => ({
  products: structuredClone(defaultProducts),
  site: structuredClone(defaultSite),
});

/**
 * Loads the live catalogue from Supabase Postgres.
 * Distinguishes an empty DB catalogue from a failed DB request.
 * Local fallback is only permitted when Supabase is unconfigured or ALLOW_CATALOG_FALLBACK=true.
 */
export async function loadCatalog(): Promise<Catalog> {
  if (!isSupabaseConfigured()) {
    return defaults();
  }

  const allowFallback = process.env.ALLOW_CATALOG_FALLBACK === "true";

  try {
    const supabase = await createClient();
    const [prodRes, varRes, siteRes] = await Promise.all([
      supabase.from("products").select("*").eq("status", "published").order("id"),
      supabase.from("product_variants").select("product_id, size, stock"),
      supabase.from("site_settings").select("*").eq("id", "default").maybeSingle(),
    ]);

    if (prodRes.error) {
      const normalized = normalizeError(prodRes.error, "database", "Failed to load product catalogue.");
      console.error("[catalog] Supabase query error:", normalized.code);
      if (allowFallback) return defaults();
      throw new Error(normalized.message);
    }

    if (varRes.error) {
      const normalized = normalizeError(varRes.error, "database", "Failed to load variant inventory.");
      console.error("[catalog] Variant query error:", normalized.code);
      if (allowFallback) return defaults();
      throw new Error(normalized.message);
    }

    const stockByProduct = new Map<string, Record<string, number>>();
    for (const v of varRes.data ?? []) {
      const map = stockByProduct.get(v.product_id) ?? {};
      map[v.size] = v.stock;
      stockByProduct.set(v.product_id, map);
    }

    const products: Product[] = (prodRes.data ?? []).map((row) => {
      const stock = stockByProduct.get(row.id) ?? {};
      return {
        id: row.id,
        slug: row.slug,
        name: row.name,
        description: row.description,
        collectionId: row.collection_id,
        category: row.category,
        price: row.price,
        priceIsSample: Boolean(row.price_is_sample),
        currency: "INR",
        colors: Array.isArray(row.colors) ? row.colors : [],
        sizes: Object.keys(stock).length
          ? Object.keys(stock)
          : ["UK 6", "UK 7", "UK 8", "UK 9", "UK 10", "UK 11"],
        stock,
        images: Array.isArray(row.images) ? row.images : [],
        modelUrl: row.model_url ?? null,
        posterUrl: row.poster_url,
        layers: Array.isArray(row.layers) ? row.layers : [],
        features: Array.isArray(row.features) ? row.features : [],
        materials: row.materials ?? null,
        care: row.care ?? null,
        onFootImages: Array.isArray(row.on_foot_images) ? row.on_foot_images : [],
        releaseDate: row.release_date ?? null,
        theme: row.theme as Product["theme"],
        isHomeDemo: Boolean(row.is_home_demo),
        status: row.status === "draft" ? "draft" : "published",
      };
    });

    const base = defaults();
    const s = siteRes.data;
    const site: Site = s
      ? {
          announcement: Array.isArray(s.announcement) ? s.announcement : base.site.announcement,
          tagline: s.tagline || base.site.tagline,
          hero: (s.hero as Site["hero"]) ?? base.site.hero,
          positioning: s.positioning || base.site.positioning,
          featuredProductIds: Array.isArray(s.featured_product_ids)
            ? s.featured_product_ids
            : base.site.featuredProductIds,
          deliveryNote: s.delivery_note ?? base.site.deliveryNote,
          contactEmail: s.contact_email ?? base.site.contactEmail,
          socials: Array.isArray(s.socials) ? s.socials : base.site.socials,
        }
      : base.site;

    return { products, site };
  } catch (err) {
    const normalized = normalizeError(err, "database", "Catalogue service unavailable.");
    console.error("[catalog] Unexpected failure:", normalized.code);
    if (allowFallback) return defaults();
    throw new Error(normalized.message);
  }
}
