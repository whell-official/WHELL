import { NextResponse, type NextRequest } from "next/server";
import { checkMemoryRateLimit, isSameOriginJsonRequest } from "@/lib/auth/admin-api";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  fetchRazorpayPaymentOnApi,
  getRazorpayTestConfig,
  verifyCheckoutSignature,
} from "@/lib/payments/razorpay";
import { applyCanonicalPaymentState } from "@/lib/payments/payment-transitions";
import type { SupabaseClientLike } from "@/lib/services/types";

export const runtime = "nodejs";

export async function POST(req: NextRequest) {
  if (!isSameOriginJsonRequest(req)) {
    return NextResponse.json({ ok: false, error: "Request origin not allowed." }, { status: 403 });
  }
  if (!req.headers.get("content-type")?.startsWith("application/json")) {
    return NextResponse.json({ ok: false, error: "Expected application/json body." }, { status: 415 });
  }
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: false, error: "Order service is not configured." }, { status: 503 });
  }

  const config = getRazorpayTestConfig();
  if (!config) {
    return NextResponse.json(
      { ok: false, error: "Razorpay test mode is not configured." },
      { status: 503 }
    );
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkMemoryRateLimit(`rzp-verify:${authData.user.id}:${ip}`, 30, 60_000)) {
    return NextResponse.json({ ok: false, error: "Too many verification attempts." }, { status: 429 });
  }

  const serviceDb = createServiceRoleClient();
  if (!serviceDb) {
    return NextResponse.json(
      { ok: false, error: "Server payment verification is not configured." },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const razorpayOrderId =
    typeof body?.razorpay_order_id === "string" ? body.razorpay_order_id.trim() : "";
  const razorpayPaymentId =
    typeof body?.razorpay_payment_id === "string" ? body.razorpay_payment_id.trim() : "";
  const razorpaySignature =
    typeof body?.razorpay_signature === "string" ? body.razorpay_signature.trim() : "";

  if (!razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
    return NextResponse.json(
      { ok: false, error: "Missing Razorpay payment verification fields." },
      { status: 400 }
    );
  }

  const db = serviceDb as unknown as SupabaseClientLike;
  const { data: attempt, error: attemptErr } = await db
    .from("payment_attempts")
    .select("id, order_id, user_id, razorpay_order_id, amount_paise, currency, status")
    .eq("razorpay_order_id", razorpayOrderId)
    .maybeSingle();

  if (attemptErr || !attempt) {
    return NextResponse.json({ ok: false, error: "Payment attempt not found." }, { status: 404 });
  }
  if (attempt.user_id !== authData.user.id) {
    return NextResponse.json({ ok: false, error: "Order access denied." }, { status: 403 });
  }

  const sigValid = verifyCheckoutSignature({
    serverStoredRazorpayOrderId: String(attempt.razorpay_order_id),
    razorpayPaymentId,
    razorpaySignature,
    keySecret: config.keySecret,
  });

  if (!sigValid) {
    await applyCanonicalPaymentState({
      supabase: db,
      razorpayOrderId: String(attempt.razorpay_order_id),
      razorpayPaymentId,
      targetStatus: "failed",
      failureReason: "Invalid checkout signature.",
      source: "verify",
      actorId: authData.user.id,
    });
    return NextResponse.json({ ok: false, error: "Payment signature verification failed." }, { status: 400 });
  }

  let rzpPayment;
  try {
    rzpPayment = await fetchRazorpayPaymentOnApi({ config, paymentId: razorpayPaymentId });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not verify payment status with Razorpay. Please check your order shortly." },
      { status: 502 }
    );
  }

  if (
    rzpPayment.order_id !== String(attempt.razorpay_order_id) ||
    rzpPayment.currency !== "INR" ||
    Number(rzpPayment.amount) !== Number(attempt.amount_paise)
  ) {
    await applyCanonicalPaymentState({
      supabase: db,
      razorpayOrderId: String(attempt.razorpay_order_id),
      razorpayPaymentId,
      targetStatus: "failed",
      failureReason: "Payment amount, currency, or order reference mismatch.",
      source: "verify",
      actorId: authData.user.id,
    });
    return NextResponse.json(
      { ok: false, error: "Payment details do not match the authorized order." },
      { status: 422 }
    );
  }

  if (rzpPayment.status !== "captured") {
    const nextStatus = rzpPayment.status === "authorized" ? "authorized" : "failed";
    await applyCanonicalPaymentState({
      supabase: db,
      razorpayOrderId: String(attempt.razorpay_order_id),
      razorpayPaymentId,
      targetStatus: nextStatus,
      failureReason:
        nextStatus === "authorized"
          ? "Payment authorized and awaiting capture."
          : rzpPayment.error_description || "Payment was not captured.",
      source: "verify",
      actorId: authData.user.id,
    });
    return NextResponse.json(
      {
        ok: false,
        pending: nextStatus === "authorized",
        error:
          nextStatus === "authorized"
            ? "Payment is authorized and pending confirmation."
            : "Payment was not captured.",
      },
      { status: nextStatus === "authorized" ? 202 : 402 }
    );
  }

  const transition = await applyCanonicalPaymentState({
    supabase: db,
    razorpayOrderId: String(attempt.razorpay_order_id),
    razorpayPaymentId,
    targetStatus: "captured",
    source: "verify",
    actorId: authData.user.id,
  });

  if (!transition.ok) {
    return NextResponse.json(
      { ok: false, error: transition.error || "Could not finalize payment." },
      { status: transition.lateCaptureAfterCancellation ? 409 : 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: "test",
    orderId: transition.orderId,
    orderNumber: transition.orderNumber,
    paymentStatus: transition.paymentStatus,
    razorpayOrderId: attempt.razorpay_order_id,
    razorpayPaymentId,
  });
}
