import type { ProductTheme } from "./theme";

export type FeatureIcon = "sole" | "pattern" | "lace" | "panel" | "mark" | "wave" | "star";

export interface ProductLayer {
  name: string;
  meshName: string;
  description: string;
  order: number;
}

export interface ProductFeature {
  title: string;
  description: string;
  icon: FeatureIcon;
}

export interface ProductColor {
  name: string;
  hex: string;
}

export interface Product {
  id: string;
  slug: string;
  name: string;
  description: string;
  collectionId: string;
  category: string;
  price: number | null;
  priceIsSample: boolean;
  currency: "INR";
  colors: ProductColor[];
  sizes: string[];
  stock: Record<string, number>;
  images: string[];
  modelUrl: string | null;
  posterUrl: string;
  layers: ProductLayer[];
  features: ProductFeature[];
  materials: string | null;
  care: string | null;
  onFootImages: string[];
  releaseDate: string | null;
  theme: ProductTheme;
  isHomeDemo: boolean;
  status: "published" | "draft";
}

export interface Collection {
  id: string;
  slug: string;
  name: string;
  drop: string;
  description: string;
  image: string;
}
