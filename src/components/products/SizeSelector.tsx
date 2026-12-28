import type { Product } from "@/types/product";
import { inStock } from "@/lib/products";

export function SizeSelector({ product, value, onChange, onGuide }: { product: Product; value: string; onChange: (s: string) => void; onGuide: () => void }) {
  return (
    <fieldset>
      <div className="mb-2 flex justify-between text-sm">
        <legend className="float-left font-bold uppercase">Size</legend>
        <button type="button" className="underline" onClick={onGuide}>Size Guide</button>
      </div>
      <div className="flex flex-wrap gap-2">
        {product.sizes.map((s) => {
          const ok = inStock(product, s);
          return (
            <button key={s} type="button" disabled={!ok} aria-pressed={value === s} onClick={() => onChange(s)}
              aria-label={ok ? s : `${s}, out of stock`}
              className="h-11 min-w-16 rounded-md border border-current/30 px-3 text-sm font-semibold hover:border-current disabled:line-through disabled:opacity-40 aria-pressed:border-transparent aria-pressed:bg-[var(--product-button-bg)] aria-pressed:text-[var(--product-button-text)]">
              {s}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
