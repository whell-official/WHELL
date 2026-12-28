"use client";
import Link from "next/link";
import { useRef, useState } from "react";
import type { Product } from "@/types/product";
import { getCollection, getRelated } from "@/lib/products";
import { asset } from "@/lib/asset";
import { ThemeProvider } from "@/components/shared/ThemeProvider";
import { ProductGallery } from "@/components/products/ProductGallery";
import { ProductInfoPanel } from "@/components/products/ProductInfoPanel";
import { RelatedProducts } from "@/components/products/RelatedProducts";

const TABS = ["Description", "Materials", "Care", "Size guide"] as const;

export function ProductView({ product }: { product: Product }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Description");
  const details = useRef<HTMLDivElement>(null);
  const collection = getCollection(product.collectionId);
  const content = {
    Description: product.description,
    Materials: product.materials ?? "Material specifications have not been published yet.",
    Care: product.care ?? "Care instructions have not been published yet.",
    "Size guide": `Available sizes: ${product.sizes.join(", ")} (UK). A measured size chart in centimetres is coming soon.`,
  };

  return (
    <ThemeProvider theme={product.theme}>
      <div className="wrap pb-14 pt-4">
        <nav aria-label="Breadcrumb" className="mb-4 text-xs text-[var(--product-muted)]">
          <Link href="/">Home</Link> / <Link href="/shop">Shop</Link> / <Link href={`/collections/${collection?.slug}`}>{collection?.name}</Link> / <strong aria-current="page">{product.name}</strong>
        </nav>
        <div className="grid gap-6 md:grid-cols-[1.45fr_1fr] lg:gap-10">
          <ProductGallery product={product} />
          <ProductInfoPanel product={product} onGuide={() => { setTab("Size guide"); details.current?.scrollIntoView(); }} />
        </div>

        <div ref={details} className="mt-10 scroll-mt-24">
          <div role="tablist" aria-label="Product details" className="flex overflow-x-auto border-b border-current/20">
            {TABS.map((t) => (
              <button key={t} role="tab" id={`tab-${t.replace(" ", "-")}`} aria-selected={tab === t} aria-controls="tabpanel" onClick={() => setTab(t)}
                className="display shrink-0 border-b-4 border-transparent px-5 py-2 text-lg aria-selected:border-[var(--product-accent)]">{t}</button>
            ))}
          </div>
          <p role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab.replace(" ", "-")}`} className="max-w-2xl py-4 text-sm leading-relaxed">{content[tab]}</p>
        </div>

        <section aria-labelledby="onfoot" className="my-8 rounded-lg border border-dashed border-current/35 p-6">
          <h2 id="onfoot" className="display text-3xl">On foot</h2>
          {product.onFootImages.length ? (
            <div className="mt-3 grid gap-3 sm:grid-cols-3">{product.onFootImages.map((s) => <img key={s} src={asset(s)} alt={`${product.name} worn on foot`} className="rounded" />)}</div>
          ) : <p className="text-sm text-[var(--product-muted)]">On-foot photography for this pair is coming soon.</p>}
        </section>

        <RelatedProducts items={getRelated(product)} />
      </div>
      <div className="h-20 md:hidden" />
    </ThemeProvider>
  );
}
