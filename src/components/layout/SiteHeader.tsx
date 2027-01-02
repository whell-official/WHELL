"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/stores/auth-store";
import { useStore } from "@/stores/cart-store";
import { isAdminRole } from "@/lib/supabase/roles";
import { getSite } from "@/lib/products";
import { Icon } from "@/components/shared/Icon";

export const Logo = () => {
  const site = getSite();
  const name = site?.storeName || "WHELL";
  return (
    <span className="display text-4xl font-black tracking-tight">{name}<sup className="ml-0.5 text-base">®</sup></span>
  );
};

function ProductSearch({ onDone }: { onDone?: () => void }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form role="search" className="flex h-10 items-center gap-2 rounded border border-white/30 bg-white/10 px-3"
      onSubmit={(e) => { e.preventDefault(); router.push(`/shop?q=${encodeURIComponent(q.trim())}`); onDone?.(); }}>
      <Icon name="search" size={16} />
      <input className="w-full bg-transparent text-sm text-white placeholder:text-white/60" aria-label="Search WHELL"
        placeholder="Search WHELL" value={q} onChange={(e) => setQ(e.target.value)} />
    </form>
  );
}

export function SiteHeader() {
  const [open, setOpen] = useState(false);
  const path = usePathname();
  const site = getSite();
  const links = site.navigation;
  const user = useAuth((s) => s.user);
  const count = useStore((s) => s.items.reduce((n, i) => n + i.qty, 0));
  const wishes = useStore((s) => s.wishlist.length);
  const setDrawer = useStore((s) => s.setDrawer);
  useEffect(() => setOpen(false), [path]);

  const badge = "absolute right-0 top-0 grid h-4 min-w-4 place-items-center rounded-full bg-lime px-1 text-[10px] font-bold text-carbon";
  const iconBtn = "relative grid h-11 w-10 place-items-center hover:text-lime";
  return (
    <header className="on-dark sticky top-0 z-30 bg-carbon text-white">
      <div className="wrap flex h-16 items-center gap-2 md:gap-10">
        <button className="-ml-2 grid h-11 w-10 place-items-center md:hidden" aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open} aria-controls="mobile-menu" onClick={() => setOpen(!open)}>
          <Icon name={open ? "close" : "menu"} />
        </button>
        <Link href="/" aria-label="WHELL home"><Logo /></Link>
        <nav aria-label="Main" className="hidden gap-8 md:flex">
          {links.map((l) => (
            <Link key={l.href} href={l.href} aria-current={path === l.href ? "page" : undefined}
              className="display border-b-2 border-transparent py-1 text-lg hover:border-lime aria-[current=page]:border-lime">{l.label}</Link>
          ))}
        </nav>
        <div className="ml-auto hidden w-56 lg:block"><ProductSearch /></div>
        <div className="ml-auto flex items-center gap-1 lg:ml-0">
          {!user && (
            <Link href="/login" className="display mr-1 hidden rounded border border-white/30 px-3 py-1 text-sm hover:border-lime hover:text-lime sm:inline-flex">
              Login
            </Link>
          )}
          {isAdminRole(user?.role) && (
            <Link href="/admin" className="display mr-1 hidden rounded bg-lime px-3 py-1 text-sm text-carbon hover:brightness-95 sm:inline-flex">
              Admin
            </Link>
          )}
          <Link href={user ? "/account" : "/login"} className={iconBtn} aria-label={user ? `Account, signed in as ${user.name}` : "Sign in or create account"}>
            <Icon name="user" />{user && <span className="absolute right-1 top-2 h-2.5 w-2.5 rounded-full bg-lime" />}
          </Link>
          <Link href="/wishlist" className={iconBtn} aria-label={`Wishlist, ${wishes} items`}>
            <Icon name="heart" />{wishes > 0 && <span className={badge}>{wishes}</span>}
          </Link>
          <button className={iconBtn} aria-label={`Open cart, ${count} items`} onClick={() => setDrawer(true)}>
            <Icon name="cart" /><span className={badge}>{count}</span>
          </button>
        </div>
      </div>
      {open && (
        <nav id="mobile-menu" aria-label="Mobile" className="wrap flex flex-col gap-1 border-t border-white/15 py-4 md:hidden">
          <ProductSearch onDone={() => setOpen(false)} />
          {[
            ...links,
            { href: "/support", label: "Support" },
            { href: user ? "/account" : "/login", label: user ? "My account" : "Login / Sign up" },
            ...(isAdminRole(user?.role) ? [{ href: "/admin", label: "Admin" }] : []),
          ].map((l) => (
            <Link key={l.href} href={l.href} className="display py-2 text-2xl" onClick={() => setOpen(false)}>{l.label}</Link>
          ))}
        </nav>
      )}
      <div className="wrap hidden pb-3 md:block lg:hidden"><ProductSearch /></div>
    </header>
  );
}
