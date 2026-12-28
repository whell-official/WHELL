"use client";
import Link from "next/link";
import { cartLines, useStore } from "@/stores/cart-store";
import { CartLine } from "@/components/cart/CartLine";
import { CartSummary } from "@/components/cart/CartSummary";

export function CartView() {
  const items = useStore((s) => s.items);
  const ready = useStore((s) => s.ready);
  const lines = cartLines(items);
  return (
    <div className="wrap py-8">
      <h1 className="display mb-4 text-5xl">Your cart</h1>
      {!ready ? <p>Loading cart…</p> : !lines.length ? (
        <><p className="mb-4">Your cart is empty.</p><Link href="/shop" className="btn btn-lime">Shop all</Link></>
      ) : (
        <div className="grid items-start gap-8 lg:grid-cols-[1fr_360px]">
          <ul>{lines.map((l) => <CartLine key={l.productId + l.size} line={l} />)}</ul>
          <CartSummary subtotal={lines.reduce((n, l) => n + l.price * l.qty, 0)}>
            <Link href="/checkout" className="btn btn-lime mt-4 w-full">Checkout</Link>
          </CartSummary>
        </div>
      )}
    </div>
  );
}
