import type { Collection, Product } from "@/types/product";
import type { Site } from "@/data/site";

export interface PaginationParams {
  page?: number;
  pageSize?: number;
}

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description: string;
  thumbnailMediaId: string | null;
  thumbnailUrl: string | null;
  parentId: string | null;
  displayOrder: number;
  isVisible: boolean;
  seoTitle: string;
  seoDescription: string;
  createdAt?: string;
  updatedAt?: string;
}

export type HomepageSectionType =
  | "hero"
  | "collection_feature"
  | "product_row"
  | "promo_banner"
  | "feature_grid"
  | "reviews"
  | "custom";

export interface HomepageSection {
  id: string;
  sectionKey: string;
  sectionType: HomepageSectionType;
  title: string;
  subtitle: string;
  body: string;
  ctaLabel: string;
  ctaHref: string;
  desktopMediaId: string | null;
  mobileMediaId: string | null;
  desktopMediaUrl: string | null;
  mobileMediaUrl: string | null;
  config: Record<string, unknown>;
  displayOrder: number;
  isVisible: boolean;
}

export interface NavLinkItem {
  label: string;
  href: string;
}

export interface FooterColumn {
  title: string;
  links: NavLinkItem[];
}

export interface StoreSettings extends Site {
  storeName: string;
  currency: string;
  logoMediaId: string | null;
  faviconMediaId: string | null;
  logoUrl: string | null;
  faviconUrl: string | null;
  navigation: NavLinkItem[];
  footerColumns: FooterColumn[];
}

export interface ResolvedMediaItem {
  id: string;
  name: string;
  kind: string;
  mime: string;
  sizeBytes: number;
  category: string;
  mediaRole: string;
  altText: string;
  status: string;
  isPublic: boolean;
  productId: string | null;
  collectionId: string | null;
  sortOrder: number;
  previewUrl: string;
  publicUrl: string | null;
}

export interface VariantAvailability {
  productId: string;
  size: string;
  color: string;
  sku: string;
  stock: number;
  reserved: number;
  available: number;
}

export interface OrderItemSummary {
  id: string;
  productId: string;
  productName: string;
  size: string;
  qty: number;
  unitPrice: number;
}

export interface OrderRecord {
  id: string;
  orderNumber: string;
  userId: string | null;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  shippingAddress: Record<string, unknown>;
  subtotal: number;
  status: "placed" | "packed" | "shipped" | "delivered" | "cancelled";
  paymentStatus: "demo" | "pending" | "paid" | "failed" | "refunded";
  paymentMode?: "demo" | "razorpay_test" | "live";
  isDemo: boolean;
  createdAt: string;
  updatedAt: string;
  items?: OrderItemSummary[];
}

export interface ServiceCollection extends Collection {
  status: "draft" | "published" | "archived";
  displayOrder: number;
  isVisible: boolean;
  bannerMediaId: string | null;
  thumbnailMediaId: string | null;
  seoTitle: string;
  seoDescription: string;
}

export interface ServiceProduct extends Product {
  shortDescription?: string;
  brand?: string;
  salePrice?: number | null;
  sku?: string;
  categoryId?: string | null;
  isFeatured?: boolean;
  isNewArrival?: boolean;
  isBestseller?: boolean;
  visibility?: "public" | "hidden" | "unlisted";
  seoTitle?: string;
  seoDescription?: string;
  archiveStatus?: "draft" | "published" | "archived";
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SupabaseClientLike = any;

export interface ServiceContext {
  supabase?: SupabaseClientLike;
  allowFallback?: boolean;
}
