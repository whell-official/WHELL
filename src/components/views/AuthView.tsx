"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/stores/auth-store";
import { getRoleDestination } from "@/lib/supabase/roles";
import { AuthForm } from "@/components/account/AuthForm";

export function AuthView({ mode }: { mode: "register" | "login" }) {
  const router = useRouter();
  const { user, checked } = useAuth();

  useEffect(() => {
    if (!checked || !user) return;
    const dest = getRoleDestination(user.role);
    if (dest) router.replace(dest);
  }, [checked, user, router]);

  if (checked && user) {
    return <p className="wrap py-10 text-sm">Redirecting…</p>;
  }

  return (
    <div className="wrap py-8">
      <AuthForm key={mode} initialMode={mode} />
    </div>
  );
}
