"use client";
import Link from "next/link";
import { useStore } from "@/stores/cart-store";
import { formatINR } from "@/lib/products";
import { asset } from "@/lib/asset";

export function ConfirmationView({ id }: { id: string }) {
  const ready = useStore((s) => s.ready);
  const order = useStore((s) => s.orders.find((o) => o.id === id));
  if (!ready) return <p className="wrap py-10">Loading order…</p>;
  if (!order) return (
    <div className="wrap py-10"><h1 className="display text-4xl">Order not found</h1><p className="my-3">Demo orders are saved only in the browser that placed them.</p><Link href="/shop" className="btn btn-lime">Shop all</Link></div>
  );
  const c = order.customer;
  return (
    <div className="wrap max-w-2xl py-10">
      <p className="display inline-block -skew-x-6 bg-lime px-3 py-1 text-lg">Demo order</p>
      <h1 className="display mt-3 text-5xl">Order recorded.</h1>
      <p className="mt-2">Order number <strong>{order.id}</strong>. No payment was taken and nothing will be shipped.</p>
      <ul className="mt-5">
        {order.items.map((i) => (
          <li key={i.productId + i.size} className="flex items-center gap-4 border-b border-black/10 py-3">
            <img src={asset(i.image)} alt="" className="h-16 w-20 rounded bg-concrete object-contain p-1" />
            <p className="flex-1 text-sm"><strong>{i.name}</strong><br />{i.size} × {i.qty}</p>
            <p>{formatINR(i.price * i.qty)}</p>
          </li>
        ))}
      </ul>
      <p className="mt-3 flex justify-between text-lg font-bold"><span>Total (sample prices)</span><span>{formatINR(order.subtotal)}</span></p>
      <p className="mt-4 text-sm">Ship to: {c.name}, {c.address}, {c.city}, {c.state} {c.pin}</p>
      <p className="text-sm">Delivery estimate: not available for demo orders.</p>
      <Link href="/shop" className="btn btn-dark mt-6">Keep shopping</Link>
    </div>
  );
}
