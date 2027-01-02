import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  getRazorpayTestConfig,
  rupeesToPaise,
  verifyCheckoutSignature,
  verifyWebhookSignature,
} from "@/lib/payments/razorpay";
import { applyCanonicalPaymentState } from "@/lib/payments/payment-transitions";
import type { SupabaseClientLike } from "@/lib/services/types";

const TEST_ORDER_UUID = "11111111-2222-3333-4444-555555555555";

const rzpState = {
  user: { id: "cust-1", email: "buyer@whell.in" } as { id: string; email: string } | null,
  order: {
    id: TEST_ORDER_UUID,
    order_number: "ORD-TEST-001",
    user_id: "cust-1",
    subtotal: 4999,
    status: "placed",
    payment_status: "pending",
    payment_mode: "razorpay_test",
    is_demo: false,
  },
  attempts: [] as Array<Record<string, unknown>>,
  webhookEvents: new Map<string, Record<string, unknown>>(),
  audits: [] as Array<Record<string, unknown>>,
  rzpApiCreateCalls: 0,
  failNextOrderUpdate: false,
  failNextTransitionRpc: false,
  expiredCountMock: 2,
  rzpPaymentResponse: {
    id: "pay_test_123",
    order_id: "order_test_abc",
    amount: 499900,
    currency: "INR",
    status: "captured",
  } as Record<string, unknown>,
};

function resetRzpState() {
  rzpState.user = { id: "cust-1", email: "buyer@whell.in" };
  rzpState.order = {
    id: TEST_ORDER_UUID,
    order_number: "ORD-TEST-001",
    user_id: "cust-1",
    subtotal: 4999,
    status: "placed",
    payment_status: "pending",
    payment_mode: "razorpay_test",
    is_demo: false,
  };
  rzpState.attempts = [];
  rzpState.webhookEvents.clear();
  rzpState.audits = [];
  rzpState.rzpApiCreateCalls = 0;
  rzpState.failNextOrderUpdate = false;
  rzpState.failNextTransitionRpc = false;
  rzpState.expiredCountMock = 2;
  rzpState.rzpPaymentResponse = {
    id: "pay_test_123",
    order_id: "order_test_abc",
    amount: 499900,
    currency: "INR",
    status: "captured",
  };
}

