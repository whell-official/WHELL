# WHELL — Phase D.0: Cloudflare R2 Integration Preparation

**Project:** WHELL (`C:\Users\Acer\Downloads\whell-store-updated\whell`)
**Supabase Project:** `gaevrblykunymdothkoi`
**Phase Status:** Preparation Only (no Cloudflare resources created, no production migrations applied)
**Date:** 2026-12-26

---

## 1. Existing Media Architecture
- **Storefront Asset Resolution:** `src/lib/asset.ts` (`asset(path)`) resolves `/images/...` and `/media/...` URLs for `ProductCard`, `ProductGallery`, `Viewer3D`, `CollectionView`, `CartLine`, `ConfirmationView`, and `HomeView`.
- **Local Server Media Pipeline (Legacy):**
  - `src/lib/media/server.ts` stores uploads in `.data/uploads/` with magic-byte sniffing (`png`, `jpg`, `webp`, `glb`), filename regex (`NAME`), `MAX_IMAGE = 8 MB`, `MAX_GLB = 50 MB`, and `glbNames()` mesh extraction.
  - `src/app/media/[name]/route.ts` serves uploaded files from `.data/uploads/` with `X-Content-Type-Options: nosniff` and immutable cache headers.
- **Command Center Media Pipeline (Client-Only Demo):**
  - `src/lib/admin/assets.ts` validates `.glb` v2 headers/meshes via `GLTFLoader` (`validateModelFile()`), stores `.glb` blobs in browser IndexedDB (`putBlob`/`getBlob`), and converts images to base64 Data URLs (`uploadImage()`).
  - Used by `src/components/admin/pages/Admin.tsx` (`MediaLibrary`), `Studio3D.tsx`, and `GalleryManager.tsx`.

---

## 2. Current Media Storage Locations & Availability Check
- **Referenced Storefront Paths:**
  - `/images/collection-fit-rat.webp` (`src/data/collections.ts`, Supabase `collections.image_url`)
  - `/images/products/fit-rat-01.webp` .. `fit-rat-04.webp` (`src/data/products.ts`, `src/lib/admin/data.ts`, Supabase `products.images` & `poster_url`)
- **Disk Availability Check (2026-12-26):**
  - `public/` directory: **does not exist** on disk (the 5 `.webp` files above return `exists on disk: false` and will 404 until restored or uploaded to R2).
  - `.data/uploads` directory: **does not exist** on disk.

---

## 3. Proposed Cloudflare R2 Architecture
- **Pattern:** Server-mediated two-phase presigned upload using AWS S3-compatible API (`@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`, to be installed in Phase D.1).
- **Client Scaffolding Added (No Secrets / No Fake Uploads):**
  - `src/lib/storage/r2-config.ts` — server-only (`import "server-only"`) env loader (`getR2Config()`, `isR2Configured()`). Returns `null` when R2 credentials are absent.
  - `src/lib/storage/object-keys.ts` — traversal-safe key generator (`buildR2ObjectKey()`) and metadata validator (`validateUploadMetadata()`).
- **Delivery:** Storefront resolves stable public CDN URLs (`R2_PUBLIC_URL/<object_key>`) or preserves existing `/images/...` paths seamlessly during gradual migration.

---

## 4. Object-Key Naming Convention
All objects live under `whell-products/` with immutable `<slug>-<uuid>.<ext>` filenames:

```text
whell-products/
  products/{product-id}/gallery/{slug}-{uuid}.{ext}
  products/{product-id}/thumbnails/{slug}-{uuid}.{ext}
  products/{product-id}/features/{slug}-{uuid}.{ext}
  products/{product-id}/models/{slug}-{uuid}.glb
  products/{product-id}/layers/{slug}-{uuid}.{ext}
  collections/{slug}-{uuid}.{ext}
  branding/{slug}-{uuid}.{ext}
  admin/{slug}-{uuid}.{ext}
  temporary/{slug}-{uuid}.{ext}
```

---

## 5. Media Database Compatibility Assessment (`public.media_assets`)
`0002_whell_commerce_schema.sql` currently defines:
`id`, `name`, `object_key` (unique), `url`, `kind` (`image | glb | video | document`), `mime`, `size_bytes`, `uploaded_by`, `created_at`.

**Gaps Identified for Phase D.1:**
- No `product_id` or `collection_id` foreign keys.
- No `category` (`gallery | thumbnail | feature | model | layer | collection | branding | admin`).
- No `status` (`pending | active | deleted`) for two-phase presigned upload confirmation.
- No `sort_order`, `original_filename`, `layer_mesh_name`, `is_public`, or `updated_at`.
- No public `SELECT` RLS policy for active public assets.

