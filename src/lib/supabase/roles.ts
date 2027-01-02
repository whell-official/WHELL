import type { SupabaseClient } from "@supabase/supabase-js";

export type AppRole = "customer" | "staff" | "admin" | "super_admin";

const VALID_ROLES = new Set<AppRole>(["customer", "staff", "admin", "super_admin"]);
const ADMIN_ROLES = new Set<AppRole>(["staff", "admin", "super_admin"]);

export function isAppRole(value: unknown): value is AppRole {
  return typeof value === "string" && VALID_ROLES.has(value as AppRole);
}

export function isAdminRole(role: AppRole | null | undefined): boolean {
  return Boolean(role && ADMIN_ROLES.has(role));
}

export function getRoleDestination(role: AppRole | null | undefined): string | null {
  if (!role || !VALID_ROLES.has(role)) return null;
  return isAdminRole(role) ? "/admin" : "/";
}

export function safeRedirectPath(raw: string | null | undefined): string | null {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return null;
  return raw;
}

/** Resolves the post-login destination from the verified database role + optional ?next=. */
export function resolveLoginRedirect(
  role: AppRole | null | undefined,
  nextParam: string | null | undefined
): string | null {
  const defaultDest = getRoleDestination(role);
  if (!defaultDest) return null;
  const candidate = safeRedirectPath(nextParam);
  if (!candidate) return defaultDest;
  return candidate;
}

/** Maps a verified Supabase RBAC role to the Command Center permission role. */
export function mapRoleToCommandCenter(role: AppRole): string {
  switch (role) {
    case "super_admin":
      return "SUPER_ADMIN";
    case "admin":
      return "STORE_MANAGER";
    case "staff":
      return "ORDER_MANAGER";
    default:
      return "ANALYST";
  }
}

export interface VerifiedRoleResult {
  role: AppRole;
  isActive: boolean;
}

/**
 * Fetches the authenticated user's active role from public.user_roles.
 * Fails closed (returns null) if the row is missing, inactive, or the query fails.
 * Never derives role from user_metadata, email domain, localStorage, or URL params.
 */
export async function fetchVerifiedRole(
  supabase: SupabaseClient,
  userId: string
): Promise<VerifiedRoleResult | null> {
  const { data, error } = await supabase
    .from("user_roles")
    .select("role, is_active")
    .eq("user_id", userId)
    .maybeSingle();

  if (error || !data || !data.is_active || !isAppRole(data.role)) {
    return null;
  }
  return { role: data.role, isActive: Boolean(data.is_active) };
}
