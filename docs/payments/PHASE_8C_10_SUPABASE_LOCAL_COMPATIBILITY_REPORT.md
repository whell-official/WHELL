# WHELL Phase 8C.12 — Production Checkout & Order Compatibility Audit

**Project:** `D:\whell-store-updated\whell`  
**Production Supabase:** `gaevrblykunymdothkoi`  
**Objective:** Audit the existing production checkout, order lifecycle, database functions, payment status handling, and stock management to establish a verified compatibility baseline for future Razorpay Test Mode integration.

## 1. STRICT EXECUTION RULES

This is a READ-ONLY forensic audit.

Absolutely prohibited:

- Do not execute INSERT, UPDATE, DELETE, ALTER, DROP, TRUNCATE, or any other database mutation.
- Do not apply Migration 0018 or any proposed migration.
- Do not create test orders, users, products, or payment records.
- Do not call checkout or order-placement APIs.
- Do not trigger payment verification, cancellation, refunds, or webhooks.
- Do not modify production or staging Supabase.
- Do not modify source files, migrations, environment variables, or credentials.
- Do not install dependencies.
- Do not commit, push, deploy, or publish anything.
- Do not modify EcoPoints, GST, TCS, TDS, accounting, or settlement logic.

Use only read-only SQL inspection and source-code analysis.

Never expose secret values, API keys, access tokens, or database credentials in the report.

## 2. DATABASE BASELINE VERIFICATION

Inspect the production database and verify:

- Existing migration history (0001–0017).
- `public.orders` complete column definitions.
- `public.order_items` complete column definitions.
- `public.product_variants` complete column definitions.
- Existing indexes and constraints.
- Foreign-key relationships.
- RLS enablement and policies.
- Existing triggers.
- Relevant function definitions and permissions.

Confirm that Migration 0018 remains unapplied and that the following are absent:

- `orders.payment_mode`
- `orders.expires_at`
- `payment_attempts`
- `payment_webhook_events`
- Migration 0018 Razorpay-specific functions.

Do not assume prior audit results are still accurate. Verify the current state.

## 3. CHECKOUT FLOW AUDIT

Trace the complete checkout execution path:

Frontend checkout component
→ checkout API route
→ Supabase RPC
→ `public.place_order`
→ `private.place_order_atomic`
→ order creation
→ order item insertion
→ stock deduction
→ returned checkout response.

For each stage, identify:

- Exact source file and function.
- Input parameters.
- Authentication requirements.
- Server-side price calculation.
- Product publication and availability checks.
- Quantity validation.
- Stock locking and concurrency protection.
- Idempotency handling.
- Error handling.
- Returned data.

Verify whether the current checkout can distinguish demo orders from actual payment orders.

## 4. ORDER LIFECYCLE AUDIT

Inspect the existing order-status lifecycle.

Trace:

- placed
- packed
- shipped
- delivered
- cancelled.

Audit `public.update_order_status` and its underlying behavior.

Verify:

- Role authorization.
- Permitted state transitions.
- Cancellation behavior.
- Stock restoration.
- Duplicate cancellation protection.
- Audit-log creation.
- Transactional consistency.

Identify whether payment status and order status can become inconsistent.

## 5. PAYMENT STATUS AUDIT

Inspect the current `orders.payment_status` implementation.

Verify:

- Allowed values and constraints.
- Default payment status.
- How demo orders are identified.
- Whether any existing source code treats `payment_status = 'demo'` as successful payment.
- Whether payment status is modified by frontend code, API routes, database functions, or administrative operations.
- Whether any existing reporting or dashboard logic relies on `is_demo`.

Identify possible compatibility problems when introducing Razorpay Test Mode.

## 6. RAZORPAY INTEGRATION COMPATIBILITY

Without implementing anything, evaluate how Migration 0018 would interact with the existing architecture.

Specifically investigate:

1. Existing 8-argument `public.place_order` compatibility.
2. Existing 9-argument `private.place_order_atomic` compatibility.
3. RPC permissions and SECURITY DEFINER behavior.
4. Supabase PostgREST schema exposure.
5. Service-role-only operations.
6. Payment attempt creation and uniqueness.
7. Payment capture versus cancellation races.
8. Webhook idempotency and stale lease protection.
9. Expiration and stock restoration.
10. Isolation between demo, Razorpay test, and live payments.

Do not make assumptions about compatibility. Cite the exact function signatures and source-code locations.

## 7. FINANCIAL AND BUSINESS LOGIC PROTECTION

Confirm that proposed Razorpay integration does not alter:

- GST calculations.
- CGST, SGST, IGST, UGST.
- Section 52 TCS.
- Section 194 TDS.
- Partner payable calculations.
- Commission calculations.
- Settlement logic.
- GL accounting.
- EcoPoints.

Identify any indirect impact on financial reporting caused by payment-mode classification.

## 8. SECURITY AUDIT

Inspect:

- Checkout authentication and authorization.
- Customer order ownership.
- Admin and staff permissions.
- Service-role usage.
- API input validation.
- RPC execution grants.
- RLS policies.
- Webhook authentication boundaries.
- Sensitive information exposure.
- Potential client-side manipulation of order totals or payment states.

Do not expose secrets in the report.

## 9. REQUIRED DELIVERABLE

Create:

`PHASE_8C_12_PRODUCTION_CHECKOUT_COMPATIBILITY_AUDIT.md`

Include:

1. Executive summary.
2. Verified production database baseline.
3. Checkout execution sequence.
4. Order lifecycle analysis.
5. Payment-status behavior.
6. Razorpay compatibility assessment.
7. Financial isolation assessment.
8. Security findings.
9. Critical, high, medium, and low findings.
10. Exact file paths, function signatures, SQL definitions, and relevant line numbers.
11. Unresolved questions and testing limitations.
12. Recommended remediation sequence.

## 10. FINAL VERDICT

Choose one:

- APPROVED FOR RAZORPAY TEST MODE DEVELOPMENT
- APPROVED AFTER SPECIFIC REMEDIATIONS
- NOT APPROVED — CRITICAL ISSUES FOUND
- INCONCLUSIVE — INSUFFICIENT EVIDENCE

Clearly distinguish verified production database facts, source-code findings, and untested assumptions.

**Final instruction:** Do not fix anything during this phase. Do not modify production or local project files. This phase is strictly an audit, not an implementation.