"use client";
import { useState } from "react";
import type { Product } from "@/types/product";
import { formatINR, getCollection, getProducts, getSite } from "@/lib/products";
import { useStore } from "@/stores/cart-store";
import { Icon } from "@/components/shared/Icon";
import { ColourSwatchPicker } from "./ColourSwatchPicker";
import { SizeSelector } from "./SizeSelector";
import { WishButton } from "./ProductCard";

export function ProductInfoPanel({ product, onGuide }: { product: Product; onGuide: () => void }) {
  const [size, setSize] = useState("");
  const add = useStore((s) => s.add);
  const ready = useStore((s) => s.ready);
  const collection = getCollection(product.collectionId);
  const canAdd = ready && Boolean(size) && product.price !== null;
  const label = product.price === null ? "Not yet available" : size ? "Add to cart" : "Select a size";

  const addButton = (extra: string) => (
    <button type="button" disabled={!canAdd} onClick={() => add(product.id, size)}
      className={`btn product-btn disabled:opacity-55 ${extra}`}>
      <Icon name="cart" /> {label}
    </button>
  );

  return (
    <div className="space-y-5">
      <div>
        <h1 className="display text-5xl md:text-6xl">{product.name}</h1>
        <p className="text-sm tracking-widest text-[var(--product-muted)]">{collection?.name} / {collection?.drop}</p>
        <p className="mt-3 text-3xl font-bold">{product.price === null ? "Price coming soon" : formatINR(product.price)}</p>
        {product.priceIsSample && <p className="text-xs text-[var(--product-muted)]">Sample price, to be confirmed</p>}
      </div>
      <ColourSwatchPicker current={product} options={getProducts().filter((p) => p.collectionId === product.collectionId)} />
      <SizeSelector product={product} value={size} onChange={setSize} onGuide={onGuide} />
      <div className="flex gap-3">
        {addButton("flex-1")}
        <WishButton product={product} className="!h-12 !w-12 rounded-md border border-current/40" />
      </div>
      <p className="flex items-center gap-3 text-sm text-[var(--product-muted)]"><Icon name="truck" /> {getSite().deliveryNote}</p>
      <div className="fixed inset-x-0 bottom-0 z-20 flex items-center gap-3 border-t border-current/15 bg-[var(--product-bg)] p-3 md:hidden">
        <p className="display text-xl leading-tight">{product.price !== null && formatINR(product.price)}<span className="block text-sm">{size || "No size"}</span></p>
        {addButton("flex-1")}
      </div>
    </div>
  );
}
