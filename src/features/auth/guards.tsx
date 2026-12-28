"use client";
import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/stores/auth-store";
import { isAdminRole, type AppRole } from "@/lib/supabase/roles";

function GuardFallback({ message }: { message: string }) {
  return <p className="wrap py-10 text-sm">{message}</p>;
}

export function ProtectedRoute({
  children,
  allowedRoles,
  redirectTo = "/login",
}: {
  children: ReactNode;
  allowedRoles?: AppRole[];
  redirectTo?: string;
}) {
  const router = useRouter();
  const { user, checked } = useAuth();

  useEffect(() => {
    if (!checked) return;
    if (!user) {
      router.replace(redirectTo);
      return;
    }
    if (allowedRoles && (!user.role || !allowedRoles.includes(user.role))) {
      router.replace("/account");
    }
  }, [checked, user, allowedRoles, redirectTo, router]);

  if (!checked) return <GuardFallback message="Verifying session…" />;
  if (!user) return <GuardFallback message="Redirecting to login…" />;
  if (allowedRoles && (!user.role || !allowedRoles.includes(user.role))) {
    return <GuardFallback message="Access denied for your role." />;
  }
  return <>{children}</>;
}

export function CustomerRouteGuard({ children }: { children: ReactNode }) {
  return <ProtectedRoute allowedRoles={["customer", "staff", "admin", "super_admin"]}>{children}</ProtectedRoute>;
}

export function StaffRouteGuard({ children }: { children: ReactNode }) {
  return <ProtectedRoute allowedRoles={["staff", "admin", "super_admin"]}>{children}</ProtectedRoute>;
}

export function AdminAuthGate({ children }: { children: ReactNode }) {
  const { user, checked } = useAuth();
  if (!checked) return <GuardFallback message="Checking authorization…" />;
  if (!user || !isAdminRole(user.role)) {
    return <GuardFallback message="Administrator access required." />;
  }
  return <>{children}</>;
}

export function SuperAdminRouteGuard({ children }: { children: ReactNode }) {
  return <ProtectedRoute allowedRoles={["super_admin"]}>{children}</ProtectedRoute>;
}
