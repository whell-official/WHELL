# WHELL — Phase 3: R2 Media Migration & Relationship Plan

**Project:** `D:\whell-store-updated\whell`  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Cloudflare R2 Bucket:** `whell-products`  
**Execution Mode:** STRICT READ-ONLY  
**Date:** 2026-12-28  
**References:** [WHELL_STATIC_TO_DYNAMIC_AUDIT.md](file:///d:/whell-store-updated/whell/docs/WHELL_STATIC_TO_DYNAMIC_AUDIT.md), [WHELL_PHASE_2_SUPABASE_SCHEMA_ASSESSMENT.md](file:///d:/whell-store-updated/whell/WHELL_PHASE_2_SUPABASE_SCHEMA_ASSESSMENT.md)

---

## 1. Phase 3A — Complete Media Inventory

### 1.1 Existing Local Media Assets (`public/images/`)

| File path | Size (bytes) | MIME type | Current reference location | Asset type | Associated entity | Still used? | Proposed R2 object key | Proposed `media_assets` relationship | Access |
|---|---|---|---|---|---|---|---|---|---|
| `public/images/products/fit-rat-01.webp` | `84,938` | `image/webp` | `src/data/products.ts`, `src/lib/admin/data.ts`, `0004_seed_fit_rat.sql`, `Products.tsx` (fallback) | Product image / poster | Product `fr-01` (`FIT RAT 01`) | Yes | `whell-products/products/fr-01/gallery/<slug>-<uuid>.webp` | `product_id = 'fr-01'`, `category = 'gallery'`, `media_role = 'primary'`, `sort_order = 0` | Public (`is_public = true`, `status = 'active'`) |
| `public/images/products/fit-rat-02.webp` | `106,138` | `image/webp` | `src/data/products.ts`, `src/lib/admin/data.ts`, `0004_seed_fit_rat.sql` | Product image / poster | Product `fr-02` (`FIT RAT 02`) | Yes | `whell-products/products/fr-02/gallery/<slug>-<uuid>.webp` | `product_id = 'fr-02'`, `category = 'gallery'`, `media_role = 'primary'`, `sort_order = 0` | Public (`is_public = true`, `status = 'active'`) |
| `public/images/products/fit-rat-03.webp` | `97,176` | `image/webp` | `src/data/products.ts`, `src/lib/admin/data.ts`, `0004_seed_fit_rat.sql` | Product image / poster | Product `fr-03` (`FIT RAT 03`) | Yes | `whell-products/products/fr-03/gallery/<slug>-<uuid>.webp` | `product_id = 'fr-03'`, `category = 'gallery'`, `media_role = 'primary'`, `sort_order = 0` | Public (`is_public = true`, `status = 'active'`) |
| `public/images/products/fit-rat-04.webp` | `100,656` | `image/webp` | `src/data/products.ts`, `src/lib/admin/data.ts`, `0004_seed_fit_rat.sql` | Product image / poster | Product `fr-04` (`FIT RAT 04`) | Yes | `whell-products/products/fr-04/gallery/<slug>-<uuid>.webp` | `product_id = 'fr-04'`, `category = 'gallery'`, `media_role = 'primary'`, `sort_order = 0` | Public (`is_public = true`, `status = 'active'`) |
| `public/images/collection-fit-rat.webp` | `206,470` | `image/webp` | `src/data/collections.ts`, `0004_seed_fit_rat.sql`, `HomeView.tsx`, `CollectionView.tsx` | Collection banner | Collection `fit-rat` (`FIT RAT`) | Yes | `whell-products/collections/fit-rat-banner-<uuid>.webp` | `collection_id = 'fit-rat'`, `category = 'collection'`, `media_role = 'banner_desktop'`, `sort_order = 0` | Public (`is_public = true`, `status = 'active'`) |

### 1.2 Other Media Consumers in Codebase
- **3D Models (`Viewer3D.tsx`, `ModelCanvas.tsx`, `Studio3D.tsx`):** Currently `modelUrl` is `null` on all 4 products (`fr-01`..`fr-04`). When GLB models (`model/gltf-binary`, max 50 MB) are uploaded, they use scope `products/models` (`category = 'model'`, `media_role = 'model'`).
- **Product Galleries, Swatches, Cart & Checkout (`ProductCard.tsx`, `ProductGallery.tsx`, `ColourSwatchPicker.tsx`, `CartLine.tsx`, `ConfirmationView.tsx`):** Render `product.posterUrl` and `product.images[]` via `asset(...)`.
- **Admin Media Library (`Admin.tsx`, `SecureMediaImage.tsx`):** Uses `/api/admin/media`, `/api/admin/media/upload-url`, `/api/admin/media/confirm`, `/api/admin/media/[id]`, and `/api/admin/media/[id]/url`.

---

## 2. Phase 3B — Media Relationship Architecture

Use `public.media_assets` as the single source of truth for all R2 objects, avoiding duplicate media tables:

| Entity | Relationship to `public.media_assets` |
|---|---|
| `products` | `media_assets.product_id -> products.id` (`gallery`, `thumbnail`, `feature`, `layer`, `model`) ordered by `sort_order` and distinguished by `media_role` (`primary`, `gallery`, `thumbnail`, `feature`, `layer`, `model`). |
| `product_variants` | Optional `media_assets.variant_id -> product_variants.id` (Migration 0015) for variant/color-specific images. |
| `collections` | `collections.banner_media_id` & `collections.thumbnail_media_id` (Migration 0015) + `media_assets.collection_id -> collections.id`. |
| `categories` | `categories.thumbnail_media_id -> media_assets.id` (Migration 0015). |
| `homepage_sections` | `homepage_sections.desktop_media_id` & `mobile_media_id -> media_assets.id` (Migration 0015). |
| `site_settings` | `site_settings.logo_media_id` & `favicon_media_id -> media_assets.id` (Migration 0015). |

---

## 3. Phase 3C — Object Key Architecture (Validated Against `object-keys.ts`)

### Current `SAFE_R2_KEY` Validation (`src/lib/storage/object-keys.ts`)
Currently, `isValidR2ObjectKey()` enforces:
```regex
^whell-products/(products/[a-z0-9][a-z0-9-]{0,63}/(gallery|thumbnails|features|models|layers)|collections|branding|admin|temporary)/[a-z0-9][a-z0-9-]{0,100}\.(webp|png|jpg|avif|glb)$
```

### Alignment & Recommended Structure
- **Already supported without changing `SAFE_R2_KEY`:**
  - `whell-products/products/{product-id}/gallery/{slug}-{uuid}.{ext}` (use `media_role = 'primary'` in DB for the primary image)
  - `whell-products/products/{product-id}/thumbnails/{slug}-{uuid}.{ext}`
  - `whell-products/products/{product-id}/features/{slug}-{uuid}.{ext}`
  - `whell-products/products/{product-id}/models/{slug}-{uuid}.glb`
  - `whell-products/products/{product-id}/layers/{slug}-{uuid}.{ext}`
  - `whell-products/collections/{slug}-{uuid}.{ext}`
  - `whell-products/branding/{slug}-{uuid}.{ext}`
  - `whell-products/admin/{slug}-{uuid}.{ext}` (always private)
  - `whell-products/temporary/{slug}-{uuid}.{ext}` (always private)
- **Optional Phase 5/6 extension to `object-keys.ts` (if nested paths are desired):**
  - Add `homepage` scope (`whell-products/homepage/...`) and optional `collections/{collection-id}/...` subpath to `ALLOWED_MEDIA_SCOPES`, `scopeToCategory`, and `SAFE_R2_KEY`.
  - Keep `products/{id}/gallery/` + `media_role = 'primary'` rather than adding a separate `primary/` folder so existing `object-keys.ts` validation remains compatible with all existing tests.

---

## 4. Public / Private Access Matrix

| Category / Scope | `is_public` Default | Public Endpoint (`/api/media/public/[id]`) | Admin Preview (`/api/admin/media/[id]/url`) |
|---|---|---|---|
| `gallery`, `thumbnail`, `feature`, `model`, `layer`, `collection`, `branding` | `false` on upload; `true` when published | Allowed **only** when `status = 'active'` AND `is_public = true` | Allowed for `staff`, `admin`, `super_admin` |
| `homepage` (future) | `false` on upload; `true` when section published | Allowed **only** when `status = 'active'` AND `is_public = true` | Allowed for `staff`, `admin`, `super_admin` |
| `admin`, `temporary` | Always `false` | **Always 404** (`isPrivateOnlyCategory`) | Allowed for `admin`/`super_admin` (and uploader) |
| Any `pending` or `deleted` row | `false` | **Always 404** | `pending` restricted to uploader/`admin`; `deleted` blocked |

---

## 5. Phase 3D — Backfill Sequence & Verification Strategy

### Prerequisites
1. Migration `0015_dynamic_storefront_foundation.sql` reviewed and approved (provides `media_role`, `alt_text`, `collections.banner_media_id`, etc.).
2. Separate owner approval for Phase 4 backfill execution.

### Per-Asset Backfill Steps (for each of the 5 assets in Section 1.1)
1. **Upload via existing 2-phase workflow** (or approved admin backfill script using `PutObjectCommand` + `HeadObjectCommand`):
   - Generate key matching `SAFE_R2_KEY` (e.g., `whell-products/products/fr-01/gallery/fit-rat-01-<uuid>.webp`).
   - Upload binary to `whell-products` with `ContentType: 'image/webp'`.
   - Verify object via `HeadObjectCommand` (`ContentLength` matches exact byte size, `ContentType = 'image/webp'`).
2. **Insert / Activate `public.media_assets` row:**
   - Set `status = 'active'`, `is_public = true`, `product_id` / `collection_id`, `category`, `media_role`, `sort_order = 0`.
3. **Update `public.products` / `public.collections`:**
   - Update `poster_url` and `images` to `/api/media/public/<media_id>` (and `collections.image_url` + `banner_media_id`).
4. **Verify Delivery:**
   - `GET /api/media/public/<media_id>` returns `302` redirect to short-lived presigned R2 URL (`Cache-Control: public, max-age=60, s-maxage=60`).
   - Storefront `/`, `/shop`, `/collections/fit-rat`, `/products/fit-rat-01..04` render all images with HTTP 200.
5. **Only after full verification:** Remove `public/images/` local files in Phase 8.

### Rollback Procedure
- Before Phase 8 deletion, `public/images/*` remains intact on disk.
- If any R2-backed URL fails in production, revert `products.poster_url` / `products.images` / `collections.image_url` back to `/images/...` and set `media_assets.is_public = false` without deleting R2 objects until diagnosed.

---

## 6. Phase 3E — Dynamic Media Rendering Architecture

- **Public Storefront (`ProductCard`, `ProductGallery`, `Viewer3D`, `CollectionView`, `HomeView`):**
  - Storefront queries resolve active, public `media_assets` IDs to `/api/media/public/{id}` (never raw `r2.dev` URLs and never persisted presigned URLs).
  - `Viewer3D` resolves `posterUrl` and `modelUrl` identically (`/api/media/public/{id}` when published).
  - Components gracefully handle `null`/missing media with clean fallback states (no broken `<img>` icons).
- **Admin Command Center (`SecureMediaImage.tsx`, `Admin.tsx`, `Products.tsx`):**
  - Private/draft/pending assets continue using `previewUrl` (`/api/admin/media/{id}/url`) with `cache: "no-store"` and automatic refresh on expiry.
  - Temporary signed URLs are held only in ephemeral component state, never in `localStorage` or database columns.

---

## 7. Dependencies, Risks & Unresolved Questions

- **Dependency on Migration 0015:** `media_role`, `alt_text`, `collections.banner_media_id`, and `homepage_sections.*_media_id` require `0015` to be approved and applied first.
- **302 Redirect Caching vs. Image Optimization:** `/api/media/public/[id]` issues a `302` to a 300s presigned R2 URL with `max-age=60`. Standard `<img>` tags handle this cleanly; if `next/image` optimization is introduced later, `images.remotePatterns` or `unoptimized` behavior with `302` redirects should be tested.
- **CORS for `r2.dev` / Custom Domain:** Production storefront `<img>` and Three.js `GLTFLoader` (`Viewer3D` fetching `.glb` via `fetch`/XHR) will require production origin CORS (`GET`, `HEAD`) on the `whell-products` R2 bucket.

---

## 8. Final Verdict

**READY FOR PHASE 4**

All local assets, `SAFE_R2_KEY` constraints, public/private delivery endpoints, and `media_assets` relationships are mapped and verified. Ready to design the Phase 4 data backfill & migration plan upon approval.
