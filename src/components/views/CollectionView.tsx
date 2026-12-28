"use client";
import type { Collection } from "@/types/product";
import { getProducts } from "@/lib/products";
import { asset } from "@/lib/asset";
import { ProductCard } from "@/components/products/ProductCard";

export function CollectionView({ collection }: { collection: Collection }) {
  return (
    <>
      <section className="hero-wall text-white">
        <div className="wrap grid items-center gap-6 py-10 md:grid-cols-2">
          <div>
            <p className="display inline-block -skew-x-6 bg-lime px-3 py-1 text-lg text-carbon">{collection.drop}</p>
            <h1 className="display mt-3 text-8xl italic">{collection.name}</h1>
            <p className="mt-3 max-w-md">{collection.description}</p>
          </div>
          <img src={asset(collection.image)} alt={`${collection.name} collection`} className="w-full rounded" />
        </div>
      </section>
      <div className="wrap grid grid-cols-2 gap-3 py-8 lg:grid-cols-4">
        {getProducts().filter((p) => p.collectionId === collection.id).map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </>
  );
}