---

## 6. Proposed Migration (Not Applied)
Prepared at `supabase/migrations_proposed/0013_media_assets_r2_preparation.sql` (held outside `supabase/migrations/` until Phase D.1 approval). Adds the missing columns, indexes, `updated_at` trigger, and `media_public_active_read` policy while preserving existing records.

---

## 7. Upload API Security Design (Planned for Phase D.1)
1. **`POST /api/admin/media/upload`**:
   - Authenticates via `supabase.auth.getUser()` and verifies `admin` or `super_admin` in `public.user_roles` (never trusts client role or `user_metadata`).
   - Validates `mime` (`image/webp`, `image/png`, `image/jpeg`, `model/gltf-binary`), `sizeBytes` (`<= 8 MB` image, `<= 50 MB` `.glb`), and `productId` (`^[a-z0-9][a-z0-9-]{0,63}$`).
   - Generates safe `object_key` via `buildR2ObjectKey()`, inserts `pending` row in `public.media_assets`, signs short-lived (`60s`) R2 `PutObjectCommand` URL with `ContentLength` & `ContentType` constraints, and returns `{ assetId, uploadUrl, objectKey }`.
2. **`POST /api/admin/media/confirm`**:
   - Verifies `admin`/`super_admin`, verifies asset ownership/existence in `media_assets`, performs `HeadObjectCommand` on R2 to confirm object exists and size/MIME match, updates `status = 'active'` and `url`, and writes `audit_logs`.
3. **`DELETE /api/admin/media/[id]`**:
   - Verifies `admin`/`super_admin`, deletes object from R2 via `DeleteObjectCommand` using the DB's `object_key` (never client-supplied path), marks/deletes `media_assets` row, and writes `audit_logs`.

---

## 8. Environment Configuration Requirements
Documented in `.env.local.example` (strictly server-only, **never** `NEXT_PUBLIC_*`):
- `R2_ACCOUNT_ID`
- `R2_BUCKET_NAME`
- `R2_ACCESS_KEY_ID`
- `R2_SECRET_ACCESS_KEY`
- `R2_PUBLIC_URL`

---

## 9. Implementation Dependencies (Installed in Phase D.1A)
- `@aws-sdk/client-s3` and `@aws-sdk/s3-request-presigner` (installed in `package.json` / `package-lock.json` during Phase D.1A).

## 11. Phase D Implementation Sequence
1. **D.1A — SDK, Hardened Config/Keys & Migration 0013 Review:** Completed (server-only `r2-config.ts`, `r2-client.ts`, `object-keys.ts`, `media-storage.ts`, and corrected `0013` with `status = 'pending'`, `is_public = false`, and `UPDATE` grant).
2. **D.1B — R2 Infrastructure & Upload APIs:** Provision bucket/CORS/CDN domain, add `R2_*` env vars, apply `0013`, implement `upload`, `confirm`, and `DELETE` routes.
3. **D.2 — Command Center & Asset Migration:** Wire `MediaLibrary`, `Studio3D`, and `GalleryManager` to R2 APIs, upload `FIT RAT` assets, and run security/UI regression tests.

---

## 10. Risks & Unresolved Decisions
1. **Missing Local `public/images/` Files:** Local `.webp` files are currently absent on disk and must be restored/uploaded to R2 before images render.
2. **MIME Spoofing on Direct Presigned PUT:** Mitigated by `ContentType` signature binding on the presigned URL plus server-side `HeadObject` / magic-byte verification on confirm.
3. **Orphaned `pending` R2 Objects:** Mitigated by lifecycle rule on `temporary/` & periodic cleanup of unconfirmed `pending` rows.

---

## 11. Phase D Implementation Sequence
1. **D.1 — R2 Infrastructure & SDK:** Provision bucket/CORS/CDN domain, add `R2_*` env vars, install `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner`.
2. **D.2 — DB Migration & Upload APIs:** Apply `0013_media_assets_r2_preparation.sql`, implement `upload`, `confirm`, and `DELETE` routes.
3. **D.3 — Command Center & Asset Migration:** Wire `MediaLibrary`, `Studio3D`, and `GalleryManager` to R2 APIs, upload `FIT RAT` assets, and run security/UI regression tests.

---

## 12. Phase D.0 Test Results
- **`npm run typecheck`:** **PASS** (exit code `0`).
- **Local Media Availability Check:** Completed — confirmed `public/` and `.data/uploads` are absent on disk.
- **UI & Checkout Preservation:** Zero changes to storefront UI, Command Center UI, auth, or checkout routes.
