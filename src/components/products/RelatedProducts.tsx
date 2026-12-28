import type { Product } from "@/types/product";
import { ProductCard } from "./ProductCard";

export function RelatedProducts({ items }: { items: Product[] }) {
  if (!items.length) return null;
  return (
    <section aria-labelledby="related">
      <h2 id="related" className="display mb-4 text-4xl">Related products</h2>
      <div className={`grid grid-cols-2 gap-3 ${items.length >= 4 ? "lg:grid-cols-4" : "lg:grid-cols-3"}`}>
        {items.map((p) => <ProductCard key={p.id} product={p} />)}
      </div>
    </section>
  );
}
