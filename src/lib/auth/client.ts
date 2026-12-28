import type { User } from "@supabase/supabase-js";
import type { PublicUser, RegisterValues } from "@/lib/validation/auth";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, safeRedirectPath, type AppRole } from "@/lib/supabase/roles";

/** true only in the single-file preview, which has no server */
export const isDemoAuth = false;
export type AuthResult = {
  user: PublicUser | null;
  error?: string;
  needsConfirmation?: boolean;
  unconfirmedEmail?: string;
  notice?: string;
};
export type MessageResult = { ok: boolean; message: string };

function mapSupabaseUser(user: User, role: AppRole): PublicUser {
  const meta = user.user_metadata ?? {};
  const email = user.email ?? "";
  const rawName =
    (typeof meta.name === "string" && meta.name.trim()) ||
    (typeof meta.full_name === "string" && meta.full_name.trim()) ||
    email.split("@")[0];
  return {
    name: rawName,
    email,
    phone: typeof meta.phone === "string" ? meta.phone : "",
    updates: Boolean(meta.updates),
    role,
  };
}

async function call(action: string, body?: unknown): Promise<AuthResult> {
  try {
    const res = await fetch(
      `/api/auth/${action}`,
      body === undefined
        ? { cache: "no-store" }
        : {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          }
    );
    return await res.json();
  } catch {
    return {
      user: null,
      error: "Could not reach the server. Check your connection and try again.",
    };
  }
}

export const authApi = {
  me: async (): Promise<AuthResult> => {
    if (!isSupabaseConfigured()) return call("me");
    const supabase = createClient();
    const { data, error } = await supabase.auth.getUser();
    if (error || !data.user) return { user: null };
    const verified = await fetchVerifiedRole(supabase, data.user.id);
    if (!verified) return { user: null };
    return { user: mapSupabaseUser(data.user, verified.role) };
  },
  register: async (v: RegisterValues): Promise<AuthResult> => {
    if (!isSupabaseConfigured()) return call("register", v);
    const supabase = createClient();
    const email = v.email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signUp({
      email,
      password: v.password,
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/account`,
        // Display fields only. Roles are assigned exclusively by the database trigger.
        data: {
          name: v.name.trim(),
          phone: v.phone.trim(),
          updates: v.updates,
        },
      },
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("already registered") || msg.includes("already exists")) {
        return { user: null, error: "An account with this email already exists. Switch to Sign in instead." };
      }
      if (msg.includes("email rate limit") || error.code === "over_email_send_rate_limit") {
        return {
          user: null,
          error:
            "Email sending rate limit reached (Supabase free SMTP allows 2 emails/hour). Wait and retry, or configure Custom SMTP in Supabase Dashboard.",
        };
      }
      if (msg.includes("rate limit") || msg.includes("too many") || error.status === 429) {
        return { user: null, error: "Too many attempts. Please wait a minute and try again." };
      }
      if (msg.includes("password")) {
        return { user: null, error: error.message };
      }
      return { user: null, error: `Could not create account: ${error.message}` };
    }
    if (!data.session || !data.user) {
      return {
        user: null,
        needsConfirmation: true,
        unconfirmedEmail: email,
        notice: `Confirmation link sent to ${email}. Click the link in your inbox to activate your account, then sign in.`,
      };
    }
    const verified = await fetchVerifiedRole(supabase, data.user.id);
    if (!verified) {
      await supabase.auth.signOut();
      return {
        user: null,
        error: "Your account is missing an active role assignment. Please contact support.",
      };
    }
    return { user: mapSupabaseUser(data.user, verified.role) };
  },
  login: async (email: string, password: string): Promise<AuthResult> => {
    if (!isSupabaseConfigured()) return call("login", { email, password });
    const supabase = createClient();
    const cleanEmail = email.trim().toLowerCase();
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });
    if (error || !data.user) {
      const msg = error?.message.toLowerCase() ?? "";
      if (msg.includes("email not confirmed")) {
        return {
          user: null,
          needsConfirmation: true,
          unconfirmedEmail: cleanEmail,
          error: "Please confirm your email address before signing in.",
        };
      }
      if (msg.includes("rate limit") || msg.includes("too many")) {
        return { user: null, error: "Too many attempts. Please wait a minute and try again." };
      }
      return { user: null, error: "Invalid email or password." };
    }
    const verified = await fetchVerifiedRole(supabase, data.user.id);
    if (!verified) {
      await supabase.auth.signOut();
      return {
        user: null,
        error: "Access denied. Your account does not have an active authorized role.",
      };
    }
    return { user: mapSupabaseUser(data.user, verified.role) };
  },
  resendConfirmation: async (email: string): Promise<MessageResult> => {
    const safeMsg = "If that account is awaiting confirmation, a new link has been sent.";
    if (!isSupabaseConfigured()) {
      return { ok: false, message: "Email confirmation requires Supabase to be configured." };
    }
    const supabase = createClient();
    const { error } = await supabase.auth.resend({
      type: "signup",
      email: email.trim().toLowerCase(),
      options: {
        emailRedirectTo: `${window.location.origin}/auth/callback?next=/account`,
      },
    });
    if (error) {
      const msg = error.message.toLowerCase();
      if (msg.includes("email rate limit") || error.code === "over_email_send_rate_limit" || error.status === 429) {
        return {
          ok: false,
          message: "Email rate limit reached. Wait a bit before requesting another confirmation email.",
        };
      }
      if (msg.includes("rate limit")) {
        return { ok: false, message: "Please wait a minute before requesting another confirmation email." };
      }
    }
    return { ok: true, message: safeMsg };
  },
  requestPasswordReset: async (email: string): Promise<MessageResult> => {
    const safeMsg =
      "If an account exists for that email, a password recovery link has been sent.";
    if (!isSupabaseConfigured()) {
      return { ok: false, message: "Password recovery requires Supabase to be configured." };
    }
    const supabase = createClient();
    await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/auth/callback?next=/reset-password`,
    });
    // Always return the same neutral message to prevent email enumeration.
    return { ok: true, message: safeMsg };
  },
  updatePassword: async (password: string): Promise<MessageResult> => {
    if (!isSupabaseConfigured()) {
      return { ok: false, message: "Password recovery requires Supabase to be configured." };
    }
    const supabase = createClient();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) return { ok: false, message: "Could not update password. Your recovery link may have expired." };
    return { ok: true, message: "Password updated. You can now sign in with your new password." };
  },
  logout: async (): Promise<AuthResult> => {
    if (!isSupabaseConfigured()) return call("logout", {});
    const supabase = createClient();
    const { error } = await supabase.auth.signOut();
    if (error) return { user: null, error: "Could not sign out. Please try again." };
    return { user: null };
  },
  signInWithGoogle: async (nextPath?: string | null): Promise<{ ok: boolean; error?: string }> => {
    if (!isSupabaseConfigured()) {
      return { ok: false, error: "Google sign-in requires Supabase to be configured." };
    }
    const supabase = createClient();
    const safeNext = safeRedirectPath(nextPath) ?? "/account";
    const redirectTo = `${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`;
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo,
      },
    });
    if (error) {
      return { ok: false, error: "Could not start Google sign-in. Please try again." };
    }
    return { ok: true };
  },
};
