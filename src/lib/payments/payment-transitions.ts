import "server-only";
import type { SupabaseClientLike } from "@/lib/services/types";

export type PaymentAttemptStatus =
  | "created"
  | "pending"
  | "authorized"
  | "captured"
  | "failed"
  | "cancelled"
  | "expired"
  | "refunded";

export interface CanonicalTransitionInput {
  supabase: SupabaseClientLike;
  razorpayOrderId: string;
  razorpayPaymentId?: string | null;
  targetStatus: "captured" | "failed" | "authorized" | "cancelled";
  failureReason?: string | null;
  source: "verify" | "webhook";
  actorId?: string | null;
}

export interface CanonicalTransitionResult {
  ok: boolean;
  alreadyCaptured?: boolean;
  lateCaptureAfterCancellation?: boolean;
  orderId?: string;
  orderNumber?: string;
  paymentStatus?: string;
  error?: string;
}

/**
 * Canonical payment state transition used by both Checkout verification and Razorpay webhooks.
 * Strictly delegates to the atomic PostgreSQL RPC public.service_transition_razorpay_test_payment
 * (service_role only, FOR UPDATE lock order: orders -> payment_attempts).
 * Never falls back to non-atomic client-side updates.
 */
export async function applyCanonicalPaymentState(
  input: CanonicalTransitionInput
): Promise<CanonicalTransitionResult> {
  if (typeof input.supabase?.rpc !== "function") {
    return { ok: false, error: "Atomic payment transition RPC is unavailable." };
  }

  const { data: rpcData, error: rpcErr } = await input.supabase.rpc(
    "service_transition_razorpay_test_payment",
    {
      p_razorpay_order_id: input.razorpayOrderId,
      p_razorpay_payment_id: input.razorpayPaymentId ?? null,
      p_target_status: input.targetStatus,
      p_failure_reason: input.failureReason ?? null,
      p_source: input.source,
      p_actor_id: input.actorId ?? null,
    }
  );

  if (rpcErr) {
    return { ok: false, error: "Could not apply atomic payment state transition." };
  }

  const res = (rpcData ?? {}) as Record<string, unknown>;
  return {
    ok: Boolean(res.ok),
    alreadyCaptured: Boolean(res.already_captured),
    lateCaptureAfterCancellation: Boolean(res.late_capture_after_cancellation),
    orderId: typeof res.order_id === "string" ? res.order_id : undefined,
    orderNumber: typeof res.order_number === "string" ? res.order_number : undefined,
    paymentStatus: typeof res.payment_status === "string" ? res.payment_status : undefined,
    error: typeof res.error === "string" ? res.error : undefined,
  };
}
