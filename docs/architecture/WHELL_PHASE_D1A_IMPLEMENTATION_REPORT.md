# WHELL — Phase D.1A Implementation Report (R2 SDK & Database Preparation)

**Project:** WHELL (`C:\Users\Acer\Downloads\whell-store-updated\whell`)
**Supabase Project:** `gaevrblykunymdothkoi` (migrations `0001`–`0012` applied; `0013` **not** applied)
**Date:** 2026-12-26

---

## 1. Initial Repository Audit
- **Package & Build Config:** Next.js `15.5.31`, TypeScript `5.9.3`, Tailwind CSS `4.3.5`.
- **Existing Media Serving & Helpers:**
  - `src/lib/asset.ts` (`asset(path)`) resolves `/images/...` and `/media/...`.
  - `src/lib/media/server.ts` + `src/app/media/[name]/route.ts` serve `.data/uploads/` with magic-byte sniffing (`png`/`jpg`/`webp`/`glb`).
  - `src/lib/admin/assets.ts` handles browser-only IndexedDB `.glb` blobs and Data URL images for Command Center demos.
- **Existing `public.media_assets` Schema & RLS (`0002_whell_commerce_schema.sql`):**
  - Columns: `id`, `name`, `object_key` (unique), `url`, `kind`, `mime`, `size_bytes`, `uploaded_by`, `created_at`.
  - Grants found: `anon` revoked; `authenticated` granted `select, insert, delete` (**gap:** `UPDATE` grant was missing).

---

## 2. Dependencies Installed
- `@aws-sdk/client-s3`
- `@aws-sdk/s3-request-presigner`
- Installed via `npm install`, updating `package.json` and `package-lock.json` cleanly.

---

## 3. R2 Configuration, Client & Storage Abstraction
- **`src/lib/storage/r2-config.ts`** (`import "server-only"`):
  - Reads `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_PUBLIC_URL` strictly from server env vars (zero `NEXT_PUBLIC_*`).
  - Validates 32-hex `R2_ACCOUNT_ID`, S3-safe `R2_BUCKET_NAME`, and strict `https://` `R2_PUBLIC_URL` (rejecting credentials, query strings, and fragments; stripping trailing slashes).
  - Returns `null` when absent or malformed; never logs keys or provides dummy credentials.
- **`src/lib/storage/r2-client.ts`** (`import "server-only"`):
  - Reusable `S3Client` factory (`getR2Client()`) targeting `https://${accountId}.r2.cloudflarestorage.com` with `region: "auto"`. Returns `null` when R2 config is unavailable.
- **`src/lib/storage/media-storage.ts`** (`import "server-only"`):
  - Explicit backend resolver (`getStorageBackendStatus()`, `resolveStorageMode()`) returning `"local"` vs `"r2"` without fake R2 success responses or rewriting existing local URLs.

---

## 4. Object-Key Validation Improvements (`src/lib/storage/object-keys.ts`)
- Runtime allowlist for `scope` (`ALLOWED_MEDIA_SCOPES`: `products/gallery`, `products/thumbnails`, `products/features`, `products/models`, `products/layers`, `collections`, `branding`, `admin`, `temporary`).
- Independent `productId` validation (`^[a-z0-9][a-z0-9-]{0,63}$`) inside both `validateUploadMetadata()` and `buildR2ObjectKey()`.
- `crypto.randomUUID()` default suffix, MIME-derived extensions (`webp`, `png`, `jpg`, `glb`), size limits (`8 MB` image, `50 MB` `.glb`), path-traversal rejection (`..`, `\`, `/`), and max key length `<= 256` under `whell-products/`.

---

## 5. Migration `0013` Corrections & RLS Policy Audit
File: `supabase/migrations_proposed/0013_media_assets_r2_preparation.sql` (**unapplied**).
- **Security Corrections Applied:**
  - Changed defaults for new rows to `status = 'pending'` and `is_public = false` (prevents exposing unconfirmed uploads).
  - Added `grant select, insert, update, delete on table public.media_assets to authenticated;` (fixes missing `UPDATE` grant from `0002` needed for two-phase upload confirmation).
  - Added `grant select on table public.media_assets to anon;` paired with `media_public_active_read`.
- **Complete `public.media_assets` RLS Policy Matrix:**
  1. `media_staff_read` (`SELECT`, `PERMISSIVE`, `authenticated`): `USING (private.has_staff_or_admin_role())`
  2. `media_admin_write` (`ALL`, `PERMISSIVE`, `authenticated`): `USING (private.has_admin_role()) WITH CHECK (private.has_admin_role())`
  3. `media_public_active_read` (`SELECT`, `PERMISSIVE`, `anon, authenticated`): `USING ((status = 'active' AND is_public = true) OR private.has_staff_or_admin_role())`
  - Because permissive policies combine via `OR`, `anon` and `customer` roles can read **only** `status = 'active' AND is_public = true`; `pending`, `deleted`, and `is_public = false` rows remain restricted to `staff`/`admin`/`super_admin`.

---

## 6. Files Created and Modified
- **Created:**
  - `src/lib/storage/r2-client.ts`
  - `src/lib/storage/media-storage.ts`
  - `docs/architecture/WHELL_PHASE_D1A_IMPLEMENTATION_REPORT.md`
- **Modified:**
  - `package.json`, `package-lock.json`
  - `src/lib/storage/r2-config.ts`
  - `src/lib/storage/object-keys.ts`
  - `supabase/migrations_proposed/0013_media_assets_r2_preparation.sql`
  - `docs/architecture/WHELL_PHASE_D0_R2_INTEGRATION_PREPARATION.md`

---

## 7. Tests Executed & Actual Results
- **Unit Validation Suite (`scratch/test-d1a.mjs`):** **9 / 9 PASSED**
  - MIME allowlist (`webp`/`png`/`jpeg`/`glb` pass; `svg`/`html`/`js`/`zip` fail)
  - Size boundaries (`1B`, `8MB` pass; `0`, `-5`, `8MB+1` fail; `50MB` GLB pass; `50MB+1` fail)
  - Invalid scope & missing/malformed `productId` rejections
  - Path traversal sanitization (`../../../../etc/passwd.exe` -> `whell-products/products/fr-01/gallery/passwd-<uuid>.webp`)
  - R2 config rejections (missing env, invalid hex `accountId`, invalid bucket name, `http://`, credentials/query in `R2_PUBLIC_URL`, and valid HTTPS normalization)
- **`npm run typecheck`:** **PASS** (exit code `0`)
- **`next build` (`.next-verify`):** **PASS** (exit code `0`; all 19 routes + middleware built cleanly).
- **Not Tested / Deferred:** Live Cloudflare R2 PUT/HEAD/DELETE operations (no R2 credentials/bucket provisioned yet; deferred to Phase D.1B).

---

## 8. Outstanding Blockers & Recommended Phase D.1B Steps
1. Provision Cloudflare R2 bucket (`whell-products`), CORS policy, and HTTPS public CDN domain, then populate `R2_*` in `.env.local`.
2. Approve and push `0013_media_assets_r2_preparation.sql`.
3. Implement `POST /api/admin/media/upload`, `POST /api/admin/media/confirm`, and `DELETE /api/admin/media/[id]` with server-side `admin`/`super_admin` checks and `audit_logs`.
