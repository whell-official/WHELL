"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useStore } from "@/stores/cart-store";
import { useAuth } from "@/stores/auth-store";
import { formatINR } from "@/lib/products";
import { AuthForm } from "@/components/account/AuthForm";

export function AccountView() {
  const router = useRouter();
  const { user, checked, logout } = useAuth();
  const orders = useStore((s) => s.orders);
  if (!checked) return <p className="wrap py-10">Loading account…</p>;
  // signed-in users see their own orders; guests see guest orders only
  const mine = orders.filter((o) => o.owner === user?.email);

  const list = (
    <section className="mt-8">
      <h2 className="display text-3xl">{user ? "Your orders" : "Guest orders"}</h2>
      {mine.length ? (
        <ul className="mt-2">
          {mine.map((o) => (
            <li
              key={o.id}
              className="flex flex-wrap justify-between gap-2 border-b border-black/10 py-3"
            >
              <Link className="font-semibold underline" href={`/order-confirmation?id=${o.id}`}>
                {o.id}
              </Link>
              <span>{new Date(o.createdAt).toLocaleDateString("en-IN")}</span>
              <span>{formatINR(o.subtotal)} · Demo</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-2">
          No orders yet.{" "}
          <Link className="underline" href="/shop">
            Start shopping
          </Link>
        </p>
      )}
      <p className="mt-2 text-xs text-graphite">Demo orders are saved in this browser only.</p>
    </section>
  );

  if (!user) {
    return (
      <div className="wrap py-8">
        <AuthForm />
        <div className="mx-auto max-w-md">{mine.length > 0 && list}</div>
      </div>
    );
  }

  return (
    <div className="wrap max-w-3xl py-8">
      <h1 className="display text-5xl">Hi, {user.name.split(" ")[0]}.</h1>
      <div className="mt-4 rounded-lg bg-concrete p-4 text-sm">
        <p>
          <strong>{user.name}</strong>
        </p>
        <p>
          {user.email}
          {user.phone && ` · ${user.phone}`}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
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
      {list}
    </div>
  );
}
