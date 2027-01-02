-- Database-level verification script for Migration 0018.1 (Razorpay TEST MODE ONLY)
-- Run ONLY against an isolated PostgreSQL/Supabase staging database after applying 0001-0018.
-- Do NOT run against production (gaevrblykunymdothkoi).

-- 1. Verify no invalid pg_catalog.nullif and confirm 'live' is rejected by constraint
DO $$
DECLARE
  v_err text;
BEGIN
  BEGIN
    INSERT INTO public.orders (
      order_number, user_id, customer_name, customer_email, customer_phone,
      shipping_address, subtotal, status, payment_status, is_demo, payment_mode
    ) VALUES (
      'ORD-LIVE-REJECT', gen_random_uuid(), 'Test', 'test@whell.in', '9999999999',
      '{}'::jsonb, 1000, 'placed', 'pending', false, 'live'
    );
    RAISE EXCEPTION 'Expected check constraint violation for payment_mode = live';
  EXCEPTION WHEN check_violation THEN
    NULL; -- Expected
  END;
END $$;

-- 2. Verify 8-argument public.place_order compatibility (authenticated role, JWT sub set)
-- & 9-argument Razorpay test-mode checkout + multi-item stock decrement
-- & rejection of p_payment_mode = 'live' inside place_order_atomic
-- (Execute inside a rolled-back test transaction with a valid test user_id and product_id)
-- Example:
-- BEGIN;
--   SET LOCAL ROLE authenticated;
--   SET LOCAL request.jwt.claims = '{"sub":"00000000-0000-0000-0000-000000000001","role":"authenticated"}';
--   SELECT public.place_order('ORD-8ARG-01','Test','t@whell.in','9999999999','{}'::jsonb,'[{"productId":"<PID>","size":"UK 8","qty":1}]'::jsonb,'idem-8arg-1',true);
--   SELECT public.place_order('ORD-RZP-01','Test','t@whell.in','9999999999','{}'::jsonb,'[{"productId":"<PID>","size":"UK 8","qty":2},{"productId":"<PID>","size":"UK 9","qty":1}]'::jsonb,'idem-rzp-1',false,'razorpay_test');
--   -- Expected exception: 'Invalid payment mode'
--   SELECT public.place_order('ORD-LIVE-01','Test','t@whell.in','9999999999','{}'::jsonb,'[{"productId":"<PID>","size":"UK 8","qty":1}]'::jsonb,'idem-live-1',false,'live');
-- ROLLBACK;

-- 3. Verify NULL p_target_status and non-razorpay_test order rejection in transition RPC
SELECT public.service_transition_razorpay_test_payment('order_nonexistent', null, null, null, 'webhook', null);
-- Expected: ERROR: Invalid p_target_status

-- 4. Verify Capture vs Cancellation, Capture vs Expiry, and Multi-item Exact-Once Stock Restoration
-- (Two-connection READ COMMITTED tests):
--   Session A: BEGIN; SELECT public.update_order_status('<ORDER_ID>', 'cancelled'); (hold lock)
--   Session B: BEGIN; SELECT public.service_transition_razorpay_test_payment('<RZP_ORDER_ID>', 'pay_1', 'captured', null, 'webhook', null); (blocks on orders FOR UPDATE)
--   Session A: COMMIT; -> stock restored once for all order_items
--   Session B: resumes -> returns {"ok": false, "late_capture_after_cancellation": true}, orders.payment_status remains 'pending'/'failed'
--   Repeat Session A with public.update_order_status('<ORDER_ID>', 'cancelled') again -> no-op, stock NOT restored twice.

-- 5. Verify Two Simultaneous Expiry Workers (FOR UPDATE OF o SKIP LOCKED):
--   Set orders.expires_at = now() - interval '5 minutes' for 2 eligible razorpay_test orders.
--   Session A & Session B concurrently execute: SELECT public.service_expire_abandoned_test_orders(1);
--   Expected: Session A expires order 1, Session B skips locked order 1 and expires order 2; total stock restored = exact sum of order_items.qty.

-- 6. Verify Duplicate Webhook Delivery & Stale Lease Token CAS:
--   SELECT public.service_claim_razorpay_webhook_event('evt_test_1', 'payment.captured', 'rzp_1', 'pay_1', 'hash1', 30);
--   -> returns outcome='claimed', lease_token=<T1>
--   Reclaim after expiry -> returns outcome='claimed', lease_token=<T2> (<> <T1>)
--   UPDATE public.payment_webhook_events SET status = 'failed' WHERE event_id = 'evt_test_1' AND status = 'processing' AND lease_token = '<T1>';
--   -> 0 rows affected.
