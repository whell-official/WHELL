"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "@/stores/cart-store";
import { useAuth } from "@/stores/auth-store";
import { isAdminRole } from "@/lib/supabase/roles";
import { formatINR } from "@/lib/products";
import { AuthForm } from "@/components/account/AuthForm";
import { Icon } from "@/components/shared/Icon";

interface PaymentAttemptRow {
  id: string;
  order_id: string;
  razorpay_order_id: string;
  razorpay_payment_id?: string | null;
  amount_paise: number;
  status: string;
  mode: string;
  verified_at?: string | null;
  created_at: string;
}

export function AccountView() {
  const router = useRouter();
  const { user, checked, logout } = useAuth();
  const orders = useStore((s) => s.orders);
  const cartCount = useStore((s) => s.items.reduce((n, i) => n + i.qty, 0));
  const wishCount = useStore((s) => s.wishlist.length);
  const [attempts, setAttempts] = useState<PaymentAttemptRow[]>([]);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    fetch("/api/payments/razorpay/attempts", { cache: "no-store" })
      .then((r) => r.json())
      .then((d) => {
        if (!cancelled && d?.ok && Array.isArray(d.items)) {
          setAttempts(d.items);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [user]);

  if (!checked) {
    return (
      <div className="wrap max-w-4xl py-12">
        <div className="h-8 w-48 animate-pulse rounded bg-concrete" />
        <div className="mt-6 h-32 animate-pulse rounded-lg bg-concrete" />
      </div>
    );
  }

  const mine = orders.filter((o) => o.owner === user?.email);

  const ordersSection = (
    <section className="mt-8 rounded-lg border border-black/10 bg-white p-6">
      <div className="flex items-center justify-between gap-3 border-b border-black/10 pb-3">
        <h2 className="display text-3xl">{user ? "Order history" : "Guest orders"}</h2>
        <Link href="/shop" className="text-sm font-semibold underline hover:text-graphite">
          Browse drops
        </Link>
      </div>
      {mine.length ? (
        <ul className="divide-y divide-black/10">
          {mine.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-4 text-sm">
              <div>
                <Link className="font-bold underline" href={`/order-confirmation?id=${o.id}`}>
                  {o.id}
                </Link>
                <p className="mt-0.5 text-xs text-graphite">
                  {new Date(o.createdAt).toLocaleDateString("en-IN", {
                    day: "numeric",
                    month: "short",
                    year: "numeric",
                  })}
                </p>
              </div>
              <div className="flex items-center gap-3">
                <span className="rounded-full bg-concrete px-3 py-1 text-xs font-semibold uppercase tracking-wider">
                  Demo order
                </span>
                <span className="font-bold">{formatINR(o.subtotal)}</span>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className="py-8 text-center">
          <p className="text-sm text-graphite">You haven&apos;t placed any orders yet.</p>
          <Link href="/shop" className="btn btn-lime mt-4">
            Shop all drops <Icon name="arrow" />
          </Link>
        </div>
      )}
    </section>
  );

  if (!user) {
    return (
      <div className="wrap py-8">
        <AuthForm />
        <div className="mx-auto max-w-md">{mine.length > 0 && ordersSection}</div>
      </div>
    );
  }

  const firstName = user.name.split(" ")[0] || "Member";
  const canAccessAdmin = isAdminRole(user.role);

  return (
    <div className="wrap max-w-4xl py-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-widest text-graphite">Member account</p>
          <h1 className="display mt-1 text-5xl">Hi, {firstName}.</h1>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canAccessAdmin && (
            <Link href="/admin" className="btn btn-lime">
              Admin Command Center <Icon name="arrow" />
            </Link>
          )}
          <button
            type="button"
            className="btn btn-dark"
            onClick={async () => {
              await logout();
              router.replace("/login");
              router.refresh();
            }}
          >
            Sign out
          </button>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <section className="rounded-lg border border-black/10 bg-concrete/60 p-5">
          <p className="text-xs font-bold uppercase tracking-widest text-graphite">Profile details</p>
          <p className="mt-2 text-lg font-bold">{user.name}</p>
          <p className="mt-1 text-sm text-graphite">{user.email}</p>
          {user.phone && <p className="mt-0.5 text-sm text-graphite">{user.phone}</p>}
        </section>

        <section className="grid grid-cols-2 gap-3">
          <Link
            href="/wishlist"
            className="flex flex-col justify-between rounded-lg border border-black/10 bg-white p-4 transition hover:border-carbon"
          >
            <span className="text-xs font-bold uppercase tracking-widest text-graphite">Wishlist</span>
            <span className="display mt-2 text-3xl">{wishCount} saved</span>
          </Link>
          <Link
            href="/cart"
            className="flex flex-col justify-between rounded-lg border border-black/10 bg-white p-4 transition hover:border-carbon"
          >
            <span className="text-xs font-bold uppercase tracking-widest text-graphite">Bag</span>
            <span className="display mt-2 text-3xl">{cartCount} items</span>
          </Link>
          <Link
            href="/shop"
            className="flex items-center justify-between rounded-lg border border-black/10 bg-white px-4 py-3 text-sm font-bold transition hover:border-carbon"
          >
            Shop all <Icon name="arrow" size={16} />
          </Link>
          <Link
            href="/support"
            className="flex items-center justify-between rounded-lg border border-black/10 bg-white px-4 py-3 text-sm font-bold transition hover:border-carbon"
          >
            Support <Icon name="arrow" size={16} />
          </Link>
        </section>
      </div>

      {ordersSection}
      {user && attempts.length > 0 && (
        <section className="mt-6 rounded-lg border border-black/10 bg-white p-6">
          <div className="flex items-center justify-between border-b border-black/10 pb-3">
            <h2 className="display text-2xl">Test payment history</h2>
            <span className="rounded bg-lime px-2 py-0.5 text-xs font-bold uppercase text-carbon">TEST MODE</span>
          </div>
          <ul className="divide-y divide-black/10">
            {attempts.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                <div>
                  <p className="font-mono text-xs font-semibold">{a.razorpay_payment_id || a.razorpay_order_id}</p>
                  <p className="text-xs text-graphite">
                    {new Date(a.verified_at || a.created_at).toLocaleString("en-IN")}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="rounded-full bg-concrete px-2.5 py-0.5 text-xs font-semibold uppercase">
                    {a.status}
                  </span>
                  <span className="font-bold">{formatINR(Math.round(a.amount_paise / 100))}</span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
