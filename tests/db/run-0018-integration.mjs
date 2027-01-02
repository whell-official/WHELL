import assert from "node:assert/strict";
import { createIsolatedClient } from "./db-safety.mjs";
import { TEST_IDS } from "./setup-0018.mjs";

async function setAuthClaims(client, userId) {
  await client.query("set local role authenticated");
  await client.query(
    `select set_config('request.jwt.claims', $1, true)`,
    [JSON.stringify({ sub: userId, role: "authenticated" })]
  );
}

async function getStock(client, size) {
  const { rows } = await client.query(
    "select stock from public.product_variants where product_id = $1 and size = $2",
    [TEST_IDS.productId, size]
  );
  return Number(rows[0].stock);
}

async function run() {
  const { client: connA } = await createIsolatedClient();
  const { client: connB } = await createIsolatedClient();

  try {
    // 1. Eight-argument checkout compatibility (legacy demo order)
    await connA.query("begin");
    await setAuthClaims(connA, TEST_IDS.customerId);
    const r8 = await connA.query(
      `select public.place_order($1,'Test','t@whell.test','9999999999','{}'::jsonb,$2::jsonb,$3,true) as res`,
      ["ORD-8C8-8ARG", JSON.stringify([{ productId: TEST_IDS.productId, size: "UK 8", qty: 1 }]), "idem-8c8-8arg"]
    );
    await connA.query("commit");
    assert.equal(r8.rows[0].res.payment_mode, "demo");
    assert.equal(await getStock(connA, "UK 8"), 9);

    // 2. Nine-argument Razorpay test checkout + multi-item decrement (UK 8: -2, UK 9: -1)
    await connA.query("begin");
    await setAuthClaims(connA, TEST_IDS.customerId);
    const r9 = await connA.query(
      `select public.place_order($1,'Test','t@whell.test','9999999999','{}'::jsonb,$2::jsonb,$3,false,'razorpay_test') as res`,
      [
        "ORD-8C8-9ARG",
        JSON.stringify([
          { productId: TEST_IDS.productId, size: "UK 8", qty: 2 },
          { productId: TEST_IDS.productId, size: "UK 9", qty: 1 },
        ]),
        "idem-8c8-9arg",
      ]
    );
    await connA.query("commit");
    const order9Id = r9.rows[0].res.order_id;
    assert.equal(r9.rows[0].res.payment_mode, "razorpay_test");
    assert.equal(await getStock(connA, "UK 8"), 7);
    assert.equal(await getStock(connA, "UK 9"), 9);

    // 3. Rejection of live payment mode
    await assert.rejects(async () => {
      await connA.query("begin");
      await setAuthClaims(connA, TEST_IDS.customerId);
      await connA.query(
        `select public.place_order($1,'Test','t@whell.test','9999999999','{}'::jsonb,$2::jsonb,$3,false,'live')`,
        ["ORD-8C8-LIVE", JSON.stringify([{ productId: TEST_IDS.productId, size: "UK 8", qty: 1 }]), "idem-8c8-live"]
      );
    }, /Invalid payment mode/i);
    await connA.query("rollback");

    // Seed payment_attempt for ORD-8C8-9ARG
    await connA.query(
      `insert into public.payment_attempts (order_id, user_id, razorpay_order_id, amount_paise, currency, status)
       values ($1, $2, 'rzp_8c8_cap_cancel', 1499700, 'INR', 'created')`,
      [order9Id, TEST_IDS.customerId]
    );

    // 4 & 9. Capture vs Cancellation (two independent connections) + Multi-item exact-once stock restoration
    await connA.query("begin");
    await setAuthClaims(connA, TEST_IDS.staffId);
    await connA.query("select public.update_order_status($1, 'cancelled')", [order9Id]);

    // connB attempts capture while connA holds FOR UPDATE lock on orders
    const connBCapturePromise = connB.query(
      `select public.service_transition_razorpay_test_payment('rzp_8c8_cap_cancel', 'pay_8c8_1', 'captured', null, 'webhook', null) as res`
    );
    await new Promise((r) => setTimeout(r, 150));
    await connA.query("commit");

    const capAfterCancel = await connBCapturePromise;
    assert.equal(capAfterCancel.rows[0].res.ok, false);
    assert.equal(capAfterCancel.rows[0].res.late_capture_after_cancellation, true);

    const ord9Check = await connA.query("select status, payment_status from public.orders where id = $1", [order9Id]);
    assert.equal(ord9Check.rows[0].status, "cancelled");
    assert.notEqual(ord9Check.rows[0].payment_status, "paid");
    assert.equal(await getStock(connA, "UK 8"), 9);
    assert.equal(await getStock(connA, "UK 9"), 10);

    // Idempotent second cancel must NOT restore stock twice
    await connA.query("begin");
    await setAuthClaims(connA, TEST_IDS.staffId);
    await connA.query("select public.update_order_status($1, 'cancelled')", [order9Id]);
    await connA.query("commit");
    assert.equal(await getStock(connA, "UK 8"), 9);
    assert.equal(await getStock(connA, "UK 9"), 10);

    // 5 & 6. Capture vs Expiry + Two simultaneous expiry workers (SKIP LOCKED)
    await connA.query("begin");
    await setAuthClaims(connA, TEST_IDS.customerId);
    const exp1 = await connA.query(
      `select public.place_order('ORD-8C8-EXP1','Test','t@whell.test','9999999999','{}'::jsonb,$1::jsonb,'idem-exp-1',false,'razorpay_test') as res`,
      [JSON.stringify([{ productId: TEST_IDS.productId, size: "UK 8", qty: 1 }])]
    );
    const exp2 = await connA.query(
      `select public.place_order('ORD-8C8-EXP2','Test','t@whell.test','9999999999','{}'::jsonb,$1::jsonb,'idem-exp-2',false,'razorpay_test') as res`,
      [JSON.stringify([{ productId: TEST_IDS.productId, size: "UK 8", qty: 1 }])]
    );
    await connA.query("commit");
    const exp1Id = exp1.rows[0].res.order_id;
    const exp2Id = exp2.rows[0].res.order_id;

    await connA.query(
      "update public.orders set expires_at = now() - interval '5 minutes' where id in ($1, $2)",
      [exp1Id, exp2Id]
    );
    await connA.query(
      `insert into public.payment_attempts (order_id, user_id, razorpay_order_id, amount_paise, currency, status)
       values ($1, $2, 'rzp_8c8_exp1', 499900, 'INR', 'created')`,
      [exp1Id, TEST_IDS.customerId]
    );

    const [w1, w2] = await Promise.all([
      connA.query("select public.service_expire_abandoned_test_orders(1) as res"),
      connB.query("select public.service_expire_abandoned_test_orders(1) as res"),
    ]);
    assert.equal(w1.rows[0].res.expired_count + w2.rows[0].res.expired_count, 2);
    assert.equal(await getStock(connA, "UK 8"), 9);

    const lateExpCap = await connA.query(
      `select public.service_transition_razorpay_test_payment('rzp_8c8_exp1', 'pay_8c8_exp1', 'captured', null, 'webhook', null) as res`
    );
    assert.equal(lateExpCap.rows[0].res.ok, false);
    assert.equal(lateExpCap.rows[0].res.late_capture_after_cancellation, true);

    // 7 & 8. Duplicate webhook delivery & Stale webhook lease-token rejection
    const claim1 = await connA.query(
      `select public.service_claim_razorpay_webhook_event('evt_8c8_1', 'payment.captured', 'rzp_8c8_cap_cancel', 'pay_8c8_1', 'h1', 5) as res`
    );
    const t1 = claim1.rows[0].res.lease_token;
    assert.equal(claim1.rows[0].res.outcome, "claimed");

    const lockedCheck = await connB.query(
      `select public.service_claim_razorpay_webhook_event('evt_8c8_1', 'payment.captured', 'rzp_8c8_cap_cancel', 'pay_8c8_1', 'h1', 5) as res`
    );
    assert.equal(lockedCheck.rows[0].res.outcome, "locked");

    await connA.query(
      "update public.payment_webhook_events set locked_until = now() - interval '1 second' where event_id = 'evt_8c8_1'"
    );
    const claim2 = await connB.query(
      `select public.service_claim_razorpay_webhook_event('evt_8c8_1', 'payment.captured', 'rzp_8c8_cap_cancel', 'pay_8c8_1', 'h1', 30) as res`
    );
    const t2 = claim2.rows[0].res.lease_token;
    assert.notEqual(t1, t2);

    const staleCas = await connA.query(
      `update public.payment_webhook_events set status = 'failed' where event_id = 'evt_8c8_1' and status = 'processing' and lease_token = $1 returning id`,
      [t1]
    );
    assert.equal(staleCas.rowCount, 0);

    await connB.query(
      `update public.payment_webhook_events set status = 'processed', lease_token = null, locked_until = null where event_id = 'evt_8c8_1' and status = 'processing' and lease_token = $1`,
      [t2]
    );
    const dupCheck = await connA.query(
      `select public.service_claim_razorpay_webhook_event('evt_8c8_1', 'payment.captured', 'rzp_8c8_cap_cancel', 'pay_8c8_1', 'h1', 30) as res`
    );
    assert.equal(dupCheck.rows[0].res.outcome, "duplicate");

    // Audit log assertions
    const audits = await connA.query(
      "select action from public.audit_logs where resource in ('ORD-8C8-9ARG', 'ORD-8C8-EXP1')"
    );
    const actions = audits.rows.map((r) => r.action);
    assert.ok(actions.includes("ORDER_STATUS_UPDATED"));
    assert.ok(actions.includes("PAYMENT_CAPTURED_AFTER_CANCELLATION"));
    assert.ok(actions.includes("ORDER_EXPIRED_UNPAID"));

    console.log("ALL 9 ISOLATED POSTGRESQL INTEGRATION SCENARIOS PASSED.");
  } finally {
    await connA.end();
    await connB.end();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
