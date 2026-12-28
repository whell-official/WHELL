"use client";
import { create } from "zustand";
import { persist } from "zustand/middleware";
import { getProductById } from "@/lib/products";
import type { CheckoutValues } from "@/lib/validation/checkout";

export const MAX_QTY = 5;

export interface CartItem {
  productId: string;
  size: string;
  qty: number;
}

export interface DemoOrder {
  id: string;
  createdAt: string;
  owner?: string;
  customer: CheckoutValues;
  subtotal: number;
  items: { productId: string; name: string; size: string; qty: number; price: number; image: string }[];
}

export interface LocalReview {
  name: string;
  text: string;
  image?: string;
  productId: string;
  createdAt: string;
}

interface StoreState {
  ready: boolean;
  drawerOpen: boolean;
  items: CartItem[];
  wishlist: string[];
  orders: DemoOrder[];
  profile: CheckoutValues | null;
  subscribers: string[];
  reviews: LocalReview[];
  reviewMode: "review" | "photo" | null;
  setDrawer: (open: boolean) => void;
  add: (productId: string, size: string) => void;
  setQty: (productId: string, size: string, qty: number) => void;
  remove: (productId: string, size: string) => void;
  toggleWish: (productId: string) => void;
  saveProfile: (profile: CheckoutValues | null) => void;
  placeOrder: (customer: CheckoutValues, owner?: string) => DemoOrder | null;
  subscribe: (email: string) => void;
  setReviewMode: (mode: "review" | "photo" | null) => void;
  addReview: (r: Omit<LocalReview, "createdAt">) => void;
}

export function cartLines(items: CartItem[]) {
  return items.flatMap((i) => {
    const product = getProductById(i.productId);
    if (!product || product.price === null) return [];
    return [{ ...i, product, price: product.price }];
  });
}

export const useStore = create<StoreState>()(
  persist(
    (set, get) => ({
      ready: false,
      drawerOpen: false,
      items: [],
      wishlist: [],
      orders: [],
      profile: null,
      subscribers: [],
      reviews: [],
      reviewMode: null,
      setDrawer: (drawerOpen) => set({ drawerOpen }),
      add: (productId, size) => {
        const product = getProductById(productId);
        if (!product || product.price === null) return;
        const max = Math.min(MAX_QTY, product.stock[size] ?? 0);
        if (max < 1) return;
        set((s) => {
          const idx = s.items.findIndex((i) => i.productId === productId && i.size === size);
          const next = [...s.items];
          if (idx >= 0) next[idx] = { ...next[idx], qty: Math.min(max, next[idx].qty + 1) };
          else next.push({ productId, size, qty: 1 });
          return { items: next, drawerOpen: true };
        });
      },
      setQty: (productId, size, qty) => {
        const product = getProductById(productId);
        const max = product ? Math.min(MAX_QTY, product.stock[size] ?? 0) : MAX_QTY;
        const clamped = Math.max(1, Math.min(max, qty));
        set((s) => ({
          items: s.items.map((i) =>
            i.productId === productId && i.size === size ? { ...i, qty: clamped } : i
          ),
        }));
      },
      remove: (productId, size) =>
        set((s) => ({
          items: s.items.filter((i) => !(i.productId === productId && i.size === size)),
        })),
      toggleWish: (productId) =>
        set((s) => ({
          wishlist: s.wishlist.includes(productId)
            ? s.wishlist.filter((id) => id !== productId)
            : [...s.wishlist, productId],
        })),
      saveProfile: (profile) => set({ profile }),
      placeOrder: (customer, owner) => {
        const lines = cartLines(get().items);
        if (!lines.length) return null;
        const order: DemoOrder = {
          id: `DEMO-${Date.now().toString(36).toUpperCase()}`,
          createdAt: new Date().toISOString(),
          owner,
          customer,
          subtotal: lines.reduce((n, l) => n + l.price * l.qty, 0),
          items: lines.map((l) => ({
            productId: l.productId,
            name: l.product.name,
            size: l.size,
            qty: l.qty,
            price: l.price,
            image: l.product.posterUrl,
          })),
        };
        set((s) => ({
          orders: [order, ...s.orders],
          items: [],
          profile: customer,
        }));
        return order;
      },
      subscribe: (email) =>
        set((s) => ({
          subscribers: s.subscribers.includes(email) ? s.subscribers : [...s.subscribers, email],
        })),
      setReviewMode: (reviewMode) => set({ reviewMode }),
      addReview: (r) =>
        set((s) => ({
          reviews: [{ ...r, createdAt: new Date().toISOString() }, ...s.reviews],
        })),
    }),
    {
      name: "whell-store-v1",
      skipHydration: true,
      partialize: (s) => ({
        items: s.items,
        wishlist: s.wishlist,
        orders: s.orders,
        profile: s.profile,
        subscribers: s.subscribers,
        reviews: s.reviews,
      }),
    }
  )
);
