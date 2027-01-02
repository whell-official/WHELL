# WHELL — Google OAuth Production Failure Investigation Report

**Project:** `D:\whell-store-updated\whell`  
**Production URL:** `https://stepwhell.netlify.app/`  
**Supabase Project:** `gaevrblykunymdothkoi`  
**Date:** 2027-01-02  
**Mode:** Strictly Read-Only Investigation (No code, Supabase, Google Cloud, or Netlify changes)

---

## Final Verdict

**`ROOT CAUSE IDENTIFIED`**

---

## 1. Executive Summary

Both Google Login and Google Signup fail on `https://stepwhell.netlify.app/` because **the Google OAuth provider is disabled in Supabase Auth (`gaevrblykunymdothkoi`)**. When the frontend invokes `supabase.auth.signInWithOAuth({ provider: "google", ... })`, Supabase's `/auth/v1/authorize` endpoint immediately returns **`HTTP 400 Bad Request`**:

```json
{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}
```

The frontend implementation (`AuthForm.tsx`, `src/lib/auth/client.ts`, `/auth/callback/route.ts`, `@supabase/ssr` clients, and middleware) is correctly implemented and is **not** the cause of the failure.

---

## 2. Authentication Architecture

- **Frontend:** `src/app/login/page.tsx` and `src/app/register/page.tsx` render `AuthView` → `AuthForm` (`src/components/account/AuthForm.tsx`).
- **OAuth Initiation:** `AuthForm.handleGoogleAuth()` (`AuthForm.tsx:54-65`) calls `authApi.signInWithGoogle(nextParam)` (`src/lib/auth/client.ts:192-208`).
- **Callback Exchange:** `src/app/auth/callback/route.ts` exchanges `?code=` via `supabase.auth.exchangeCodeForSession(code)` using `@supabase/ssr` (`createClient()` in `src/lib/supabase/server.ts`) to establish HttpOnly session cookies, then verifies the DB role via `fetchVerifiedRole()` and validates the redirect via `resolveLoginRedirect()` / `safeRedirectPath()`.

---

## 3. Google Login & Signup Flow

1. User clicks **Continue with Google** on `/login` or `/register`.
2. `authApi.signInWithGoogle(nextParam)` validates `nextPath` via `safeRedirectPath()`, builds `redirectTo = ${window.location.origin}/auth/callback?next=${encodeURIComponent(safeNext)}`, and calls `supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } })`.
3. Browser navigates to `https://gaevrblykunymdothkoi.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fstepwhell.netlify.app%2Fauth%2Fcallback...`.
4. **Failure occurs here** (`HTTP 400` JSON error from Supabase Auth) before redirecting to `accounts.google.com`.

---

## 4. Exact Failure Stage

- **Stage:** **Supabase Auth `/auth/v1/authorize` (`provider=google`)** — **Provider Configuration Failure**.
- **Not reached:** `accounts.google.com`, Google OAuth consent screen, `https://gaevrblykunymdothkoi.supabase.co/auth/v1/callback`, and `https://stepwhell.netlify.app/auth/callback`.

---

## 5. Evidence & HTTP Status Codes

Live read-only `GET` probe to `https://gaevrblykunymdothkoi.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fstepwhell.netlify.app%2Fauth%2Fcallback`:

```http
HTTP/1.1 400 Bad Request
Content-Type: application/json
sb-project-ref: gaevrblykunymdothkoi
x-sb-error-code: validation_failed

{"code":400,"error_code":"validation_failed","msg":"Unsupported provider: provider is not enabled"}
```

Live Netlify routes verified reachable:
- `GET https://stepwhell.netlify.app/login` → `HTTP 200`
- `GET https://stepwhell.netlify.app/register` → `HTTP 200`

---

## 6. Configuration Mismatches & Checklist

1. **Supabase Auth → Providers → Google (`gaevrblykunymdothkoi`):** Currently **disabled** (must be enabled with Google OAuth Client ID and Client Secret).
2. **Supabase Auth → URL Configuration (`gaevrblykunymdothkoi`):**
   - **Site URL:** Must be set to `https://stepwhell.netlify.app` (or `https://whell.in` once DNS is active).
   - **Redirect URLs allowlist:** Must include `https://stepwhell.netlify.app/auth/callback` (and `http://localhost:3000/auth/callback` for local development). *(Cannot be tested via `/authorize` until Google provider is enabled.)*
3. **Google Cloud Console → OAuth 2.0 Client:**
   - **Authorized JavaScript origins:** `https://stepwhell.netlify.app`, `https://gaevrblykunymdothkoi.supabase.co` (and `http://localhost:3000` for dev).
   - **Authorized redirect URIs:** `https://gaevrblykunymdothkoi.supabase.co/auth/v1/callback`.

---

## 7. Root Cause

**Classification:** **Provider configuration** (external Supabase Dashboard setting).  
Google OAuth is disabled in Supabase project `gaevrblykunymdothkoi`, causing `/auth/v1/authorize?provider=google` to reject both Google Login and Google Signup with `HTTP 400` (`Unsupported provider: provider is not enabled`).

---

## 8. Minimal Remediation Plan (No Code Changes Required)

1. In **Google Cloud Console → APIs & Services → Credentials**, create/verify an **OAuth 2.0 Web Client** with:
   - Authorized JavaScript origins: `https://stepwhell.netlify.app`, `https://gaevrblykunymdothkoi.supabase.co`
   - Authorized redirect URI: `https://gaevrblykunymdothkoi.supabase.co/auth/v1/callback`
2. In **Supabase Dashboard (`gaevrblykunymdothkoi`) → Authentication → Sign In / Providers → Google**, toggle **Enable Sign in with Google** ON and enter the Google **Client ID** and **Client Secret**.
3. In **Supabase Dashboard (`gaevrblykunymdothkoi`) → Authentication → URL Configuration**, set **Site URL** to `https://stepwhell.netlify.app` and add `https://stepwhell.netlify.app/auth/callback` to **Redirect URLs**.
4. *(Recommended)* Push Phase 8A (`src/lib/auth/client.ts` & `/api/auth/[action]` `410` cleanup) to `main` so Netlify has zero legacy auth fallback code.

---

## 9. Regression Test Plan (After Enabling Provider)

1. Re-run `GET https://gaevrblykunymdothkoi.supabase.co/auth/v1/authorize?provider=google&redirect_to=https%3A%2F%2Fstepwhell.netlify.app%2Fauth%2Fcallback` → confirm `HTTP 302` to `accounts.google.com` with `redirect_uri=https://gaevrblykunymdothkoi.supabase.co/auth/v1/callback`.
2. Test Google Signup with a new customer email on `https://stepwhell.netlify.app/register` → confirm `public.user_roles` assigns `customer`, HttpOnly session cookie is set, and user lands on `/account`.
3. Test Google Login with an existing customer/admin on `https://stepwhell.netlify.app/login` → confirm role-based redirect works and cancelled OAuth returns `?error=oauth_cancelled`.
