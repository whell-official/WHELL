import "server-only";
import { NextResponse, type NextRequest } from "next/server";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, isAdminRole, type AppRole } from "@/lib/supabase/roles";

export interface AuthenticatedMediaActor {
  supabase: SupabaseClient;
  userId: string;
  email: string;
  role: AppRole;
}

const ADMIN_MUTATION_ROLES = new Set<AppRole>(["admin", "super_admin"]);
const memoryHits = new Map<string, { n: number; until: number }>();

export function jsonError(message: string, status = 400, code?: string) {
  return NextResponse.json(
    { ok: false, error: message, ...(code ? { code } : {}) },
    { status }
  );
}

/**
 * Validates same-origin JSON requests for mutation endpoints.
 */
export function isSameOriginJsonRequest(req: NextRequest): boolean {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!origin || !host) return false;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/**
 * Fast in-memory burst limiter (paired with DB-backed pending-upload quotas on mutations).
 */
export function checkMemoryRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const entry = memoryHits.get(key);
  if (!entry || entry.until < now) {
    memoryHits.set(key, { n: 1, until: now + windowMs });
    return true;
  }
  entry.n += 1;
  return entry.n <= maxRequests;
}

/**
 * Enforces Supabase authentication and verified database RBAC for media APIs.
 * - Mutations require `admin` or `super_admin`.
 * - Read-only routes with `allowStaffRead: true` also allow `staff`.
 */
export async function requireMediaActor(options?: {
  allowStaffRead?: boolean;
}): Promise<{ ok: true; actor: AuthenticatedMediaActor } | { ok: false; response: NextResponse }> {
  if (!isSupabaseConfigured()) {
    return { ok: false, response: jsonError("Media service is not configured.", 503, "NOT_CONFIGURED") };
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return { ok: false, response: jsonError("Authentication required.", 401, "UNAUTHORIZED") };
  }

  const verified = await fetchVerifiedRole(supabase, authData.user.id);
  if (!verified) {
    return { ok: false, response: jsonError("Account does not have an active role.", 403, "FORBIDDEN") };
  }

  const allowed = options?.allowStaffRead
    ? isAdminRole(verified.role)
    : ADMIN_MUTATION_ROLES.has(verified.role);

  if (!allowed) {
    return { ok: false, response: jsonError("Insufficient permissions for media operation.", 403, "FORBIDDEN") };
  }

  return {
    ok: true,
    actor: {
      supabase,
      userId: authData.user.id,
      email: authData.user.email ?? "",
      role: verified.role,
    },
  };
}

/**
 * Records security-sensitive media operations in `public.audit_logs`.
 */
export async function recordMediaAudit(
  actor: AuthenticatedMediaActor,
  action: string,
  resource: string,
  details: Record<string, unknown>
): Promise<void> {
  try {
    await actor.supabase.from("audit_logs").insert({
      actor_id: actor.userId,
      actor_email: actor.email,
      action,
      resource,
      details,
    });
  } catch {
    // Audit logging must not leak internal errors to the client.
  }
}
