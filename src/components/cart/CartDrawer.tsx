"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { cartLines, useStore } from "@/stores/cart-store";
import { formatINR } from "@/lib/products";
import { Icon } from "@/components/shared/Icon";
import { CartLine } from "./CartLine";

export function CartDrawer() {
  const open = useStore((s) => s.drawerOpen);
  const items = useStore((s) => s.items);
  const setDrawer = useStore((s) => s.setDrawer);
  const lines = cartLines(items);
  const close = useRef<HTMLButtonElement>(null);
  const reduced = useReducedMotion();
  const path = usePathname();

  useEffect(() => setDrawer(false), [path, setDrawer]);
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    close.current?.focus();
    const key = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    document.addEventListener("keydown", key);
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", key); document.body.style.overflow = ""; previous?.focus(); };
  }, [open, setDrawer]);

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-50">
          <div className="absolute inset-0 bg-black/55" onClick={() => setDrawer(false)} />
          <motion.aside role="dialog" aria-modal="true" aria-label="Your cart"
            className="absolute right-0 top-0 flex h-full w-full max-w-md flex-col bg-offwhite text-carbon"
            initial={{ x: reduced ? 0 : "100%" }} animate={{ x: 0 }} exit={{ x: reduced ? 0 : "100%" }} transition={{ duration: 0.25 }}>
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-3">
              <h2 className="display text-3xl">Your cart</h2>
              <button ref={close} className="grid h-10 w-10 place-items-center" aria-label="Close cart" onClick={() => setDrawer(false)}><Icon name="close" /></button>
            </div>
            {lines.length === 0 ? (
              <div className="p-5">
                <p className="mb-4">Your cart is empty.</p>
                <Link href="/shop" className="btn btn-lime" onClick={() => setDrawer(false)}>Shop all</Link>
              </div>
            ) : (
              <>
                <ul className="flex-1 overflow-y-auto px-5">{lines.map((l) => <CartLine key={l.productId + l.size} line={l} />)}</ul>
                <div className="space-y-2 border-t border-black/10 p-5">
                  <p className="flex justify-between font-bold"><span>Subtotal</span><span>{formatINR(lines.reduce((n, l) => n + l.price * l.qty, 0))}</span></p>
                  <Link href="/checkout" className="btn btn-lime w-full" onClick={() => setDrawer(false)}>Checkout</Link>
                  <Link href="/cart" className="btn w-full border border-carbon" onClick={() => setDrawer(false)}>View cart</Link>
                </div>
              </>
            )}
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
