"use client";
import Link from "next/link";
import { cartLines, useStore } from "@/stores/cart-store";
import { CartSummary } from "@/components/cart/CartSummary";
import { CheckoutForm } from "@/components/checkout/CheckoutForm";
import { useAuth } from "@/stores/auth-store";
import { formatINR } from "@/lib/products";

export function CheckoutView() {
  const items = useStore((s) => s.items);
  const ready = useStore((s) => s.ready);
  const checked = useAuth((s) => s.checked);
  const lines = cartLines(items);
  return (
    <div className="wrap py-8">
      <h1 className="display mb-4 text-5xl">Checkout</h1>
      {!ready || !checked ? <p>Loading…</p> : !lines.length ? (
        <><p className="mb-4">There is nothing to check out yet.</p><Link href="/shop" className="btn btn-lime">Shop all</Link></>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_360px]">
          <CheckoutForm />
          <CartSummary subtotal={lines.reduce((n, l) => n + l.price * l.qty, 0)}>
            <ul className="mt-3 space-y-1 border-t border-black/10 pt-3 text-sm">
              {lines.map((l) => <li key={l.productId + l.size} className="flex justify-between"><span>{l.product.name} · {l.size} × {l.qty}</span><span>{formatINR(l.price * l.qty)}</span></li>)}
            </ul>
            <Link href="/cart" className="mt-3 inline-block text-sm underline">Edit cart</Link>
          </CartSummary>
        </div>
      )}
    </div>
  );
}
