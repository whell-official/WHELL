"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { useAuth } from "@/stores/auth-store";
import { useAppStore } from "@/stores/admin-store";

/**
 * Centralized session provider: keeps a single auth state listener
 * synchronized across storefront and Command Center without duplicate polling,
 * and revalidates trusted DB roles on tab focus to catch in-tab revocations.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const lastCheckRef = useRef(0);

  useEffect(() => {
    const revalidate = () => {
      const now = Date.now();
      if (now - lastCheckRef.current < 15_000) return;
      lastCheckRef.current = now;
      void useAuth.getState().load();
    };

    revalidate();

    if (!isSupabaseConfigured()) return;

    const supabase = createClient();
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        if (typeof window !== "undefined") {
          window.localStorage.removeItem("whell-session");
        }
        useAppStore.setState({ session: null });
        useAuth.setState({ user: null, checked: true });
        return;
      }
      if (event === "SIGNED_IN" || event === "TOKEN_REFRESHED" || event === "USER_UPDATED") {
        lastCheckRef.current = Date.now();
        void useAuth.getState().load();
      }
    });

    const onVisibility = () => {
      if (document.visibilityState === "visible") revalidate();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      subscription.unsubscribe();
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  return <>{children}</>;
}