function makeMockSupabase(): SupabaseClientLike {
  return {
    auth: {
      getUser: async () => ({
        data: { user: rzpState.user },
        error: rzpState.user ? null : { message: "No session" },
      }),
    },
    rpc: async (fnName: string, params: Record<string, unknown> = {}) => {
      if (fnName === "service_transition_razorpay_test_payment") {
        if (rzpState.failNextTransitionRpc) {
          rzpState.failNextTransitionRpc = false;
          return { data: null, error: { message: "RPC failure" } };
        }
        const rzpOrderId = String(params.p_razorpay_order_id ?? "");
        const rzpPaymentId = (params.p_razorpay_payment_id as string | null) ?? null;
        const targetStatus = String(params.p_target_status ?? "");
        const failureReason = (params.p_failure_reason as string | null) ?? null;
        const source = String(params.p_source ?? "webhook");
        const actorId = (params.p_actor_id as string | null) ?? null;

        const attempt = rzpState.attempts.find((a) => a.razorpay_order_id === rzpOrderId);
        if (!attempt) {
          return { data: { ok: false, error: "Payment attempt not found." }, error: null };
        }
        if (attempt.order_id !== rzpState.order.id) {
          return { data: { ok: false, error: "Associated order not found." }, error: null };
        }
        if (attempt.status === "captured" || rzpState.order.payment_status === "paid") {
          return {
            data: {
              ok: true,
              already_captured: true,
              order_id: rzpState.order.id,
              order_number: rzpState.order.order_number,
              payment_status: "paid",
            },
            error: null,
          };
        }
        if (targetStatus === "captured" && rzpState.order.status === "cancelled") {
          attempt.status = "captured";
          attempt.razorpay_payment_id = rzpPaymentId ?? attempt.razorpay_payment_id;
          attempt.failure_reason = "Late capture after order cancellation; manual refund/review required.";
          rzpState.audits.push({
            actor_id: actorId ?? attempt.user_id ?? null,
            action: "PAYMENT_CAPTURED_AFTER_CANCELLATION",
            resource: rzpState.order.order_number,
          });
          return {
            data: {
              ok: false,
              late_capture_after_cancellation: true,
              order_id: rzpState.order.id,
              order_number: rzpState.order.order_number,
              payment_status: rzpState.order.payment_status,
              error: "Order was already cancelled. Payment flagged for manual review/refund.",
            },
            error: null,
          };
        }
        if (targetStatus === "captured") {
          if (rzpState.failNextOrderUpdate) {
            rzpState.failNextOrderUpdate = false;
            return { data: null, error: { message: "Transient DB update error" } };
          }
          attempt.status = "captured";
          attempt.razorpay_payment_id = rzpPaymentId ?? attempt.razorpay_payment_id;
          attempt.failure_reason = null;
          rzpState.order.payment_status = "paid";
          rzpState.audits.push({
            actor_id: actorId ?? attempt.user_id ?? null,
            action: "PAYMENT_TEST_CAPTURED",
            resource: rzpState.order.order_number,
            details: { source },
          });
          return {
            data: {
              ok: true,
              order_id: rzpState.order.id,
              order_number: rzpState.order.order_number,
              payment_status: "paid",
            },
            error: null,
          };
        }
        attempt.status = targetStatus;
        if (rzpPaymentId) attempt.razorpay_payment_id = rzpPaymentId;
        if (failureReason) attempt.failure_reason = failureReason.slice(0, 240);
        const nextPayStatus =
          targetStatus === "failed" && rzpState.order.payment_status === "pending"
            ? "failed"
            : rzpState.order.payment_status;
        rzpState.order.payment_status = nextPayStatus;
        return {
          data: {
            ok: true,
            order_id: rzpState.order.id,
            order_number: rzpState.order.order_number,
            payment_status: nextPayStatus,
          },
          error: null,
        };
      }
      if (fnName === "service_claim_razorpay_webhook_event") {
        const eventId = String(params.p_event_id ?? "");
        const leaseSecs = Number(params.p_lease_seconds ?? 30);
        const now = Date.now();
        const existing = rzpState.webhookEvents.get(eventId);
        if (existing) {
          if (existing.status === "processed") {
            return { data: { outcome: "duplicate" }, error: null };
          }
          const lockActive =
            existing.status === "processing" &&
            typeof existing.locked_until === "string" &&
            Date.parse(existing.locked_until) > now;
          if (lockActive) {
            return { data: { outcome: "locked" }, error: null };
          }
          const leaseToken = randomUUID();
          existing.status = "processing";
          existing.attempt_count = Number(existing.attempt_count ?? 0) + 1;
          existing.lease_token = leaseToken;
          existing.locked_until = new Date(now + leaseSecs * 1000).toISOString();
          existing.last_error = null;
          return {
            data: { outcome: "claimed", lease_token: leaseToken, attempt_count: existing.attempt_count },
            error: null,
          };
        }
        const leaseToken = randomUUID();
        rzpState.webhookEvents.set(eventId, {
          id: `evt-${rzpState.webhookEvents.size + 1}`,
          event_id: eventId,
          status: "processing",
          attempt_count: 1,
          lease_token: leaseToken,
          locked_until: new Date(now + leaseSecs * 1000).toISOString(),
        });
        return {
          data: { outcome: "claimed", lease_token: leaseToken, attempt_count: 1 },
          error: null,
        };
      }
      if (fnName === "service_expire_abandoned_test_orders") {
        return { data: { ok: true, expired_count: rzpState.expiredCountMock }, error: null };
      }
      return { data: null, error: { message: `Unknown RPC: ${fnName}` } };
    },
    from(table: string) {
      const filters: Record<string, unknown> = {};
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (k: string, v: unknown) => {
          filters[k] = v;
          return chain;
        },
        in: (k: string, v: unknown) => {
          filters[`in:${k}`] = v;
          return chain;
        },
        order: () => chain,
        limit: () => chain,
        maybeSingle: async () => {
          if (table === "orders") {
            return {
              data: filters.id === rzpState.order.id ? { ...rzpState.order } : null,
              error: null,
            };
          }
          if (table === "payment_attempts") {
            const match = rzpState.attempts.find((a) => {
              if (filters.razorpay_order_id && a.razorpay_order_id !== filters.razorpay_order_id) return false;
              if (filters.order_id && a.order_id !== filters.order_id) return false;
              const inStatuses = filters["in:status"] as string[] | undefined;
              if (inStatuses && !inStatuses.includes(String(a.status))) return false;
              return true;
            });
            return { data: match ? { ...match } : null, error: null };
          }
          if (table === "payment_webhook_events") {
            const evt = rzpState.webhookEvents.get(String(filters.event_id ?? ""));
            return { data: evt ? { ...evt } : null, error: null };
          }
          return { data: null, error: null };
        },
        insert: (row: Record<string, unknown>) => {
          if (table === "payment_webhook_events") {
            const evtId = String(row.event_id ?? "");
            if (rzpState.webhookEvents.has(evtId)) {
              return Promise.resolve({ error: { code: "23505", message: "duplicate" } });
            }
            rzpState.webhookEvents.set(evtId, { id: `evt-${rzpState.webhookEvents.size + 1}`, ...row });
            return Promise.resolve({ error: null });
          }
          if (table === "payment_attempts") {
            rzpState.attempts.push({ id: `att-${rzpState.attempts.length + 1}`, ...row });
            return Promise.resolve({ error: null });
          }
          if (table === "audit_logs") {
            rzpState.audits.push(row);
            return Promise.resolve({ error: null });
          }
          return Promise.resolve({ error: null });
        },
        update: (patch: Record<string, unknown>) => {
          const updFilters: Record<string, unknown> = {};
          const updChain: Record<string, unknown> = {
            eq: (k: string, v: unknown) => {
              updFilters[k] = v;
              return updChain;
            },
            neq: (k: string, v: unknown) => {
              updFilters[`neq:${k}`] = v;
              return updChain;
            },
            in: (k: string, v: unknown) => {
              updFilters[`in:${k}`] = v;
              return updChain;
            },
            select: () => updChain,
            then: (resolve: (val: unknown) => void) => {
              const matchedRows: Array<Record<string, unknown>> = [];
              if (table === "payment_attempts") {
                const target = rzpState.attempts.find((a) => a.id === updFilters.id);
                if (target) {
                  Object.assign(target, patch);
                  matchedRows.push(target);
                }
              } else if (table === "payment_webhook_events") {
                for (const evt of rzpState.webhookEvents.values()) {
                  const idOk = !updFilters.id || evt.id === updFilters.id;
                  const eventIdOk = !updFilters.event_id || evt.event_id === updFilters.event_id;
                  const statusOk = !updFilters.status || evt.status === updFilters.status;
                  const leaseOk =
                    updFilters.lease_token === undefined || evt.lease_token === updFilters.lease_token;
                  if (idOk && eventIdOk && statusOk && leaseOk) {
                    Object.assign(evt, patch);
                    matchedRows.push({ id: evt.id });
                  }
                }
              } else if (table === "orders" && updFilters.id === rzpState.order.id) {
                if (rzpState.failNextOrderUpdate) {
                  rzpState.failNextOrderUpdate = false;
                  return resolve({ error: { message: "Transient DB update error" } });
                }
                const neqStatus = updFilters["neq:status"];
                if (neqStatus && rzpState.order.status === neqStatus) {
                  return resolve({ error: null });
                }
                const allowed = updFilters["in:payment_status"] as string[] | undefined;
                if (!allowed || allowed.includes(rzpState.order.payment_status)) {
                  Object.assign(rzpState.order, patch);
                }
              }
              return resolve({ data: matchedRows, error: null });
            },
          };
          return updChain;
        },
      };
      return chain;
    },
  } as unknown as SupabaseClientLike;
}

