"use client";
import Image from "next/image";
import type { Collection, Product } from "@/types/product";
import { getProducts } from "@/lib/products";
import { asset } from "@/lib/asset";
import { ProductCard } from "@/components/products/ProductCard";

export function CollectionView({
  collection,
  products,
}: {
  collection: Collection;
  products?: Product[];
}) {
  const items = (products ?? getProducts().filter((p) => p.collectionId === collection.id)).filter(
    (p) => p.status === "published"
  );

  return (
    <>
      <section className="hero-wall text-white">
        <div className="wrap grid items-center gap-6 py-10 md:grid-cols-2">
          <div>
            {collection.drop && (
              <p className="display inline-block -skew-x-6 bg-lime px-3 py-1 text-lg text-carbon">
                {collection.drop}
              </p>
            )}
            <h1 className="display mt-3 text-8xl italic">{collection.name}</h1>
            <p className="mt-3 max-w-md">{collection.description}</p>
          </div>
          {collection.image && (
            <Image
              src={asset(collection.image)}
              alt={`${collection.name} collection`}
              width={640}
              height={420}
              priority
              sizes="(max-width: 767px) 94vw, 48vw"
              className="w-full rounded object-cover"
            />
          )}
        </div>
      </section>
      <div className="wrap grid grid-cols-2 gap-3 py-8 lg:grid-cols-4">
        {items.length ? (
          items.map((p) => <ProductCard key={p.id} product={p} />)
        ) : (
          <p className="col-span-full py-12 text-center text-sm text-graphite">
            No products are currently published in this collection.
          </p>
        )}
      </div>
    </>
  );
}
