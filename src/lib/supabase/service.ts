import "server-only";
import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./env";

/**
 * Server-only service-role Supabase client for privileged server workflows
 * (e.g. Razorpay webhook processing and canonical payment state transitions).
 * Never import in client components or expose SUPABASE_SERVICE_ROLE_KEY.
 */
export function createServiceRoleClient() {
  const { url } = getSupabaseEnv();
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ?? "";
  if (!url || !serviceKey) {
    return null;
  }

  return createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
      detectSessionInUrl: false,
    },
  });
}
