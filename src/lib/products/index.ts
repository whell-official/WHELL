import { products as defaultProducts } from "@/data/products";
import { collections } from "@/data/collections";
import { site as defaultSite, type Site } from "@/data/site";
import type { Product } from "@/types/product";

export interface Catalog { products: Product[]; site: Site }
/* Starts as the built-in data; the root layout replaces it with the loaded catalogue. */
let catalog: Catalog = { products: defaultProducts, site: defaultSite };
export const setCatalog = (c: Catalog) => { catalog = c; };
export const getSite = () => catalog.site;

/* The only place the UI reads catalogue data. Swap these bodies for database queries later. */
export const getProducts = (): Product[] => catalog.products.filter((p) => p.status === "published");
export const getProduct = (slug: string) => getProducts().find((p) => p.slug === slug);
export const getProductById = (id: string) => getProducts().find((p) => p.id === id);
export const getCollection = (id: string) => collections.find((c) => c.id === id);
export const getHomeDemo = () => getProducts().find((p) => p.isHomeDemo) ?? getProducts()[0];
export const getFeatured = () =>
  catalog.site.featuredProductIds.map(getProductById).filter((p): p is Product => Boolean(p));
/** Dated products first (newest), undated ones keep catalogue order. */
export const getNewArrivals = () =>
  [...getProducts()].sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
export const getRelated = (p: Product) => getProducts().filter((o) => o.id !== p.id).slice(0, 4);
export const inStock = (p: Product, size: string) => (p.stock[size] ?? 0) > 0;
export const formatINR = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
