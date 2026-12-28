"use client";
import Link from "next/link";
import { useStore } from "@/stores/cart-store";
import { getProducts } from "@/lib/products";
import { ProductCard } from "@/components/products/ProductCard";

export function WishlistView() {
  const wishlist = useStore((s) => s.wishlist);
  const items = getProducts().filter((p) => wishlist.includes(p.id));
  return (
    <div className="wrap py-8">
      <h1 className="display mb-4 text-5xl">Wishlist</h1>
      {items.length ? <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        : <><p className="mb-4">Tap the heart on any pair to save it here.</p><Link href="/shop" className="btn btn-lime">Shop all</Link></>}
    </div>
  );
}
