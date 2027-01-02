import { createHash } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { getRazorpayTestConfig, verifyWebhookSignature } from "@/lib/payments/razorpay";
import {
  applyCanonicalPaymentState,
  type CanonicalTransitionResult,
} from "@/lib/payments/payment-transitions";
import type { SupabaseClientLike } from "@/lib/services/types";

export const runtime = "nodejs";
const LEASE_SECONDS = 30;

export async function POST(req: NextRequest) {
  const config = getRazorpayTestConfig();
  if (!config || !config.webhookSecret) {
    return NextResponse.json(
      { ok: false, error: "Razorpay test webhook is not configured." },
      { status: 503 }
    );
  }

  const serviceDb = createServiceRoleClient();
  if (!serviceDb) {
    return NextResponse.json(
      { ok: false, error: "Server webhook persistence is not configured." },
      { status: 503 }
    );
  }

  const rawBody = await req.text();
  const signature = req.headers.get("x-razorpay-signature")?.trim() ?? "";

  if (
    !verifyWebhookSignature({
      rawBody,
      signature,
      webhookSecret: config.webhookSecret,
    })
  ) {
    return NextResponse.json({ ok: false, error: "Invalid webhook signature." }, { status: 401 });
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "Invalid JSON payload." }, { status: 400 });
  }

  const eventType = typeof payload.event === "string" ? payload.event : "";
  const payloadHash = createHash("sha256").update(rawBody).digest("hex");
  const eventId =
    req.headers.get("x-razorpay-event-id")?.trim() ||
    `${eventType}:${payloadHash.slice(0, 24)}`;

  const paymentEntity = (
    payload.payload as { payment?: { entity?: Record<string, unknown> } } | undefined
  )?.payment?.entity;
  const orderEntity = (
    payload.payload as { order?: { entity?: Record<string, unknown> } } | undefined
  )?.order?.entity;

  const razorpayOrderId =
    (typeof paymentEntity?.order_id === "string" && paymentEntity.order_id) ||
    (typeof orderEntity?.id === "string" && orderEntity.id) ||
    null;
  const razorpayPaymentId =
    typeof paymentEntity?.id === "string" ? paymentEntity.id : null;

  const db = serviceDb as unknown as SupabaseClientLike;

  const { data: claimData, error: claimErr } = await db.rpc(
    "service_claim_razorpay_webhook_event",
    {
      p_event_id: eventId,
      p_event_type: eventType || "unknown",
      p_razorpay_order_id: razorpayOrderId,
      p_razorpay_payment_id: razorpayPaymentId,
      p_payload_hash: payloadHash,
      p_lease_seconds: LEASE_SECONDS,
    }
  );

  if (claimErr || !claimData) {
    return NextResponse.json({ ok: false, error: "Could not claim webhook event." }, { status: 500 });
  }

  const claim = claimData as Record<string, unknown>;
  if (claim.outcome === "duplicate") {
    return NextResponse.json({ ok: true, duplicate: true });
  }
  if (claim.outcome === "locked") {
    return NextResponse.json(
      { ok: false, error: "Webhook event is currently being processed." },
      { status: 409 }
    );
  }

  const leaseToken = typeof claim.lease_token === "string" ? claim.lease_token : "";
  if (claim.outcome !== "claimed" || !leaseToken) {
    return NextResponse.json({ ok: false, error: "Invalid webhook lease state." }, { status: 500 });
  }

  const markProcessed = async (): Promise<boolean> => {
    const { data: updated } = await db
      .from("payment_webhook_events")
      .update({ status: "processed", locked_until: null, lease_token: null, last_error: null })
      .eq("event_id", eventId)
      .eq("status", "processing")
      .eq("lease_token", leaseToken)
      .select("id");
    return Array.isArray(updated) && updated.length > 0;
  };

  const markFailed = async (errMsg: string): Promise<boolean> => {
    const { data: updated } = await db
      .from("payment_webhook_events")
      .update({
        status: "failed",
        locked_until: null,
        lease_token: null,
        last_error: errMsg.slice(0, 240),
      })
      .eq("event_id", eventId)
      .eq("status", "processing")
      .eq("lease_token", leaseToken)
      .select("id");
    return Array.isArray(updated) && updated.length > 0;
  };

  if (!razorpayOrderId) {
    const finalized = await markProcessed();
    if (!finalized) {
      return NextResponse.json({ ok: false, error: "Stale webhook lease rejected." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, ignored: true });
  }

  let transition: CanonicalTransitionResult | null = null;

  if (eventType === "payment.captured" || eventType === "order.paid") {
    const { data: attempt } = await db
      .from("payment_attempts")
      .select("amount_paise, currency")
      .eq("razorpay_order_id", razorpayOrderId)
      .maybeSingle();

    if (!attempt) {
      const finalized = await markProcessed();
      if (!finalized) {
        return NextResponse.json({ ok: false, error: "Stale webhook lease rejected." }, { status: 409 });
      }
      return NextResponse.json({ ok: true, ignored: true });
    }

    const evtAmount = Number(paymentEntity?.amount ?? orderEntity?.amount_paid ?? orderEntity?.amount ?? 0);
    const evtCurrency = String(paymentEntity?.currency ?? orderEntity?.currency ?? "");
    if (evtAmount !== Number(attempt.amount_paise) || evtCurrency !== "INR") {
      await applyCanonicalPaymentState({
        supabase: db,
        razorpayOrderId,
        razorpayPaymentId,
        targetStatus: "failed",
        failureReason: "Webhook amount or currency mismatch.",
        source: "webhook",
      });
      const finalized = await markProcessed();
      if (!finalized) {
        return NextResponse.json({ ok: false, error: "Stale webhook lease rejected." }, { status: 409 });
      }
      return NextResponse.json({ ok: false, error: "Webhook amount mismatch." }, { status: 422 });
    }

    transition = await applyCanonicalPaymentState({
      supabase: db,
      razorpayOrderId,
      razorpayPaymentId,
      targetStatus: "captured",
      source: "webhook",
    });
  } else if (eventType === "payment.failed") {
    const reason =
      typeof paymentEntity?.error_description === "string"
        ? paymentEntity.error_description
        : "Payment failed.";
    transition = await applyCanonicalPaymentState({
      supabase: db,
      razorpayOrderId,
      razorpayPaymentId,
      targetStatus: "failed",
      failureReason: reason,
      source: "webhook",
    });
  } else {
    const finalized = await markProcessed();
    if (!finalized) {
      return NextResponse.json({ ok: false, error: "Stale webhook lease rejected." }, { status: 409 });
    }
    return NextResponse.json({ ok: true, ignored: true });
  }

  if (transition && !transition.ok && !transition.lateCaptureAfterCancellation) {
    const msg = transition.error || "Payment state transition failed.";
    const updated = await markFailed(msg);
    if (!updated) {
      return NextResponse.json({ ok: false, error: "Stale webhook lease rejected." }, { status: 409 });
    }
    return NextResponse.json({ ok: false, error: msg }, { status: 500 });
  }

  const finalized = await markProcessed();
  if (!finalized) {
    return NextResponse.json({ ok: false, error: "Stale webhook lease rejected." }, { status: 409 });
  }
  return NextResponse.json({ ok: true });
}
