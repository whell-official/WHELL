import "server-only";
import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";

export const PUBLIC_CACHE_REVALIDATE_SECONDS = 300;

export const CACHE_TAGS = {
  catalog: "catalog",
  products: "products",
  collections: "collections",
  categories: "categories",
  homepage: "homepage",
  settings: "settings",
} as const;

export type PublicCacheTag = (typeof CACHE_TAGS)[keyof typeof CACHE_TAGS] | `product:${string}` | `collection:${string}`;

function isMissingNextCacheStore(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const msg = error.message.toLowerCase();
  return (
    msg.includes("incrementalcache missing") ||
    msg.includes("static generation store missing") ||
    msg.includes("invariant: incrementalcache") ||
    msg.includes("invariant: static generation store")
  );
}

/**
 * Wraps a public, cookie-free query with both React.cache() (request-level deduplication)
 * and Next.js unstable_cache() (cross-request Data Cache with tag invalidation).
 * Falls back cleanly to direct execution when invoked outside Next.js (e.g. unit tests).
 */
export function createCachedPublicQuery<TArgs extends unknown[], TResult>(
  fn: (...args: TArgs) => Promise<TResult>,
  keyParts: string[],
  options: {
    tags: string[];
    revalidate?: number;
  }
): (...args: TArgs) => Promise<TResult> {
  const cachedAcrossRequests = unstable_cache(fn, keyParts, {
    tags: options.tags,
    revalidate: options.revalidate ?? PUBLIC_CACHE_REVALIDATE_SECONDS,
  });

  return cache(async (...args: TArgs): Promise<TResult> => {
    try {
      return await cachedAcrossRequests(...args);
    } catch (error) {
      if (isMissingNextCacheStore(error)) {
        return fn(...args);
      }
      throw error;
    }
  });
}

/**
 * Revalidates public storefront cache tags after an admin mutation or stock-changing order.
 * Safe when invoked in unit tests outside Next.js request context.
 */
export function revalidatePublicCatalog(tags: PublicCacheTag[]): void {
  const uniqueTags = Array.from(new Set(tags));
  for (const tag of uniqueTags) {
    try {
      revalidateTag(tag);
    } catch (error) {
      if (!isMissingNextCacheStore(error)) {
        throw error;
      }
    }
  }
}
