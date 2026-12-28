"use client";
import { create } from "zustand";
import { authApi, type AuthResult, type MessageResult } from "@/lib/auth/client";
import type { PublicUser, RegisterValues } from "@/lib/validation/auth";
import { isAdminRole } from "@/lib/supabase/roles";
import { useStore } from "./cart-store";
import { useAppStore } from "./admin-store";

interface AuthState {
  user: PublicUser | null;
  checked: boolean;
  load: () => Promise<void>;
  register: (v: RegisterValues) => Promise<AuthResult>;
  login: (email: string, password: string) => Promise<AuthResult>;
  resendConfirmation: (email: string) => Promise<MessageResult>;
  requestPasswordReset: (email: string) => Promise<MessageResult>;
  updatePassword: (password: string) => Promise<MessageResult>;
  logout: () => Promise<void>;
}

function syncAdminSessionState(user: PublicUser | null) {
  if (!user || !isAdminRole(user.role)) {
    if (typeof window !== "undefined") {
      window.localStorage.removeItem("whell-session");
    }
    if (useAppStore.getState().session !== null) {
      useAppStore.setState({ session: null });
    }
  }
}

export const useAuth = create<AuthState>((set) => {
  const signedIn = (r: AuthResult) => {
    if (r.user) {
      syncAdminSessionState(r.user);
      set({ user: r.user, checked: true });
    }
    return r;
  };
  return {
    user: null,
    checked: false,
    load: async () => {
      const user = (await authApi.me()).user;
      syncAdminSessionState(user);
      set({ user, checked: true });
    },
    register: async (v) => signedIn(await authApi.register(v)),
    login: async (email, password) => signedIn(await authApi.login(email, password)),
    resendConfirmation: (email) => authApi.resendConfirmation(email),
    requestPasswordReset: (email) => authApi.requestPasswordReset(email),
    updatePassword: (password) => authApi.updatePassword(password),
    logout: async () => {
      const r = await authApi.logout();
      if (r.error) return;
      useStore.getState().saveProfile(null);
      syncAdminSessionState(null);
      set({ user: null, checked: true });
    },
  };
});
