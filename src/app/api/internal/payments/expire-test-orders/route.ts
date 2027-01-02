import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { expireAbandonedTestOrders } from "@/lib/payments/expire-orders";

export const runtime = "nodejs";

function verifyCronSecret(req: NextRequest, expected: string): boolean {
  const headerSecret = req.headers.get("x-cron-secret")?.trim() ?? "";
  const authHeader = req.headers.get("authorization")?.trim() ?? "";
  const bearerSecret = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const provided = headerSecret || bearerSecret;
  if (!provided) return false;

  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Protected internal endpoint for expiring abandoned unpaid Razorpay test orders.
 * Fails closed when PAYMENT_EXPIRY_CRON_SECRET is unconfigured (503) or invalid (401).
 * No production schedule is activated by default.
 */
export async function POST(req: NextRequest) {
  const expectedSecret = process.env.PAYMENT_EXPIRY_CRON_SECRET?.trim() || "";
  if (!expectedSecret) {
    return NextResponse.json(
      { ok: false, error: "Payment expiry scheduler secret is not configured." },
      { status: 503 }
    );
  }

  if (!verifyCronSecret(req, expectedSecret)) {
    return NextResponse.json({ ok: false, error: "Unauthorized." }, { status: 401 });
  }

  let limit = 50;
  try {
    const body = (await req.json()) as { limit?: unknown } | null;
    if (body && typeof body.limit === "number" && Number.isFinite(body.limit)) {
      limit = Math.max(1, Math.min(Math.trunc(body.limit), 200));
    }
  } catch {
    // Optional JSON body; default limit applies
  }

  const result = await expireAbandonedTestOrders(limit);
  if (!result.ok) {
    return NextResponse.json(
      { ok: false, error: result.error ?? "Expiry execution failed." },
      { status: 500 }
    );
  }

  return NextResponse.json({ ok: true, expiredCount: result.expiredCount });
}
