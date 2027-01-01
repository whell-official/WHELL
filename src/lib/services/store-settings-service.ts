import "server-only";
import { site as fallbackSite, type Site } from "@/data/site";
import type { FooterColumn, NavLinkItem, ServiceContext, StoreSettings } from "./types";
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

const SETTINGS_SELECT =
  "id, announcement, tagline, hero, positioning, featured_product_ids, delivery_note, contact_email, socials, updated_at";

const DEFAULT_NAV: NavLinkItem[] = [
  { label: "Shop", href: "/shop" },
  { label: "Fit Rat", href: "/collections/fit-rat" },
  { label: "Our Story", href: "/our-story" },
];

const DEFAULT_FOOTER_COLUMNS: FooterColumn[] = [
  {
    title: "Shop",
    links: [
      { label: "All Products", href: "/shop" },
      { label: "FIT RAT", href: "/collections/fit-rat" },
      { label: "Wishlist", href: "/wishlist" },
    ],
  },
  {
    title: "Our Story",
    links: [
      { label: "About WHELL", href: "/our-story" },
      { label: "The FIT RAT Story", href: "/our-story#fit-rat" },
    ],
  },
  {
    title: "Support",
    links: [
      { label: "Help & FAQs", href: "/support" },
      { label: "Contact", href: "/support#contact" },
      { label: "My Orders", href: "/account" },
      { label: "Create account", href: "/register" },
    ],
  },
];

function buildFallbackSettings(): StoreSettings {
  const base = structuredClone(fallbackSite);
  return {
    ...base,
    storeName: "WHELL",
    currency: "INR",
    logoMediaId: null,
    faviconMediaId: null,
    logoUrl: null,
    faviconUrl: null,
    navigation: DEFAULT_NAV,
    footerColumns: DEFAULT_FOOTER_COLUMNS,
  };
}

async function fetchStoreSettingsUncached(ctx?: ServiceContext): Promise<StoreSettings> {
  const base = buildFallbackSettings();
  const supabase = resolvePublicSupabase(ctx);

  if (!supabase) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("store-settings", "Supabase not configured");
      return base;
    }
    throw new Error("Store settings service is unavailable.");
  }

  const { data, error } = await supabase
    .from("site_settings")
    .select(SETTINGS_SELECT)
    .eq("id", "default")
    .maybeSingle();

  if (error) {
    if (shouldAllowFallback(ctx)) {
      logFallbackUsage("store-settings", "Supabase query failed");
      return base;
    }
    throwNormalizedDbError(error, "Failed to load store settings.");
  }

  if (!data) {
    logFallbackUsage("store-settings", "No default site_settings row found");
    return base;
  }

  const row = data as Record<string, unknown>;
  const logoMediaId = typeof row.logo_media_id === "string" ? row.logo_media_id : null;
  const faviconMediaId = typeof row.favicon_media_id === "string" ? row.favicon_media_id : null;

  return {
    announcement: Array.isArray(row.announcement)
      ? (row.announcement as string[])
      : base.announcement,
    tagline: typeof row.tagline === "string" && row.tagline ? row.tagline : base.tagline,
    hero:
      row.hero && typeof row.hero === "object" && !Array.isArray(row.hero)
        ? (row.hero as Site["hero"])
        : base.hero,
    positioning:
      typeof row.positioning === "string" && row.positioning
        ? row.positioning
        : base.positioning,
    featuredProductIds: Array.isArray(row.featured_product_ids)
      ? (row.featured_product_ids as string[])
      : base.featuredProductIds,
    deliveryNote:
      typeof row.delivery_note === "string" ? row.delivery_note : base.deliveryNote,
    contactEmail:
      typeof row.contact_email === "string" ? row.contact_email : base.contactEmail,
    socials: Array.isArray(row.socials)
      ? (row.socials as Site["socials"])
      : base.socials,
    storeName: typeof row.store_name === "string" && row.store_name ? row.store_name : "WHELL",
    currency: typeof row.currency === "string" && row.currency ? row.currency : "INR",
    logoMediaId,
    faviconMediaId,
    logoUrl: logoMediaId ? `/api/media/public/${logoMediaId}` : null,
    faviconUrl: faviconMediaId ? `/api/media/public/${faviconMediaId}` : null,
    navigation:
      Array.isArray(row.navigation) && row.navigation.length > 0
        ? (row.navigation as NavLinkItem[])
        : base.navigation,
    footerColumns:
      row.footer &&
      typeof row.footer === "object" &&
      Array.isArray((row.footer as { columns?: unknown }).columns) &&
      ((row.footer as { columns: FooterColumn[] }).columns.length > 0)
        ? (row.footer as { columns: FooterColumn[] }).columns
        : base.footerColumns,
  };
}

const cachedGetStoreSettings = createCachedPublicQuery(
  () => fetchStoreSettingsUncached(),
  ["store-settings"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.settings] }
);

export async function getStoreSettings(ctx?: ServiceContext): Promise<StoreSettings> {
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedGetStoreSettings();
  }
  return fetchStoreSettingsUncached(ctx);
}

export async function updateAdminStoreSettings(
  payload: Partial<{
    announcement: string[];
    tagline: string;
    hero: Site["hero"];
    positioning: string;
    featured_product_ids: string[];
    delivery_note: string;
    contact_email: string;
    socials: Site["socials"];
  }>,
  ctx?: ServiceContext
): Promise<StoreSettings> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin store settings service requires Supabase.");

  const { error } = await supabase
    .from("site_settings")
    .upsert({ id: "default", ...payload }, { onConflict: "id" });

  if (error) {
    throwNormalizedDbError(error, "Failed to update store settings.");
  }

  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.settings]);
  return fetchStoreSettingsUncached(ctx);
}
