# WHELL — Phase 8B.2: Production GLB Upload Failure Forensic Report

**Project:** `D:\whell-store-updated\whell`  
**Production URL:** `https://stepwhell.netlify.app/`  
**R2 Bucket:** `whell-products`  
**Date:** 2027-01-02  
**Mode:** Strictly Read-Only Forensic Investigation (No code, DB, R2, or deployment changes)

---

## Final Verdict

**`ROOT CAUSE IDENTIFIED`**

---

## 1. Executive Summary

Uploading `designer-sneaker.glb` in **Admin Command Center → Creative Studio → 3D Studio** on `https://stepwhell.netlify.app/` fails at **Stage 5 (Browser `PUT` to Cloudflare R2)** because the `whell-products` R2 bucket CORS policy currently permits only `http://localhost:3000` and rejects `Origin: https://stepwhell.netlify.app` with **`HTTP 403`** on the `OPTIONS` preflight. Browser `fetch()` throws a `TypeError` on the blocked CORS `PUT`, which `uploadMediaToR2()` (`src/lib/storage/admin-upload.ts:81-86`) catches and surfaces as `"Network error uploading designer-sneaker.glb."`.

Separately, the `"Workspace mode: Local development seed"` card in the sidebar is **hardcoded static JSX** in `src/components/admin/layout.tsx:179-184` (it is not dynamically reading `session.mode` or API connectivity), while `Studio3D` and `MediaLibrary` actually use the live `/api/admin/products` and `/api/admin/media/*` APIs.

---

## 2. Upload Pipeline Diagram

```
[1. Select designer-sneaker.glb]
        │
        ▼
[2. validateModelFile() in src/lib/admin/assets.ts]  ──(Draco / glTF v2 / <= 50MB)
        │ OK
        ▼
[3. POST /api/admin/media/upload-url]  ──(Auth + RBAC + pending DB insert + presign PUT)
        │ 200 OK (uploadUrl, mediaId, requiredHeaders)
        ▼
[4. Browser OPTIONS preflight → R2 *.r2.cloudflarestorage.com]
        │ ❌ HTTP 403 (Origin: https://stepwhell.netlify.app not in AllowedOrigins)
        ▼
[5. Browser fetch(uploadUrl, { method: 'PUT' }) throws TypeError]
        │
        ▼
[6. catch block in src/lib/storage/admin-upload.ts:81-86]
        └─▶ UI displays: "Network error uploading designer-sneaker.glb."
            (Leaves a 'pending' row in public.media_assets; /confirm is never reached)
```

---

## 3. Exact Failure Stage

- **Failing stage:** **Browser `OPTIONS` CORS preflight / direct `PUT` to Cloudflare R2** (`src/lib/storage/admin-upload.ts:53`).
- **Secondary effect:** Because `POST /api/admin/media/upload-url` already succeeded before the R2 `PUT`, each failed attempt leaves a `status = 'pending'` row in `public.media_assets` (counting toward the 15-pending-upload per-user quota).

---

## 4. Evidence & HTTP Status Codes

- **Live Netlify `/api/admin/products` probe:** `HTTP 401` when unauthenticated (confirming the route is deployed and protected on `https://stepwhell.netlify.app/`).
- **Live Read-Only R2 CORS `OPTIONS` Preflight (`whell-products`, `Access-Control-Request-Method: PUT`, `Access-Control-Request-Headers: content-type`):**
  - `Origin: http://localhost:3000` → **`HTTP 204`** (`Access-Control-Allow-Origin: http://localhost:3000`, `Access-Control-Allow-Methods: PUT, GET, HEAD`, `Access-Control-Allow-Headers: content-type`)
  - `Origin: https://stepwhell.netlify.app` → **`HTTP 403`**
  - `Origin: https://whell.in` → **`HTTP 403`**

---

## 5. R2 CORS Analysis

The `whell-products` bucket CORS policy currently includes only `http://localhost:3000`. It does **not** include `https://stepwhell.netlify.app` (or `https://whell.in`). Presigned `PutObjectCommand` URLs require:
- `AllowedOrigins`: `http://localhost:3000`, `https://stepwhell.netlify.app` (and `https://whell.in` once DNS is active)
- `AllowedMethods`: `PUT`, `GET`, `HEAD`
- `AllowedHeaders`: `content-type`

