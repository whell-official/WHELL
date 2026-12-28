import { products as defaultProducts } from "@/data/products";
import { collections as defaultCollections } from "@/data/collections";
import { site as defaultSite } from "@/data/site";
import type { Collection, Product } from "@/types/product";
import type { Category, HomepageSection, StoreSettings } from "@/lib/services/types";

const defaultStoreSettings: StoreSettings = {
  ...defaultSite,
  storeName: "WHELL",
  currency: "INR",
  logoMediaId: null,
  faviconMediaId: null,
  logoUrl: null,
  faviconUrl: null,
  navigation: [
    { label: "Shop", href: "/shop" },
    { label: "Fit Rat", href: "/collections/fit-rat" },
    { label: "Our Story", href: "/our-story" },
  ],
  footerColumns: [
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
  ],
};

export interface Catalog {
  products: Product[];
  collections?: Collection[];
  categories?: Category[];
  homepageSections?: HomepageSection[];
  site: StoreSettings;
}

/* Starts as the built-in data; the root layout replaces it with the loaded catalogue. */
let catalog: Catalog = {
  products: defaultProducts,
  collections: defaultCollections,
  categories: [],
  homepageSections: [],
  site: defaultStoreSettings,
};

export const setCatalog = (c: Catalog) => {
  catalog = {
    products: c.products,
    collections: c.collections ?? defaultCollections,
    categories: c.categories ?? [],
    homepageSections: c.homepageSections ?? [],
    site: c.site,
  };
};

export const getSite = (): StoreSettings => catalog.site;
export const getProducts = (): Product[] =>
  catalog.products.filter((p) => {
    const vis = (p as Product & { visibility?: string }).visibility;
    return (
      p.status === "published" &&
      vis !== "hidden" &&
      vis !== "unlisted" &&
      Boolean(p.name?.trim()) &&
      Boolean(p.posterUrl?.trim() || p.images?.[0]?.trim())
    );
  });
export const getProduct = (slug: string) => getProducts().find((p) => p.slug === slug);
export const getProductById = (id: string) => getProducts().find((p) => p.id === id);
export const getCollections = (): Collection[] => catalog.collections ?? [];
export const getCollection = (id: string) => getCollections().find((c) => c.id === id);
export const getCollectionBySlug = (slug: string) => getCollections().find((c) => c.slug === slug);
export const getCategories = (): Category[] => catalog.categories ?? [];
export const getHomepageSections = (): HomepageSection[] => catalog.homepageSections ?? [];
export const getHomeDemo = () => getProducts().find((p) => p.isHomeDemo) ?? getProducts()[0];
export const getFeatured = () =>
  catalog.site.featuredProductIds.map(getProductById).filter((p): p is Product => Boolean(p));
export const getNewArrivals = () =>
  [...getProducts()].sort((a, b) => (b.releaseDate ?? "").localeCompare(a.releaseDate ?? ""));
export const getRelated = (p: Product) => getProducts().filter((o) => o.id !== p.id).slice(0, 4);
export const inStock = (p: Product, size: string) => (p.stock[size] ?? 0) > 0;
export const formatINR = (n: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(n);
