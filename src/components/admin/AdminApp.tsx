"use client";
import "@/components/admin/admin.css";
import { Suspense, useEffect, useState } from "react";
import NextLink from "next/link";
import { AppShell, LoginGate, ThemeController } from "@/components/admin/layout";
import { useLocation } from "@/components/admin/router";
import { can, useAppStore } from "@/stores/admin-store";
import { useAuth } from "@/stores/auth-store";
import { isAdminRole } from "@/lib/supabase/roles";
import { Button, EmptyState, PageHeader } from "@/components/admin/ui";
import Dashboard from "@/components/admin/pages/Dashboard";
import Products from "@/components/admin/pages/Products";
import Studio3D from "@/components/admin/pages/Studio3D";
import LayerEditor from "@/components/admin/pages/LayerEditor";
import GalleryManager from "@/components/admin/pages/GalleryManager";
import ThemeStudio from "@/components/admin/pages/ThemeStudio";
import WebsiteBuilder from "@/components/admin/pages/WebsiteBuilder";
import { Collections, Orders, Inventory, Customers, Returns, LiveActivity } from "@/components/admin/pages/Commerce";
import { Discounts, Campaigns, Reviews, Segments, Marketing } from "@/components/admin/pages/Growth";
import { Analytics, Reports, Assistant } from "@/components/admin/pages/Intelligence";
import { Team, Roles, Integrations, AuditLogs, SettingsPage, NotificationCenter, Automations, MediaLibrary } from "@/components/admin/pages/Admin";

function Guard({ permission, children }: { permission: string; children: React.ReactNode }) {
  const session = useAppStore((s) => s.session);
  if (!can(session, permission)) {
    return (
      <div className="animate-in">
        <PageHeader
          eyebrow="Access control"
          title="Access denied"
          description="Your role does not include permission to view this workspace."
        />
        <EmptyState
          title={`Missing permission: ${permission}`}
          description="Ask a super admin to update your role. The backend enforces the same permission."
          action={
            <Button variant="primary" onClick={() => window.history.back()}>
              Go back
            </Button>
          }
        />
      </div>
    );
  }
  return <>{children}</>;
}

function ActivePage() {
  const { pathname } = useLocation();
  switch (pathname) {
    case "/":
      return <Guard permission="analytics.read"><Dashboard /></Guard>;
    case "/live":
      return <Guard permission="analytics.read"><LiveActivity /></Guard>;
    case "/products":
      return <Guard permission="products.read"><Products /></Guard>;
    case "/collections":
      return <Guard permission="collections.read"><Collections /></Guard>;
    case "/drops":
      return <Guard permission="drops.read"><Collections /></Guard>;
    case "/inventory":
      return <Guard permission="inventory.read"><Inventory /></Guard>;
    case "/orders":
      return <Guard permission="orders.read"><Orders /></Guard>;
    case "/returns":
      return <Guard permission="returns.read"><Returns /></Guard>;
    case "/customers":
      return <Guard permission="customers.read"><Customers /></Guard>;
    case "/studio/3d":
      return <Guard permission="products.read"><Studio3D /></Guard>;
    case "/studio/layers":
      return <Guard permission="products.read"><LayerEditor /></Guard>;
    case "/studio/gallery":
      return <Guard permission="products.read"><GalleryManager /></Guard>;
    case "/studio/themes":
      return <Guard permission="products.read"><ThemeStudio /></Guard>;
    case "/media":
      return <Guard permission="media.read"><MediaLibrary /></Guard>;
    case "/website":
      return <Guard permission="website.read"><WebsiteBuilder /></Guard>;
    case "/marketing":
      return <Guard permission="campaigns.read"><Marketing /></Guard>;
    case "/discounts":
      return <Guard permission="discounts.read"><Discounts /></Guard>;
    case "/campaigns":
      return <Guard permission="campaigns.read"><Campaigns /></Guard>;
    case "/reviews":
      return <Guard permission="reviews.read"><Reviews /></Guard>;
    case "/segments":
      return <Guard permission="customers.read"><Segments /></Guard>;
    case "/analytics":
      return <Guard permission="analytics.read"><Analytics /></Guard>;
    case "/reports":
      return <Guard permission="reports.read"><Reports /></Guard>;
    case "/assistant":
      return <Guard permission="analytics.read"><Assistant /></Guard>;
    case "/team":
      return <Guard permission="users.manage"><Team /></Guard>;
    case "/roles":
      return <Guard permission="users.manage"><Roles /></Guard>;
    case "/integrations":
      return <Guard permission="integrations.read"><Integrations /></Guard>;
    case "/automations":
      return <Guard permission="automations.read"><Automations /></Guard>;
    case "/audit":
      return <Guard permission="audit.read"><AuditLogs /></Guard>;
    case "/settings":
      return <Guard permission="settings.read"><SettingsPage /></Guard>;
    case "/notifications":
      return <Guard permission="analytics.read"><NotificationCenter /></Guard>;
    default:
      return <Guard permission="analytics.read"><Dashboard /></Guard>;
  }
}

export function AdminApp() {
  const [mounted, setMounted] = useState(false);
  const session = useAppStore((s) => s.session);
  const authUser = useAuth((s) => s.user);
  const authChecked = useAuth((s) => s.checked);

  useEffect(() => {
    setMounted(true);
    const sync = () => window.dispatchEvent(new StorageEvent("storage", { key: "whell-command-center-v1" }));
    window.addEventListener("whell-sync", sync);
    return () => window.removeEventListener("whell-sync", sync);
  }, []);

  if (!mounted) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-xs text-[var(--muted)]">
        Loading WHELL Command Center…
      </div>
    );
  }

  if (authChecked && (!authUser || !isAdminRole(authUser.role))) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-6 text-[var(--text)]">
        <div className="card max-w-md space-y-4 p-8 text-center">
          <p className="font-mono text-[10px] uppercase tracking-[.2em] text-[var(--error)]">
            403 · Access revoked
          </p>
          <h1 className="font-display text-2xl font-semibold">Administrator session ended</h1>
          <p className="text-sm text-[var(--muted)]">
            Your administrator access is no longer active. Sign in again with an authorized account.
          </p>
          <div className="flex justify-center gap-2 pt-2">
            <NextLink href="/login" className="btn btn-primary btn-md">
              Sign in
            </NextLink>
            <NextLink href="/" className="btn btn-secondary btn-md">
              Back to store
            </NextLink>
          </div>
        </div>
      </div>
    );
  }

  return (
    <>
      <ThemeController />
      {session ? (
        <Suspense
          fallback={
            <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-xs text-[var(--muted)]">
              Loading workspace…
            </div>
          }
        >
          <AppShell>
            <ActivePage />
          </AppShell>
        </Suspense>
      ) : (
        <LoginGate />
      )}
    </>
  );
}
