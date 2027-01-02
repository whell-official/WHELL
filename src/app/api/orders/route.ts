import { NextResponse, type NextRequest } from "next/server";
import { loadCatalogFresh } from "@/lib/catalog/server";
import { CACHE_TAGS, revalidatePublicCatalog } from "@/lib/cache/public-cache";
import { isRazorpayTestConfigured } from "@/lib/payments/razorpay";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { normalizeError } from "@/lib/errors/app-error";
import { validateCheckout, type CheckoutValues } from "@/lib/validation/checkout";

export const runtime = "nodejs";
const hits = new Map<string, { n: number; until: number }>();
const bad = (m: string, s = 400) => NextResponse.json({ ok: false, error: m }, { status: s });

/** Records an order atomically in PostgreSQL via public.place_order(). */
export async function POST(req: NextRequest) {
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (
    !origin ||
    URL.parse(origin)?.host !== host ||
    !req.headers.get("content-type")?.startsWith("application/json")
  ) {
    return bad("Request not allowed.", 403);
  }

  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const now = Date.now();
  const h = hits.get(ip);
  if (!h || h.until < now) hits.set(ip, { n: 1, until: now + 10 * 60_000 });
  else if (++h.n > 30) return bad("Too many orders. Try later.", 429);

  if (!isSupabaseConfigured()) {
    return bad("Order service is not configured.", 503);
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return bad("Please sign in to place an order.", 401);
  }

  const body = await req.json().catch(() => null);
  const c = body?.customer ?? {};
  const customer: CheckoutValues = Object.fromEntries(
    ["name", "email", "phone", "address", "city", "state", "pin"].map((k) => [
      k,
      typeof c[k] === "string" ? c[k].slice(0, 200) : "",
    ])
  ) as unknown as CheckoutValues;

  if (Object.keys(validateCheckout(customer)).length) return bad("Invalid details.");
  if (!Array.isArray(body?.items) || !body.items.length || body.items.length > 20) {
    return bad("Invalid items.");
  }

  let products;
  try {
    ({ products } = await loadCatalogFresh());
  } catch (err) {
    const normalized = normalizeError(err, "database", "Unable to verify catalogue.");
    return bad(normalized.message, 503);
  }

  const items: { productId: string; size: string; qty: number }[] = [];
  for (const i of body.items) {
    const p = products.find((x) => x.id === i?.productId && x.status === "published");
    const qty = Number(i?.qty);
    if (
      !p ||
      p.price === null ||
      !p.sizes.includes(i?.size) ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > 5
    ) {
      return bad("Invalid items.");
    }
    items.push({ productId: p.id, size: String(i.size), qty });
  }

  const want = new Map<string, number>();
  for (const i of items) {
    const key = `${i.productId}|${i.size}`;
    want.set(key, (want.get(key) ?? 0) + i.qty);
  }
  for (const [key, qty] of want.entries()) {
    const [productId, size] = key.split("|");
    const p = products.find((x) => x.id === productId)!;
    if (qty > (p.stock[size] ?? 0)) {
      return bad(`${p.name} (${size}) does not have enough stock.`, 409);
    }
  }

  if (body.check === true) {
    return NextResponse.json({ ok: true });
  }

  const orderNumber =
    typeof body.id === "string" && /^DEMO-[A-Z0-9]{4,14}$/.test(body.id)
      ? body.id
      : `DEMO-${now.toString(36).toUpperCase()}`;

  const idempotencyKey =
    typeof body.idempotencyKey === "string" && /^[A-Za-z0-9_-]{8,80}$/.test(body.idempotencyKey)
      ? body.idempotencyKey
      : orderNumber;

  const useRazorpayTest = body?.paymentMode === "razorpay_test";
  if (useRazorpayTest && !isRazorpayTestConfigured()) {
    return bad("Razorpay test mode is not configured on the server.", 503);
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc("place_order", {
    p_order_number: orderNumber,
    p_customer_name: customer.name,
    p_customer_email: customer.email,
    p_customer_phone: customer.phone,
    p_shipping_address: {
      address: customer.address,
      city: customer.city,
      state: customer.state,
      pin: customer.pin,
    },
    p_items: items,
    p_idempotency_key: idempotencyKey,
    p_is_demo: !useRazorpayTest,
    p_payment_mode: useRazorpayTest ? "razorpay_test" : "demo",
  });

  if (rpcError) {
    const msg = rpcError.message.toLowerCase();
    if (msg.includes("insufficient stock")) {
      return bad(rpcError.message, 409);
    }
    if (msg.includes("authentication")) {
      return bad("Please sign in to place an order.", 401);
    }
    const normalized = normalizeError(rpcError, "checkout", "Could not place order. Please try again.");
    return bad(normalized.message, normalized.status);
  }

  if (!(rpcData as { duplicate?: boolean } | null)?.duplicate) {
    revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.products]);
  }

  return NextResponse.json({ ok: true, order: rpcData });
}
