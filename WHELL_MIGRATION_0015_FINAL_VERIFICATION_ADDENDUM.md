# WHELL — Migration 0015 Final Verification Gate Addendum

**Project:** `D:\whell-store-updated\whell`  
**Target Migration:** [0015_dynamic_storefront_foundation_final.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0015_dynamic_storefront_foundation_final.sql)  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Date:** 2026-12-29  

---

## Final Verdict

**READY FOR ISOLATED DATABASE TESTING**

---

## 1. Static Verification Results

| # | Verification Area | Status | Evidence |
|---|---|---|---|
| 1 | Section 7a: 26 added columns (types, nullability, defaults) | **PASS** | `LEFT JOIN information_schema.columns` detects missing columns and asserts exact `data_type`, `is_nullable`, and `column_default` for all 26 columns (`11` `products`, `6` `collections`, `6` `site_settings`, `3` `media_assets`). |
| 2 | Section 7b: `CHECK` constraint names & definitions | **PASS** | Fixed `req.label` typo to `req.tbl \|\| '.' \|\| req.cname`; verifies both constraint existence and normalized `pg_get_constraintdef` semantics for `categories_no_self_parent`, `products_status_check`, `media_assets_category_check`, `sale_price`, `visibility`, `section_type`, `cta_href`, and `media_role`. |
| 3 | Section 7c: 10 exact single-column foreign keys | **PASS** | Verifies `array_length(conkey, 1) = 1`, `array_length(confkey, 1) = 1`, exact source column `conkey[1]`, and exact target column `confkey[1] = 'id'` for all 10 FKs (rejects composite FKs). |
| 4 | Category concurrency (`BEFORE STATEMENT` + `FOR EACH ROW`) | **PASS** | `trg_categories_lock_hierarchy` (`BEFORE INSERT OR UPDATE OF parent_id FOR EACH STATEMENT`) acquires `pg_advisory_xact_lock` **before** PostgreSQL takes row-level locks, preventing opposite-order multi-row deadlocks while leaving non-`parent_id` updates unlocked. `trg_categories_prevent_cycle` retains the `WITH RECURSIVE` cycle & 16-level depth check. |
| 5 | Visibility semantics (`public` / `unlisted` / `hidden`) | **PASS** | `listPublishedProducts` and `getProducts()` exclude `unlisted` and `hidden`; `getPublishedProductBySlug()` permits `unlisted` and rejects `hidden`. |
| 6 | Homepage CTA URL validation (`cta_href`) | **PASS** | SQL `CHECK` and `isSafeCtaHref()` ([service-utils.ts](file:///d:/whell-store-updated/whell/src/lib/services/service-utils.ts)) enforce valid DNS host labels + ports `1`–`65535`, and reject `//`, `\`, `%0x`/`%1x`/`%7f`, `/%2f`, `/%5c`, `javascript:`, `data:`, `vbscript:`, and whitespace. |
| 7 | Checkout RPCs, prices, inventory, auth & RBAC | **PASS** | Untouched. |

---

## 2. Actual Runtime Tests Executed (Node / TypeScript)

- **`npm run typecheck` (`tsc --noEmit`):** Exit code **`0`** (**PASS**).
- **`npm test`:** Exit code **`0`**, **`36/36` passed** (`0` failed, `0` skipped) — mocked Node unit tests including malformed HTTPS hosts/ports (`https://..`, `https://-bad.com`, `:0`, `:99999`), encoded controls, backslashes, protocol-relative URLs, and `unlisted` visibility.

---

## 3. Blocked / Unverified Database Checks

| Check | Status | Reason |
|---|---|---|
| Isolated PostgreSQL DDL execution of `0015_dynamic_storefront_foundation_final.sql` | **BLOCKED** | No local PostgreSQL or Docker Supabase instance running. |
| Concurrent multi-row & opposite-order category hierarchy tests | **BLOCKED** | Requires an isolated PostgreSQL database with two independent connections. |
| Live `gaevrblykunymdothkoi` `pg_catalog` preflight | **NOT VERIFIED** | No `psql`/SQL Editor query tool available; production execution prohibited. |
