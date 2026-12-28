# WHELL — Phase D.4.4.4: Controlled Test Asset Provisioning (Read-Only Preflight Report)

*(**Strict Read-Only Preflight** — No R2 objects, DB records, migrations, source files, `.env*` files, or Cloudflare settings were created or modified.)*

---

## 1. Executive Summary
- **Current Architecture**: Two-phase presigned R2 upload (`POST /api/admin/media/upload-url` → direct R2 `PUT` → `POST /api/admin/media/confirm`), server-controlled private delivery (`GET /api/admin/media/[id]/url`, `120s` presigned `GetObjectCommand`), and soft-delete (`DELETE /api/admin/media/[id]`).
- **Existing Test Asset Availability**: `0` active/pending records in `public.media_assets` (previous test assets were soft-deleted in Phase C2).
- **Main Blocker**: Live authenticated Chrome preview of `SecureMediaImage` and `/api/admin/media/[id]/url` cannot be demonstrated while `0` active assets exist.
- **Preflight Assessment**: **PREFLIGHT READY FOR SEPARATE PROVISIONING APPROVAL** — The existing `temporary` scope/category safely supports provisioning one isolated private `.webp` test asset (`is_public = false`, `product_id = null`) with zero storefront impact and clean R2/DB soft-delete cleanup.

---

## 2. Code Architecture Findings
- **Upload Initiation (`POST /api/admin/media/upload-url`)**: Requires `admin` or `super_admin` (`requireMediaActor({ allowStaffRead: false })`), same-origin JSON request, validates MIME/extension/size/scope via `validateUploadMetadata()`, enforces DB pending quota (`15` per user) + memory burst limit, inserts `pending` row (`is_public = false`, `uploaded_by = actor.userId`), and signs a `300s` `PutObjectCommand` URL.
- **Confirmation (`POST /api/admin/media/confirm`)**: Verifies `status = 'pending'`, ownership (`uploaded_by === actor.userId || actor.role === 'super_admin'`), and R2 `HeadObjectCommand` (`ContentLength` & `ContentType`), then transitions to `status = 'active'` with `is_public = false` and logs `MEDIA_UPLOAD_CONFIRMED`.
- **Private Preview (`GET /api/admin/media/[id]/url` + `SecureMediaImage.tsx`)**: Requires `staff` (non-admin/non-temporary only), `admin`, or `super_admin`; returns `120s` presigned `GetObjectCommand` URL with `Cache-Control: no-store, no-cache, must-revalidate, private`.
- **Deletion (`DELETE /api/admin/media/[id]`)**: Requires `admin` or `super_admin`, validates `whell-products/` namespace (`isValidR2ObjectKey`), deletes R2 object via `DeleteObjectCommand`, sets `status = 'deleted'` and `is_public = false`, and logs `MEDIA_DELETED`.

---

## 3. Database Findings (`public.media_assets`)
- **Mandatory Columns**: `id` (UUID PK, default `gen_random_uuid()`), `name` (`text`), `object_key` (`text` unique), `url` (`text`), `kind` (`'image' | 'glb' | 'video' | 'document'`), `mime` (`text`), `size_bytes` (`bigint >= 0`), `category` (default `'gallery'`), `original_filename` (default `''`), `status` (default `'pending'`), `sort_order` (default `0`), `is_public` (default `false`), `created_at`, `updated_at`.
- **Nullable Association Columns**: `product_id` (`text`, FK → `public.products(id)` `ON DELETE SET NULL`), `collection_id` (`text`, FK → `public.collections(id)` `ON DELETE SET NULL`), `uploaded_by` (`uuid`), `layer_mesh_name` (`text`).
- **Supported Categories**: `'gallery'`, `'thumbnail'`, `'feature'`, `'model'`, `'layer'`, `'collection'`, `'branding'`, `'admin'`, `'temporary'`. *(No dedicated `'test'` category exists.)*
- **Lifecycle States**: `'pending'` → `'active'` → `'deleted'`.
- **RLS Policies**: `media_admin_write` (`ALL` for `admin`/`super_admin`), `media_staff_read` (`SELECT` for `staff`/`admin`/`super_admin`), `media_public_active_read` (`SELECT` for `anon`/`authenticated` only when `status = 'active' AND is_public = true`).

---

## 4. Safe Test Asset Specification
- **Proposed Filename**: `whell-private-media-verification.webp` (passes `validateFilenameExtension` and `sanitizeFileSlug`).
- **Proposed Scope / Category**: `temporary` (supported directly in `MediaLibrary` UI via `Scope: Temporary`, requires no `product_id` or `collection_id`, and is explicitly blocked from `publicUrl` and `/api/media/public/[id]`).
- **MIME & Size**: `image/webp`, `44` bytes (valid 1×1 lossless WebP, well under `8 MB`).
- **Proposed Visibility**: `is_public = false` (`publicUrl: null`).
- **Proposed Lifecycle State**: `status = 'active'` (after `confirm`).
- **Product / Collection Association**: `product_id = null`, `collection_id = null` (zero storefront impact).

