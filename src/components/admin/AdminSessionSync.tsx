"use client";
import { useEffect, useState, type ReactNode } from "react";
import { ROLE_PERMISSIONS, useAppStore } from "@/stores/admin-store";
import { mapRoleToCommandCenter, type AppRole } from "@/lib/supabase/roles";

export interface VerifiedAdminUser {
  name: string;
  email: string;
  role: AppRole;
}

export function AdminSessionSync({
  user,
  children,
}: {
  user: VerifiedAdminUser;
  children: ReactNode;
}) {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const mappedRole = mapRoleToCommandCenter(user.role);
    const session = {
      name: user.name,
      email: user.email,
      role: mappedRole,
      permissions: ROLE_PERMISSIONS[mappedRole] || ["analytics.read"],
      at: new Date().toISOString(),
      mode: "API" as const,
    };
    window.localStorage.setItem("whell-session", JSON.stringify(session));
    useAppStore.setState({ session });
    setReady(true);
  }, [user]);

  if (!ready) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] text-xs text-[var(--muted)]">
        Verifying session…
      </div>
    );
  }

  return <>{children}</>;
}
