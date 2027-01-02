"use client";
import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/types/product";
import { formatINR, getCollection } from "@/lib/products";
import { asset } from "@/lib/asset";
import { useStore } from "@/stores/cart-store";
import { Icon } from "@/components/shared/Icon";

export function WishButton({ product, className = "" }: { product: Product; className?: string }) {
  const on = useStore((s) => s.wishlist.includes(product.id));
  const toggle = useStore((s) => s.toggleWish);
  return (
    <button type="button" className={`grid h-11 w-11 place-items-center ${className}`} aria-pressed={on}
      aria-label={`${on ? "Remove" : "Save"} ${product.name} ${on ? "from" : "to"} wishlist`} onClick={() => toggle(product.id)}>
      <Icon name="heart" fill={on} />
    </button>
  );
}

export function ProductCard({ product, priority = false }: { product: Product; priority?: boolean }) {
  const imageSrc = product.posterUrl || product.images[0] || "";
  if (!imageSrc) return null;

  return (
    <article className="group relative overflow-hidden rounded-lg bg-concrete text-carbon">
      <Link href={`/products/${product.slug}`} className="block">
        <div className="flex aspect-[4/3] items-center justify-center bg-gradient-to-b from-[#dfdeda] to-[#cfcec9] p-3">
          <Image
            src={asset(imageSrc)}
            alt={`${product.name}, ${product.colors[0]?.name ?? ""}`}
            width={400}
            height={300}
            sizes="(max-width: 767px) 46vw, 24vw"
            priority={priority}
            className="max-h-full w-full object-contain drop-shadow-[0_14px_10px_rgb(0_0_0/.25)] transition-transform duration-300 group-hover:scale-105"
          />
        </div>
        <div className="flex items-end justify-between gap-2 p-3">
          <div>
            <h3 className="display text-xl">{product.name}</h3>
            <p className="text-[11px] tracking-widest">{getCollection(product.collectionId)?.name}</p>
            <p className="mt-1 text-sm font-semibold">{product.price === null ? "Price coming soon" : formatINR(product.price)}</p>
          </div>
          <Icon name="arrow" />
        </div>
      </Link>
      <WishButton product={product} className="absolute right-1 top-1" />
    </article>
  );
}