function installRouteMocks() {
  const distSrc = path.resolve(__dirname, "..", "src");
  const mockDb = makeMockSupabase();

  require.cache[require.resolve(path.join(distSrc, "lib/supabase/env"))] = {
    exports: {
      getSupabaseEnv: () => ({ url: "https://test.supabase.co", key: "test-key" }),
      isSupabaseConfigured: () => true,
    },
  } as NodeJS.Module;

  require.cache[require.resolve(path.join(distSrc, "lib/supabase/server"))] = {
    exports: { createClient: async () => mockDb },
  } as NodeJS.Module;

  require.cache[require.resolve(path.join(distSrc, "lib/supabase/service"))] = {
    exports: { createServiceRoleClient: () => mockDb },
  } as NodeJS.Module;

  globalThis.fetch = (async (input: string | URL) => {
    const url = String(input);
    if (url.endsWith("/v1/orders")) {
      rzpState.rzpApiCreateCalls += 1;
      return new Response(
        JSON.stringify({
          id: "order_test_abc",
          amount: 499900,
          currency: "INR",
          receipt: "ORD-TEST-001",
          status: "created",
        }),
        { status: 200 }
      );
    }
    if (url.includes("/v1/payments/")) {
      return new Response(JSON.stringify(rzpState.rzpPaymentResponse), { status: 200 });
    }
    return new Response("Not found", { status: 404 });
  }) as typeof fetch;
}