---

## 6. Admin Workspace Mode Analysis

- **Why `"Local development seed"` appears:** `src/components/admin/layout.tsx:179-184` renders static text `"Local development seed / Demo records only. Connect the API for production data."` unconditionally regardless of `session.mode`.
- **Actual backend state:** `AdminSessionSync.tsx` sets `session.mode = "API"`, `Studio3D.tsx` fetches live products from `GET /api/admin/products` and `.glb` assets from `GET /api/admin/media?kind=glb`, and uploads go to `/api/admin/media/upload-url` → R2 → `/api/admin/media/confirm`.
- **Hybrid caveat:** While `Studio3D` and `MediaLibrary` use live APIs, `useAppStore` (`makeDB()`) still initializes `localStorage` demo records for legacy admin tabs (`Products`, `Commerce`, `Dashboard`, etc.).

---

## 7. Root Cause Classification

- **Primary Root Cause (External / Infrastructure Config):** **Cloudflare R2 CORS `AllowedOrigins` missing `https://stepwhell.netlify.app`**, causing `HTTP 403` on preflight and `TypeError` in browser `fetch(uploadUrl, { method: 'PUT' })`.
- **Secondary UX/Diagnostic Cause (Frontend):**
  1. `src/lib/storage/admin-upload.ts:81-86` collapses `upload-url` / R2 `PUT` / `confirm` network exceptions into a single generic `"Network error uploading ..."` message instead of identifying the R2 `PUT` stage (e.g., CORS/network failure during direct storage upload).
  2. `src/components/admin/layout.tsx:179-184` hardcodes `"Local development seed"` instead of reflecting `session?.mode === 'API'`.

---

## 8. Files Responsible

- **Infrastructure:** Cloudflare R2 bucket `whell-products` CORS configuration (missing `https://stepwhell.netlify.app`).
- [admin-upload.ts](file:///d:/whell-store-updated/whell/src/lib/storage/admin-upload.ts#L53-L87): generic catch error on R2 `PUT` failure.
- [Studio3D.tsx](file:///d:/whell-store-updated/whell/src/components/admin/pages/Studio3D.tsx): invokes `uploadMediaToR2()`.
- [layout.tsx](file:///d:/whell-store-updated/whell/src/components/admin/layout.tsx#L179-L184): hardcoded `"Local development seed"` sidebar badge.

---

## 9. Recommended Minimal Remediation (Await Approval)

1. **Cloudflare Dashboard (Required):** Add `https://stepwhell.netlify.app` (and `https://whell.in` when live) to `AllowedOrigins` in `whell-products` R2 CORS policy (`PUT`, `GET`, `HEAD`, header `content-type`).
2. **Stage-specific error message (Optional, low-risk):** In `src/lib/storage/admin-upload.ts`, distinguish a `fetch(uploadUrl, { method: 'PUT' })` failure (`"Direct upload to storage was blocked or interrupted (check R2 CORS / network)."`) from `/api/admin/media/upload-url` or `/confirm` errors.
3. **Workspace badge accuracy (Optional, low-risk):** In `src/components/admin/layout.tsx`, show `"Connected (Media & 3D APIs)"` when `session?.mode === 'API'` (noting demo seed for unmigrated tabs) rather than unconditional `"Local development seed"`.
4. **Pending row cleanup:** After CORS is fixed, inspect/clean up any `pending` `media_assets` rows left by the failed upload attempts.

---

## 10. Risks & Verification Steps

- **Risk:** Updating R2 CORS in Cloudflare Dashboard is additive (`AllowedOrigins` list); ensure `http://localhost:3000` remains in the list so local dev continues working.
- **Verification after CORS update:**
  1. Run `OPTIONS` preflight for `Origin: https://stepwhell.netlify.app` → confirm `HTTP 204` and `Access-Control-Allow-Origin: https://stepwhell.netlify.app`.
  2. Upload `designer-sneaker.glb` in `https://stepwhell.netlify.app/account?panel=/3d-studio` → verify `upload-url` (`200`), R2 `PUT` (`200`), `confirm` (`200`), and private/public preview.
