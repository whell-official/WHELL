import "server-only";
import type { HomepageSection, HomepageSectionType, ServiceContext } from "./types";
import {
  CACHE_TAGS,
  createCachedPublicQuery,
  revalidatePublicCatalog,
} from "@/lib/cache/public-cache";
import {
  isMissingSchemaObjectError,
  isSafeCtaHref,
  logFallbackUsage,
  resolvePublicSupabase,
  resolveSupabase,
  throwNormalizedDbError,
} from "./service-utils";

const HOMEPAGE_SELECT =
  "id, section_key, section_type, title, subtitle, body, cta_label, cta_href, desktop_media_id, mobile_media_id, config, display_order, is_visible";

const ALLOWED_TYPES = new Set<HomepageSectionType>([
  "hero",
  "collection_feature",
  "product_row",
  "promo_banner",
  "feature_grid",
  "reviews",
  "custom",
]);

function mapSectionRow(row: Record<string, unknown>): HomepageSection {
  const rawType = String(row.section_type ?? "custom") as HomepageSectionType;
  const desktopMediaId = typeof row.desktop_media_id === "string" ? row.desktop_media_id : null;
  const mobileMediaId = typeof row.mobile_media_id === "string" ? row.mobile_media_id : null;

  return {
    id: String(row.id ?? ""),
    sectionKey: String(row.section_key ?? ""),
    sectionType: ALLOWED_TYPES.has(rawType) ? rawType : "custom",
    title: String(row.title ?? ""),
    subtitle: String(row.subtitle ?? ""),
    body: String(row.body ?? ""),
    ctaLabel: String(row.cta_label ?? ""),
    ctaHref: String(row.cta_href ?? ""),
    desktopMediaId,
    mobileMediaId,
    desktopMediaUrl: desktopMediaId ? `/api/media/public/${desktopMediaId}` : null,
    mobileMediaUrl: mobileMediaId ? `/api/media/public/${mobileMediaId}` : null,
    config:
      row.config && typeof row.config === "object" && !Array.isArray(row.config)
        ? (row.config as Record<string, unknown>)
        : {},
    displayOrder: Number(row.display_order ?? 0),
    isVisible: row.is_visible === undefined ? true : Boolean(row.is_visible),
  };
}

async function fetchVisibleHomepageSectionsUncached(
  ctx?: ServiceContext
): Promise<HomepageSection[]> {
  const supabase = resolvePublicSupabase(ctx);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("homepage_sections")
    .select(HOMEPAGE_SELECT)
    .eq("is_visible", true)
    .order("display_order", { ascending: true });

  if (error) {
    if (isMissingSchemaObjectError(error)) {
      logFallbackUsage("homepage", "homepage_sections table not yet migrated");
      return [];
    }
    throwNormalizedDbError(error, "Failed to load homepage sections.");
  }

  return ((data ?? []) as Record<string, unknown>[]).map(mapSectionRow);
}

const cachedListVisibleHomepageSections = createCachedPublicQuery(
  () => fetchVisibleHomepageSectionsUncached(),
  ["visible-homepage-sections"],
  { tags: [CACHE_TAGS.catalog, CACHE_TAGS.homepage] }
);

export async function listVisibleHomepageSections(
  ctx?: ServiceContext
): Promise<HomepageSection[]> {
  if (!ctx?.supabase && ctx?.allowFallback === undefined) {
    return cachedListVisibleHomepageSections();
  }
  return fetchVisibleHomepageSectionsUncached(ctx);
}

export async function listAdminHomepageSections(
  ctx?: ServiceContext
): Promise<HomepageSection[]> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin homepage service requires Supabase.");

  const { data, error } = await supabase
    .from("homepage_sections")
    .select(HOMEPAGE_SELECT)
    .order("display_order", { ascending: true });

  if (error) {
    if (isMissingSchemaObjectError(error)) return [];
    throwNormalizedDbError(error, "Failed to load admin homepage sections.");
  }

  return ((data ?? []) as Record<string, unknown>[]).map(mapSectionRow);
}

export async function upsertAdminHomepageSection(
  payload: {
    id?: string;
    section_key: string;
    section_type: HomepageSectionType;
    title?: string;
    subtitle?: string;
    body?: string;
    cta_label?: string;
    cta_href?: string;
    desktop_media_id?: string | null;
    mobile_media_id?: string | null;
    config?: Record<string, unknown>;
    display_order?: number;
    is_visible?: boolean;
  },
  ctx?: ServiceContext
): Promise<HomepageSection> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Admin homepage service requires Supabase.");

  if (payload.cta_href !== undefined && !isSafeCtaHref(payload.cta_href)) {
    throw new Error("Invalid CTA URL. Use a relative path (/) or https:// URL.");
  }

  if (payload.cta_href !== undefined && !isSafeCtaHref(payload.cta_href)) {
    throw new Error("Invalid CTA URL. Use a relative path (/) or https:// URL.");
  }

  const { data, error } = await supabase
    .from("homepage_sections")
    .upsert(payload, { onConflict: "section_key" })
    .select(HOMEPAGE_SELECT)
    .single();

  if (error || !data) {
    throwNormalizedDbError(error ?? new Error("Upsert failed"), "Failed to save homepage section.");
  }

  const saved = mapSectionRow(data as Record<string, unknown>);
  revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.homepage]);
  return saved;
}