installRouteMocks();

const createOrderRoute = require("@/app/api/payments/razorpay/create-order/route");
const expireTestOrdersRoute = require("@/app/api/internal/payments/expire-test-orders/route");
const verifyRoute = require("@/app/api/payments/razorpay/verify/route");
const webhookRoute = require("@/app/api/webhooks/razorpay/route");

function makeReq(url: string, body: unknown, headers: Record<string, string> = {}) {
  return new NextRequest(url, {
    method: "POST",
    headers: {
      origin: "http://localhost:3000",
      host: "localhost:3000",
      "content-type": "application/json",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

test("Phase 8C unit: INR-to-paise conversion and test-mode-only config enforcement", () => {
  assert.equal(rupeesToPaise(4999), 499900);
  assert.equal(rupeesToPaise(19.99), 1999);
  assert.throws(() => rupeesToPaise(0));
  assert.throws(() => rupeesToPaise(-100));
  assert.throws(() => rupeesToPaise(Number.NaN));

  const prev = { ...process.env };
  process.env.RAZORPAY_MODE = "live";
  process.env.RAZORPAY_KEY_ID = "rzp_live_12345678";
  process.env.RAZORPAY_KEY_SECRET = "secret_123";
  assert.equal(getRazorpayTestConfig(), null);

  process.env.RAZORPAY_MODE = "test";
  process.env.RAZORPAY_KEY_ID = "rzp_live_12345678";
  assert.equal(getRazorpayTestConfig(), null);

  process.env.RAZORPAY_KEY_ID = "rzp_test_12345678";
  assert.equal(getRazorpayTestConfig()?.mode, "test");

  process.env = prev;
});

test("Phase 8C unit: timing-safe checkout & webhook signature verification", () => {
  const secret = "test_secret_abc";
  const sig = createHmac("sha256", secret).update("order_test_1|pay_test_1").digest("hex");

  assert.equal(
    verifyCheckoutSignature({
      serverStoredRazorpayOrderId: "order_test_1",
      razorpayPaymentId: "pay_test_1",
      razorpaySignature: sig,
      keySecret: secret,
    }),
    true
  );
  assert.equal(
    verifyCheckoutSignature({
      serverStoredRazorpayOrderId: "order_test_WRONG",
      razorpayPaymentId: "pay_test_1",
      razorpaySignature: sig,
      keySecret: secret,
    }),
    false
  );
  assert.equal(
    verifyCheckoutSignature({
      serverStoredRazorpayOrderId: "order_test_1",
      razorpayPaymentId: "pay_test_1",
      razorpaySignature: "bad",
      keySecret: secret,
    }),
    false
  );

  const rawBody = JSON.stringify({ event: "payment.captured" });
  const whSig = createHmac("sha256", "wh_secret").update(rawBody).digest("hex");
  assert.equal(verifyWebhookSignature({ rawBody, signature: whSig, webhookSecret: "wh_secret" }), true);
  assert.equal(verifyWebhookSignature({ rawBody, signature: "0".repeat(whSig.length), webhookSecret: "wh_secret" }), false);
});

test("Phase 8C integration (mocked): create-order, verify, duplicate protection, and webhook idempotency", async () => {
  process.env.RAZORPAY_MODE = "test";
  process.env.RAZORPAY_KEY_ID = "rzp_test_12345678";
  process.env.RAZORPAY_KEY_SECRET = "test_key_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "test_wh_secret";
  resetRzpState();

  rzpState.user = null;
  const unauthRes = await createOrderRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/create-order", { orderId: TEST_ORDER_UUID })
  );
  assert.equal(unauthRes.status, 401);

  rzpState.user = { id: "other-user", email: "other@whell.in" };
  const crossRes = await createOrderRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/create-order", { orderId: TEST_ORDER_UUID })
  );
  assert.equal(crossRes.status, 403);

  rzpState.user = { id: "cust-1", email: "buyer@whell.in" };
  const ok1 = await createOrderRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/create-order", { orderId: TEST_ORDER_UUID })
  );
  assert.equal(ok1.status, 200);
  const ok2 = await createOrderRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/create-order", { orderId: TEST_ORDER_UUID })
  );
  assert.equal(ok2.status, 200);
  assert.equal(rzpState.rzpApiCreateCalls, 1);

  const sig = createHmac("sha256", "test_key_secret")
    .update("order_test_abc|pay_test_123")
    .digest("hex");
  rzpState.rzpPaymentResponse = {
    id: "pay_test_123",
    order_id: "order_test_abc",
    amount: 100,
    currency: "INR",
    status: "captured",
  };
  const badAmtRes = await verifyRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/verify", {
      razorpay_order_id: "order_test_abc",
      razorpay_payment_id: "pay_test_123",
      razorpay_signature: sig,
    })
  );
  assert.equal(badAmtRes.status, 422);
  assert.equal(rzpState.order.payment_status, "failed");

  rzpState.order.payment_status = "pending";
  rzpState.attempts[0].status = "created";
  rzpState.rzpPaymentResponse = {
    id: "pay_test_123",
    order_id: "order_test_abc",
    amount: 499900,
    currency: "INR",
    status: "captured",
  };
  const goodVerify = await verifyRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/verify", {
      razorpay_order_id: "order_test_abc",
      razorpay_payment_id: "pay_test_123",
      razorpay_signature: sig,
    })
  );
  assert.equal(goodVerify.status, 200);
  assert.equal(rzpState.order.payment_status, "paid");

  const dupVerify = await verifyRoute.POST(
    makeReq("http://localhost:3000/api/payments/razorpay/verify", {
      razorpay_order_id: "order_test_abc",
      razorpay_payment_id: "pay_test_123",
      razorpay_signature: sig,
    })
  );
  assert.equal(dupVerify.status, 200);
  assert.equal(rzpState.order.payment_status, "paid");

  const failBody = JSON.stringify({
    event: "payment.failed",
    payload: { payment: { entity: { id: "pay_test_123", order_id: "order_test_abc", amount: 499900, currency: "INR" } } },
  });
  const failSig = createHmac("sha256", "test_wh_secret").update(failBody).digest("hex");
  const whFail = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", failBody, {
      "x-razorpay-signature": failSig,
      "x-razorpay-event-id": "evt_fail_1",
    })
  );
  assert.equal(whFail.status, 200);
  assert.equal(rzpState.order.payment_status, "paid");

  const whDup = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", failBody, {
      "x-razorpay-signature": failSig,
      "x-razorpay-event-id": "evt_fail_1",
    })
  );
  assert.equal(whDup.status, 200);
  assert.equal((await whDup.json()).duplicate, true);

  const whBad = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", failBody, {
      "x-razorpay-signature": "deadbeef",
    })
  );
  assert.equal(whBad.status, 401);
});

