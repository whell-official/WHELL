"use client";
import type { ReactNode } from "react";
import { formatINR } from "@/lib/products";

export function CartSummary({ subtotal, children }: { subtotal: number; children?: ReactNode }) {
  return (
    <div className="rounded-lg bg-white p-5 text-carbon shadow-sm">
      <h2 className="display mb-3 text-2xl">Order summary</h2>
      <dl className="space-y-2 text-sm">
        <div className="flex justify-between"><dt>Subtotal</dt><dd>{formatINR(subtotal)}</dd></div>
        <div className="flex justify-between"><dt>Shipping</dt><dd>Not yet set</dd></div>
        <div className="flex justify-between border-t border-black/15 pt-2 text-base font-bold"><dt>Total</dt><dd>{formatINR(subtotal)}</dd></div>
      </dl>
      <p className="mt-2 text-xs text-graphite">Sample prices. Taxes and shipping are not configured.</p>
      {children}
    </div>
  );
}
