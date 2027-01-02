import { NextResponse, type NextRequest } from "next/server";
import { checkMemoryRateLimit, isSameOriginJsonRequest } from "@/lib/auth/admin-api";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import {
  createRazorpayOrderOnApi,
  getRazorpayTestConfig,
  rupeesToPaise,
} from "@/lib/payments/razorpay";
import type { SupabaseClientLike } from "@/lib/services/types";

export const runtime = "nodejs";
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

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
    return NextResponse.json({ ok: false, error: "Please sign in to continue payment." }, { status: 401 });
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!checkMemoryRateLimit(`rzp-create:${authData.user.id}:${ip}`, 20, 60_000)) {
    return NextResponse.json({ ok: false, error: "Too many payment requests." }, { status: 429 });
  }

  const serviceDb = createServiceRoleClient();
  if (!serviceDb) {
    return NextResponse.json(
      { ok: false, error: "Server payment persistence is not configured." },
      { status: 503 }
    );
  }

  const body = await req.json().catch(() => null);
  const orderId = typeof body?.orderId === "string" ? body.orderId.trim() : "";
  if (!UUID_RE.test(orderId)) {
    return NextResponse.json({ ok: false, error: "Valid order ID is required." }, { status: 400 });
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id, order_number, user_id, subtotal, status, payment_status, is_demo")
    .eq("id", orderId)
    .maybeSingle();

  if (orderError || !order) {
    return NextResponse.json({ ok: false, error: "Order not found." }, { status: 404 });
  }
  if (order.user_id !== authData.user.id) {
    return NextResponse.json({ ok: false, error: "Order access denied." }, { status: 403 });
  }
  if (order.is_demo) {
    return NextResponse.json({ ok: false, error: "Demo orders cannot initialize gateway payments." }, { status: 400 });
  }
  if (order.status === "cancelled") {
    return NextResponse.json({ ok: false, error: "Cancelled orders cannot be paid." }, { status: 409 });
  }
  if (order.payment_status === "paid" || order.payment_status === "refunded") {
    return NextResponse.json({ ok: false, error: "This order is already settled." }, { status: 409 });
  }

  let amountPaise: number;
  try {
    amountPaise = rupeesToPaise(Number(order.subtotal));
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : "Invalid order amount." },
      { status: 400 }
    );
  }

  const db = serviceDb as unknown as SupabaseClientLike;
  const { data: existingAttempt } = await db
    .from("payment_attempts")
    .select("id, razorpay_order_id, amount_paise, currency, status")
    .eq("order_id", order.id)
    .in("status", ["created", "pending"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (
    existingAttempt &&
    Number(existingAttempt.amount_paise) === amountPaise &&
    existingAttempt.razorpay_order_id
  ) {
    return NextResponse.json({
      ok: true,
      mode: "test",
      keyId: config.keyId,
      razorpayOrderId: existingAttempt.razorpay_order_id,
      amountPaise,
      currency: "INR",
      orderId: order.id,
      orderNumber: order.order_number,
    });
  }

  let rzpOrder;
  try {
    rzpOrder = await createRazorpayOrderOnApi({
      config,
      amountPaise,
      receipt: String(order.order_number),
      notes: {
        whell_order_id: String(order.id),
        whell_order_number: String(order.order_number),
        mode: "test",
      },
    });
  } catch {
    return NextResponse.json(
      { ok: false, error: "Could not initialize test payment with Razorpay. Please retry." },
      { status: 502 }
    );
  }

  const { error: insertErr } = await db.from("payment_attempts").insert({
    order_id: order.id,
    user_id: authData.user.id,
    provider: "razorpay",
    mode: "test",
    razorpay_order_id: rzpOrder.id,
    amount_paise: amountPaise,
    currency: "INR",
    status: "created",
  });

  if (insertErr) {
    console.error(
      "[razorpay/create-order] payment_attempts insert failed:",
      (insertErr as { code?: string }).code ?? "unknown",
      (insertErr as { message?: string }).message ?? "unknown error"
    );
    return NextResponse.json(
      { ok: false, error: "Payment order created, but local persistence failed. Please retry." },
      { status: 500 }
    );
  }

  return NextResponse.json({
    ok: true,
    mode: "test",
    keyId: config.keyId,
    razorpayOrderId: rzpOrder.id,
    amountPaise,
    currency: "INR",
    orderId: order.id,
    orderNumber: order.order_number,
  });
}