test("Phase 8C.2: webhook retry after processing failure & concurrent worker lease lock", async () => {
  process.env.RAZORPAY_MODE = "test";
  process.env.RAZORPAY_KEY_ID = "rzp_test_12345678";
  process.env.RAZORPAY_KEY_SECRET = "test_key_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "test_wh_secret";
  resetRzpState();
  rzpState.attempts.push({
    id: "att-wh-1",
    order_id: TEST_ORDER_UUID,
    user_id: "cust-1",
    razorpay_order_id: "order_test_abc",
    amount_paise: 499900,
    currency: "INR",
    status: "created",
  });

  const capBody = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_wh_1", order_id: "order_test_abc", amount: 499900, currency: "INR" } } },
  });
  const capSig = createHmac("sha256", "test_wh_secret").update(capBody).digest("hex");

  // 1. Simulate transient DB failure during transition -> 500 + status=failed (retryable)
  rzpState.failNextOrderUpdate = true;
  const errRes = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", capBody, {
      "x-razorpay-signature": capSig,
      "x-razorpay-event-id": "evt_retry_1",
    })
  );
  assert.equal(errRes.status, 500);
  assert.equal(rzpState.webhookEvents.get("evt_retry_1")?.status, "failed");

  // 2. Concurrent worker while active lease exists -> 409
  rzpState.webhookEvents.set("evt_concurrent_1", {
    id: "evt-c1",
    event_id: "evt_concurrent_1",
    status: "processing",
    attempt_count: 1,
    locked_until: new Date(Date.now() + 20_000).toISOString(),
  });
  const concRes = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", capBody, {
      "x-razorpay-signature": capSig,
      "x-razorpay-event-id": "evt_concurrent_1",
    })
  );
  assert.equal(concRes.status, 409);

  // 3. Retry after failure succeeds -> 200 + status=processed + order paid
  rzpState.attempts[0].status = "created";
  const retryOk = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", capBody, {
      "x-razorpay-signature": capSig,
      "x-razorpay-event-id": "evt_retry_1",
    })
  );
  assert.equal(retryOk.status, 200);
  assert.equal(rzpState.webhookEvents.get("evt_retry_1")?.status, "processed");
  assert.equal(rzpState.order.payment_status, "paid");
});