---

## 5. Upload Feasibility
- **Permissions**: Requires `admin` or `super_admin` authenticated session via `MediaLibrary`.
- **Validation**: `image/webp` + `.webp` + `44` bytes + `scope: "temporary"` passes all `validateUploadMetadata()` and `buildR2ObjectKey()` checks (`whell-products/temporary/whell-private-media-verification-<uuid>.webp`).
- **Risks / Blockers**:
  - `chrome_devtools/upload_file` is blocked by MCP workspace-root restrictions on this host, so manual file selection in Chrome (or an authorized browser session) is required for the UI upload step.

---

## 6. Cleanup Strategy
- **Mechanism**: Execute `DELETE /api/admin/media/[id]` via `MediaLibrary` (`Delete` → `Delete asset`) once verification completes.
- **Behavior**: Immediately removes the R2 object (`DeleteObjectCommand`) and soft-deletes the DB record (`status = 'deleted'`, `is_public = false`), leaving an audit trail in `public.audit_logs` (`MEDIA_DELETED`).
- **Orphan Prevention**: Verified by running R2 `HeadObjectCommand` (`404 NotFound`) and `GET /api/admin/media?limit=50` (`total: 0`). Soft-deleted DB rows are irreversible via API (`404` on repeat delete) and excluded from default listings.

---

## 7. Security Assessment

| Risk | Assessment |
|---|---|
| **Accidental public exposure** | **Mitigated at app/DB layer** (`is_public = false`, `category = 'temporary'` blocked by `media_public_active_read` and `/api/media/public/[id]`). *Note*: Until `r2.dev` is disabled in D.4.5, the raw `r2.dev` URL is obscured by a random UUIDv4; delete or keep strictly temporary until cutover. |
| **Storefront visibility** | **None** (`product_id = null`, `collection_id = null`; storefront reads `public.products`/`public.collections`). |
| **Unauthorized private access** | **Mitigated** (`401` unauthenticated, `403` `customer` and `staff` on `temporary` category). |
| **Incorrect ownership** | **Mitigated** (`pending` confirmation bound to `uploaded_by` or `super_admin`). |
| **R2 / DB orphans & cleanup failure** | **Mitigated** (idempotent `DELETE` removes R2 object first, then soft-deletes DB row). |
| **Signed URL leakage** | **Mitigated** (`120s` TTL, `Cache-Control: no-store, private`, never stored in `localStorage` or logs). |

---

## 8. Proposed Execution Plan (For Future Approved Phase)
1. **Provision**: Select `Scope: Temporary` in `MediaLibrary` and upload `whell-private-media-verification.webp` (44 bytes) → `upload-url` (`200`) → R2 `PUT` (`200`) → `confirm` (`200`, `status: 'active'`, `is_public: false`, `category: 'temporary'`).
2. **Verify Private Delivery**:
   - `GET /api/admin/media` (`200`, `publicUrl: null`, no raw `url`).
   - Grid thumbnail & Preview Modal load via `GET /api/admin/media/[id]/url` (`200`, `Cache-Control: no-store, private`) → R2 presigned `GET` (`200`), zero `r2.dev` requests.
   - Unauthenticated `GET /api/admin/media/[id]/url` → `401`.
   - Public `GET /api/media/public/[id]` → `404` (`temporary` + `is_public = false` rejected).
   - *(Optional)* `staff` / `customer` session check → `403`.
3. **Cleanup**: Delete via `DELETE /api/admin/media/[id]` (`200`) → verify R2 `HeadObjectCommand` (`404`) and `GET /api/admin/media` (`total: 0`).

---

## 9. Required Approvals
Before executing the plan in Section 8, explicit separate approval is required for:
1. Uploading **one** 44-byte `whell-private-media-verification.webp` file (`scope: temporary`) to R2 bucket `whell-products` and creating its `public.media_assets` record in `gaevrblykunymdothkoi`.
2. Deleting that test asset via `DELETE /api/admin/media/[id]` after verification (leaving one soft-deleted audit record in `public.media_assets` / `public.audit_logs`).

---

## Final Verdict

**PREFLIGHT READY FOR SEPARATE PROVISIONING APPROVAL**

*(No assets were uploaded, no records were created, and `r2.dev` remains untouched. Awaiting your explicit approval to provision the single `temporary` test asset.)*
