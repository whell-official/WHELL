import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";

export interface RazorpayTestConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
  mode: "test";
}

const TEST_KEY_ID_RE = /^rzp_test_[A-Za-z0-9]{8,40}$/;

/**
 * Strictly validates Razorpay TEST MODE credentials.
 * Fails closed (returns null) if credentials are missing, malformed, or live.
 */
export function getRazorpayTestConfig(): RazorpayTestConfig | null {
  const mode = process.env.RAZORPAY_MODE?.trim().toLowerCase() ?? "";
  const keyId = process.env.RAZORPAY_KEY_ID?.trim() ?? "";
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim() ?? "";
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() ?? "";

  if (mode !== "test") return null;
  if (!keyId || !keySecret) return null;
  if (!TEST_KEY_ID_RE.test(keyId)) return null;

  return {
    keyId,
    keySecret,
    webhookSecret,
    mode: "test",
  };
}

export function isRazorpayTestConfigured(): boolean {
  return getRazorpayTestConfig() !== null;
}

/**
 * Converts INR rupees to integer paise without floating-point drift.
 */
export function rupeesToPaise(amountInr: number): number {
  if (!Number.isFinite(amountInr) || amountInr <= 0) {
    throw new Error("Order amount must be greater than zero.");
  }
  const paise = Math.round(amountInr * 100);
  if (!Number.isSafeInteger(paise) || paise <= 0) {
    throw new Error("Invalid INR amount for paise conversion.");
  }
  return paise;
}

function safeHexEqual(expectedHex: string, actualHex: string): boolean {
  if (!/^[a-f0-9]+$/i.test(expectedHex) || !/^[a-f0-9]+$/i.test(actualHex)) {
    return false;
  }
  const a = Buffer.from(expectedHex.toLowerCase(), "utf8");
  const b = Buffer.from(actualHex.toLowerCase(), "utf8");
  if (a.length !== b.length || a.length === 0) return false;
  return timingSafeEqual(a, b);
}

/**
 * Verifies Razorpay Standard Checkout HMAC-SHA256 signature using the
 * server-stored Razorpay order ID (never trusting a client-supplied order ID).
 */
export function verifyCheckoutSignature(params: {
  serverStoredRazorpayOrderId: string;
  razorpayPaymentId: string;
  razorpaySignature: string;
  keySecret: string;
}): boolean {
  if (
    !params.serverStoredRazorpayOrderId ||
    !params.razorpayPaymentId ||
    !params.razorpaySignature ||
    !params.keySecret
  ) {
    return false;
  }
  const payload = `${params.serverStoredRazorpayOrderId}|${params.razorpayPaymentId}`;
  const expected = createHmac("sha256", params.keySecret).update(payload).digest("hex");
  return safeHexEqual(expected, params.razorpaySignature);
}

/**
 * Verifies Razorpay webhook X-Razorpay-Signature over the exact raw body.
 */
export function verifyWebhookSignature(params: {
  rawBody: string;
  signature: string;
  webhookSecret: string;
}): boolean {
  if (!params.rawBody || !params.signature || !params.webhookSecret) {
    return false;
  }
  const expected = createHmac("sha256", params.webhookSecret)
    .update(params.rawBody)
    .digest("hex");
  return safeHexEqual(expected, params.signature);
}

export interface RazorpayOrderResponse {
  id: string;
  amount: number;
  currency: string;
  receipt: string;
  status: string;
}

export interface RazorpayPaymentResponse {
  id: string;
  order_id: string | null;
  amount: number;
  currency: string;
  status: string;
  captured?: boolean;
  method?: string;
  error_description?: string | null;
}

function basicAuthHeader(config: RazorpayTestConfig): string {
  const token = Buffer.from(`${config.keyId}:${config.keySecret}`).toString("base64");
  return `Basic ${token}`;
}

export async function createRazorpayOrderOnApi(params: {
  config: RazorpayTestConfig;
  amountPaise: number;
  receipt: string;
  notes?: Record<string, string>;
}): Promise<RazorpayOrderResponse> {
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST",
    headers: {
      Authorization: basicAuthHeader(params.config),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      amount: params.amountPaise,
      currency: "INR",
      receipt: params.receipt.slice(0, 40),
      notes: params.notes ?? {},
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!res.ok) {
    throw new Error(`Razorpay order creation failed (${res.status}).`);
  }
  return (await res.json()) as RazorpayOrderResponse;
}

export async function fetchRazorpayPaymentOnApi(params: {
  config: RazorpayTestConfig;
  paymentId: string;
}): Promise<RazorpayPaymentResponse> {
  const res = await fetch(
    `https://api.razorpay.com/v1/payments/${encodeURIComponent(params.paymentId)}`,
    {
      method: "GET",
      headers: {
        Authorization: basicAuthHeader(params.config),
      },
      signal: AbortSignal.timeout(10_000),
    }
  );

  if (!res.ok) {
    throw new Error(`Razorpay payment lookup failed (${res.status}).`);
  }
  return (await res.json()) as RazorpayPaymentResponse;
}
