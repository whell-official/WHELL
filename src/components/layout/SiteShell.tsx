"use client";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { useAuth } from "@/stores/auth-store";
import { AuthProvider } from "@/features/auth/AuthProvider";
import { isAdminRole } from "@/lib/supabase/roles";
import { useStore } from "@/stores/cart-store";
import { CartDrawer } from "@/components/cart/CartDrawer";
import { NewsletterSignup } from "@/components/shared/NewsletterSignup";
import { SiteHeader } from "./SiteHeader";
import { SiteFooter } from "./SiteFooter";

export function SiteShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  const user = useAuth((s) => s.user);
  useEffect(() => {
    Promise.resolve(useStore.persist.rehydrate()).then(() => useStore.setState({ ready: true }));
  }, []);
  if (path === "/account" && isAdminRole(user?.role)) return <AuthProvider>{children}</AuthProvider>;
  return (
    <AuthProvider>
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-50 focus:bg-lime focus:p-3"
        onClick={(e) => { e.preventDefault(); document.getElementById("main")?.focus(); }}>Skip to content</a>
      <SiteHeader />
      <main id="main" tabIndex={-1} className="min-h-[60vh] outline-none">{children}</main>
      {path === "/" && <NewsletterSignup />}
      <SiteFooter />
      <CartDrawer />
    </AuthProvider>
  );
}