test("Phase 8C.2: canonical transition flags late capture after cancellation & migration 0018 defines atomic locks", async () => {
  resetRzpState();
  rzpState.order.status = "cancelled";
  rzpState.attempts.push({
    id: "att-late",
    order_id: TEST_ORDER_UUID,
    user_id: "cust-1",
    razorpay_order_id: "order_test_late",
    amount_paise: 499900,
    currency: "INR",
    status: "created",
  });
  const db = makeMockSupabase();
  const res = await applyCanonicalPaymentState({
    supabase: db,
    razorpayOrderId: "order_test_late",
    razorpayPaymentId: "pay_late_1",
    targetStatus: "captured",
    source: "webhook",
  });
  assert.equal(res.ok, false);
  assert.equal(res.lateCaptureAfterCancellation, true);
  assert.equal(rzpState.order.payment_status, "pending");
  assert.equal(rzpState.audits[0]?.action, "PAYMENT_CAPTURED_AFTER_CANCELLATION");

  const sql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0018_razorpay_test_mode_payments.sql"),
    "utf8"
  );
  assert.match(sql, /add column if not exists payment_mode text not null default 'demo'/i);
  assert.match(sql, /private\.transition_razorpay_test_payment/);
  assert.match(sql, /private\.expire_abandoned_test_orders/);
  assert.match(sql, /for update of o skip locked/i);
  assert.match(sql, /Paid orders require refund workflow before cancellation/i);
});


