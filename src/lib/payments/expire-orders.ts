import "server-only";
import { createServiceRoleClient } from "@/lib/supabase/service";

/**
 * Expires abandoned unpaid Razorpay test orders older than 30 minutes via
 * public.service_expire_abandoned_test_orders (service_role only, FOR UPDATE SKIP LOCKED).
 * Intended for a separately scheduled worker; not enabled automatically.
 */
export async function expireAbandonedTestOrders(limit = 50): Promise<{
  ok: boolean;
  expiredCount: number;
  error?: string;
}> {
  const serviceDb = createServiceRoleClient();
  if (!serviceDb) {
    return { ok: false, expiredCount: 0, error: "Service role client is not configured." };
  }

  const clampedLimit = Math.max(1, Math.min(Math.trunc(Number(limit) || 50), 200));

  const { data, error } = await serviceDb.rpc("service_expire_abandoned_test_orders", {
    p_limit: clampedLimit,
  });

  if (error) {
    return { ok: false, expiredCount: 0, error: "Failed to expire abandoned test orders." };
  }

  const res = (data ?? {}) as Record<string, unknown>;
  return {
    ok: Boolean(res.ok),
    expiredCount: typeof res.expired_count === "number" ? res.expired_count : 0,
  };
}
