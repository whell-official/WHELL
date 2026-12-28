"use client";
import Link from "next/link";
import { cartLines, MAX_QTY, useStore } from "@/stores/cart-store";
import { formatINR } from "@/lib/products";
import { asset } from "@/lib/asset";
import { Icon } from "@/components/shared/Icon";

export function CartLine({ line }: { line: ReturnType<typeof cartLines>[number] }) {
  const { setQty, remove, setDrawer } = useStore.getState();
  const { product, size, qty, price } = line;
  const max = Math.min(MAX_QTY, product.stock[size] ?? 0);
  const step = "grid h-9 w-9 place-items-center disabled:opacity-30";
  return (
    <li className="flex gap-4 border-b border-black/10 py-4">
      <Link href={`/products/${product.slug}`} onClick={() => setDrawer(false)} className="grid h-24 w-24 shrink-0 place-items-center rounded bg-concrete p-1">
        <img src={asset(product.posterUrl)} alt={product.name} className="max-h-full object-contain" />
      </Link>
      <div className="min-w-0 flex-1">
        <p className="display text-xl">{product.name}</p>
        <p className="text-sm text-graphite">{size} · {formatINR(price)}</p>
        <div className="mt-2 flex items-center gap-3">
          <div className="flex items-center rounded border border-black/25">
            <button className={step} aria-label={`Decrease quantity of ${product.name}`} disabled={qty <= 1} onClick={() => setQty(product.id, size, qty - 1)}><Icon name="minus" size={14} /></button>
            <span className="w-6 text-center text-sm font-semibold" aria-live="polite">{qty}</span>
            <button className={step} aria-label={`Increase quantity of ${product.name}`} disabled={qty >= max} onClick={() => setQty(product.id, size, qty + 1)}><Icon name="plus" size={14} /></button>
          </div>
          <button className="text-sm underline" onClick={() => remove(product.id, size)}>Remove</button>
        </div>
      </div>
      <p className="font-semibold">{formatINR(price * qty)}</p>
    </li>
  );
}