test("Phase 8C.4 (F-01/F-02/F-05): Migration 0018 drops old overloads, grants public wrappers to service_role only, and uses non-destructive rollback", () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0018_razorpay_test_mode_payments.sql"),
    "utf8"
  );

  // F-01: Old 8-arg & 9-arg overloads dropped before replacement + explicit grants
  assert.match(sql, /drop function if exists public\.place_order\(text, text, text, text, jsonb, jsonb, text, boolean\);/i);
  assert.match(sql, /drop function if exists private\.place_order_atomic\(text, uuid, text, text, text, jsonb, jsonb, text, boolean\);/i);
  assert.match(sql, /grant execute on function public\.place_order\(text, text, text, text, jsonb, jsonb, text, boolean, text\) to authenticated;/i);

  // F-02: Service-role-only public wrappers (no PostgREST private schema dependency)
  assert.match(sql, /create or replace function public\.service_transition_razorpay_test_payment\(/i);
  assert.match(sql, /revoke all on function public\.service_transition_razorpay_test_payment\([^)]+\) from public, anon, authenticated;/i);
  assert.match(sql, /grant execute on function public\.service_transition_razorpay_test_payment\([^)]+\) to service_role;/i);

  assert.match(sql, /create or replace function public\.service_expire_abandoned_test_orders\(/i);
  assert.match(sql, /revoke all on function public\.service_expire_abandoned_test_orders\(integer\) from public, anon, authenticated;/i);
  assert.match(sql, /grant execute on function public\.service_expire_abandoned_test_orders\(integer\) to service_role;/i);

  assert.match(sql, /create or replace function public\.service_claim_razorpay_webhook_event\(/i);
  assert.match(sql, /revoke all on function public\.service_claim_razorpay_webhook_event\([^)]+\) from public, anon, authenticated;/i);
  assert.match(sql, /grant execute on function public\.service_claim_razorpay_webhook_event\([^)]+\) to service_role;/i);

  // F-05: No destructive table drops in rollback strategy
  assert.doesNotMatch(sql, /DROP TABLE IF EXISTS public\.payment_attempts/i);
  assert.doesNotMatch(sql, /DROP TABLE IF EXISTS public\.payment_webhook_events/i);
});

test("Phase 8C.4 (F-02): applyCanonicalPaymentState fails safely without non-atomic fallback when RPC fails or is absent", async () => {
  resetRzpState();
  rzpState.attempts.push({
    id: "att-nofallback",
    order_id: TEST_ORDER_UUID,
    user_id: "cust-1",
    razorpay_order_id: "order_test_nofallback",
    amount_paise: 499900,
    currency: "INR",
    status: "created",
  });

  // 1. RPC returns an error -> must fail safely without mutating order or attempt
  rzpState.failNextTransitionRpc = true;
  const db = makeMockSupabase();
  const errRes = await applyCanonicalPaymentState({
    supabase: db,
    razorpayOrderId: "order_test_nofallback",
    razorpayPaymentId: "pay_nf_1",
    targetStatus: "captured",
    source: "webhook",
  });
  assert.equal(errRes.ok, false);
  assert.equal(rzpState.order.payment_status, "pending");
  assert.equal(rzpState.attempts[0].status, "created");

  // 2. Client missing .rpc -> must fail safely without mutating anything
  const noRpcRes = await applyCanonicalPaymentState({
    supabase: { from: db.from },
    razorpayOrderId: "order_test_nofallback",
    razorpayPaymentId: "pay_nf_2",
    targetStatus: "captured",
    source: "verify",
  });
  assert.equal(noRpcRes.ok, false);
  assert.equal(rzpState.order.payment_status, "pending");
});

test("Phase 8C.4 (F-03): Webhook lease fencing rejects stale worker after Worker B reclaims and processes event", async () => {
  process.env.RAZORPAY_KEY_ID = "rzp_test_12345678";
  process.env.RAZORPAY_KEY_SECRET = "test_key_secret";
  process.env.RAZORPAY_WEBHOOK_SECRET = "test_wh_secret";
  resetRzpState();
  rzpState.attempts.push({
    id: "att-lease-1",
    order_id: TEST_ORDER_UUID,
    user_id: "cust-1",
    razorpay_order_id: "order_test_abc",
    amount_paise: 499900,
    currency: "INR",
    status: "created",
  });

  const capBody = JSON.stringify({
    event: "payment.captured",
    payload: { payment: { entity: { id: "pay_lease_1", order_id: "order_test_abc", amount: 499900, currency: "INR" } } },
  });
  const capSig = createHmac("sha256", "test_wh_secret").update(capBody).digest("hex");

  // Simulate Worker A holding an expired lease_token while Worker B reclaims & finishes
  const staleLeaseToken = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
  rzpState.webhookEvents.set("evt_fencing_1", {
    id: "evt-f1",
    event_id: "evt_fencing_1",
    status: "processing",
    attempt_count: 1,
    lease_token: staleLeaseToken,
    locked_until: new Date(Date.now() - 5_000).toISOString(),
  });

  // Worker B reclaims expired event and marks it processed with a fresh lease_token
  const workerBRes = await webhookRoute.POST(
    makeReq("http://localhost:3000/api/webhooks/razorpay", capBody, {
      "x-razorpay-signature": capSig,
      "x-razorpay-event-id": "evt_fencing_1",
    })
  );
  assert.equal(workerBRes.status, 200);
  const evtAfterB = rzpState.webhookEvents.get("evt_fencing_1")!;
  assert.equal(evtAfterB.status, "processed");
  assert.equal(evtAfterB.attempt_count, 2);
  assert.notEqual(evtAfterB.lease_token, staleLeaseToken);

  // Stale Worker A now attempts a CAS update with its old staleLeaseToken -> 0 rows updated, processed state preserved
  const db = makeMockSupabase();
  const { data: staleUpdate } = await db
    .from("payment_webhook_events")
    .update({ status: "failed", locked_until: null, lease_token: null, last_error: "Stale Worker A timeout" })
    .eq("event_id", "evt_fencing_1")
    .eq("status", "processing")
    .eq("lease_token", staleLeaseToken)
    .select("id");
  assert.equal(Array.isArray(staleUpdate) ? staleUpdate.length : -1, 0);
  assert.equal(rzpState.webhookEvents.get("evt_fencing_1")?.status, "processed");
  assert.equal(rzpState.order.payment_status, "paid");
});

