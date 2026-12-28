"use client";
import { setCatalog, type Catalog } from "@/lib/products";

/** Runs before the page body renders, so client components see the saved catalogue on first paint. */
export function CatalogHydrator({ catalog }: { catalog: Catalog }) {
  setCatalog(catalog);
  return null;
}