test("Phase 8C.4 (F-04): Protected abandoned-order expiry endpoint fails closed without secret and runs when authorized", async () => {
  resetRzpState();
  delete process.env.PAYMENT_EXPIRY_CRON_SECRET;

  // 1. Unconfigured secret -> 503 fail-closed
  const unconfRes = await expireTestOrdersRoute.POST(
    makeReq("http://localhost:3000/api/internal/payments/expire-test-orders", JSON.stringify({ limit: 25 }))
  );
  assert.equal(unconfRes.status, 503);

  // 2. Wrong/missing secret -> 401
  process.env.PAYMENT_EXPIRY_CRON_SECRET = "cron_super_secret_value";
  const unauthRes = await expireTestOrdersRoute.POST(
    makeReq("http://localhost:3000/api/internal/payments/expire-test-orders", JSON.stringify({ limit: 25 }), {
      "x-cron-secret": "wrong_secret",
    })
  );
  assert.equal(unauthRes.status, 401);

  // 3. Valid secret -> 200 with expiredCount
  const okRes = await expireTestOrdersRoute.POST(
    makeReq("http://localhost:3000/api/internal/payments/expire-test-orders", JSON.stringify({ limit: 500 }), {
      "x-cron-secret": "cron_super_secret_value",
    })
  );
  assert.equal(okRes.status, 200);
  const okJson = await okRes.json();
  assert.equal(okJson.ok, true);
  assert.equal(okJson.expiredCount, 2);
  delete process.env.PAYMENT_EXPIRY_CRON_SECRET;
});


test("Phase 8C (0018.1): Migration 0018 fixes NULLIF syntax, rejects live mode, guards payment_mode=razorpay_test, and rejects NULL target_status", () => {
  const sql = fs.readFileSync(
    path.resolve(process.cwd(), "supabase/migrations/0018_razorpay_test_mode_payments.sql"),
    "utf8"
  );

  // 1. No invalid pg_catalog.nullif anywhere
  assert.doesNotMatch(sql, /pg_catalog\.nullif/i);

  // 2. Reject 'live' payment_mode in both table check and place_order_atomic
  assert.match(sql, /check\s*\(\s*payment_mode\s+in\s*\(\s*'demo'\s*,\s*'razorpay_test'\s*\)\s*\)/i);
  assert.match(sql, /if\s+v_mode\s+not\s+in\s*\(\s*'demo'\s*,\s*'razorpay_test'\s*\)\s+then/i);
  assert.doesNotMatch(sql, /in\s*\(\s*'demo'\s*,\s*'razorpay_test'\s*,\s*'live'\s*\)/i);

  // 3. transition_razorpay_test_payment verifies order payment_mode = 'razorpay_test'
  assert.match(sql, /if\s+v_order\.payment_mode\s*<>\s*'razorpay_test'\s+then/i);

  // 4. Explicit NULL rejection for p_target_status in both private and public transition functions
  assert.match(sql, /if\s+p_target_status\s+is\s+null\s+or\s+p_target_status\s+not\s+in\s*\(/i);
});
