import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  fetchVerifiedRole,
  isAdminRole,
  resolveLoginRedirect,
  safeRedirectPath,
} from "@/lib/supabase/roles";
import { validateRegister } from "@/lib/validation/auth";

// ---------- 1. Role, redirect, and registration validation tests ----------

test("safeRedirectPath blocks open redirects and protocol-relative URLs", () => {
  assert.equal(safeRedirectPath("//evil.com"), null);
  assert.equal(safeRedirectPath("https://evil.com/phish"), null);
  assert.equal(safeRedirectPath("javascript:alert(1)"), null);
  assert.equal(safeRedirectPath("/account"), "/account");
  assert.equal(safeRedirectPath("/admin/media"), "/admin/media");
});

test("resolveLoginRedirect preserves role hierarchy and blocks privilege escalation", () => {
  assert.equal(isAdminRole("customer"), false);
  assert.equal(isAdminRole("staff"), true);
  assert.equal(isAdminRole("admin"), true);
  assert.equal(isAdminRole("super_admin"), true);

  assert.equal(resolveLoginRedirect("customer", "//evil.com"), "/");
  assert.equal(resolveLoginRedirect("admin", "//evil.com"), "/admin");
  assert.equal(resolveLoginRedirect("admin", "/account"), "/account");
  assert.equal(resolveLoginRedirect(null, "/account"), null);
});

test("fetchVerifiedRole fails closed when role is missing or inactive", async () => {
  const mockSb = (row: unknown, error: unknown = null) =>
    ({
      from: () => ({
        select: () => ({
          eq: () => ({
            maybeSingle: async () => ({ data: row, error }),
          }),
        }),
      }),
    }) as never;

  assert.deepEqual(
    await fetchVerifiedRole(mockSb({ role: "customer", is_active: true }), "u1"),
    { role: "customer", isActive: true }
  );
  assert.deepEqual(
    await fetchVerifiedRole(mockSb({ role: "admin", is_active: true }), "u2"),
    { role: "admin", isActive: true }
  );
  assert.equal(await fetchVerifiedRole(mockSb({ role: "admin", is_active: false }), "u3"), null);
  assert.equal(await fetchVerifiedRole(mockSb({ role: "owner", is_active: true }), "u4"), null);
  assert.equal(await fetchVerifiedRole(mockSb(null, { message: "err" }), "u5"), null);
});

test("validateRegister enforces existing email/password signup rules", () => {
  const bad = validateRegister({
    name: "A",
    email: "not-an-email",
    phone: "123",
    password: "short",
    confirm: "mismatch",
    updates: false,
  });
  assert.ok(bad.name && bad.email && bad.phone && bad.password && bad.confirm);

  const ok = validateRegister({
    name: "Fit Rat",
    email: "runner@whell.in",
    phone: "9876543210",
    password: "Password123",
    confirm: "Password123",
    updates: true,
  });
  assert.deepEqual(ok, {});
});

// ---------- 2. Mocked OAuth initiation and /auth/callback tests ----------

const cbState = {
  codeSuccess: true,
  userId: "user-1",
  role: "customer" as string | null,
  isActive: true,
  oauthCalls: [] as Array<{ provider: string; options?: { redirectTo?: string } }>,
};

function installAuthMocks() {
  const distSrc = path.resolve(__dirname, "..", "src");

  const envPath = require.resolve(path.join(distSrc, "lib/supabase/env.js"));
  require.cache[envPath] = {
    id: envPath,
    filename: envPath,
    loaded: true,
    exports: {
      isSupabaseConfigured: () => true,
      getSupabaseEnv: () => ({ url: "https://example.supabase.co", key: "anon" }),
    },
  } as NodeJS.Module;

  const sbServerPath = require.resolve(path.join(distSrc, "lib/supabase/server.js"));
  require.cache[sbServerPath] = {
    id: sbServerPath,
    filename: sbServerPath,
    loaded: true,
    exports: {
      createClient: async () => ({
        auth: {
          exchangeCodeForSession: async () =>
            cbState.codeSuccess
              ? { data: { user: { id: cbState.userId } }, error: null }
              : { data: { user: null }, error: { message: "Invalid code" } },
          verifyOtp: async () => ({ data: { user: null }, error: { message: "Invalid" } }),
        },
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () =>
                cbState.role
                  ? { data: { role: cbState.role, is_active: cbState.isActive }, error: null }
                  : { data: null, error: null },
            }),
          }),
        }),
      }),
    },
  } as NodeJS.Module;

  const sbClientPath = require.resolve(path.join(distSrc, "lib/supabase/client.js"));
  require.cache[sbClientPath] = {
    id: sbClientPath,
    filename: sbClientPath,
    loaded: true,
    exports: {
      createClient: () => ({
        auth: {
          signInWithOAuth: async (args: { provider: string; options?: { redirectTo?: string } }) => {
            cbState.oauthCalls.push(args);
            return { data: { url: "https://accounts.google.com/o/oauth2/auth" }, error: null };
          },
        },
      }),
    },
  } as NodeJS.Module;
}

installAuthMocks();

const callbackRoute = require("@/app/auth/callback/route");
const { authApi } = require("@/lib/auth/client");

test("Google OAuth initiation constructs safe callback URL", async () => {
  cbState.oauthCalls = [];
  (globalThis as Record<string, unknown>).window = {
    location: { origin: "http://localhost:3000" },
  };

  const res = await authApi.signInWithGoogle("/account");
  assert.equal(res.ok, true);
  assert.equal(cbState.oauthCalls.length, 1);
  assert.equal(cbState.oauthCalls[0].provider, "google");
  assert.equal(
    cbState.oauthCalls[0].options?.redirectTo,
    "http://localhost:3000/auth/callback?next=%2Faccount"
  );

  // Unsafe next parameter is omitted so /auth/callback routes by verified role
  await authApi.signInWithGoogle("//evil.com");
  assert.equal(
    cbState.oauthCalls[1].options?.redirectTo,
    "http://localhost:3000/auth/callback"
  );
});

test("/auth/callback handles success, cancellation, errors, missing code, unsafe redirect, and roles", async () => {
  // 1. Successful callback for customer
  cbState.codeSuccess = true;
  cbState.role = "customer";
  const okRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?code=valid-code&next=/account")
  );
  assert.equal(okRes.headers.get("location"), "http://localhost:3000/account");

  // 2. Existing admin role is preserved
  cbState.role = "admin";
  const adminRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?code=valid-code&next=/account")
  );
  assert.equal(adminRes.headers.get("location"), "http://localhost:3000/account");

  // 3. Unsafe ?next=//evil.com falls back to role default (/admin for admin, / for customer)
  const unsafeNextRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?code=valid-code&next=//evil.com")
  );
  assert.equal(unsafeNextRes.headers.get("location"), "http://localhost:3000/admin");

  cbState.role = "customer";
  const customerHomeRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?code=valid-code")
  );
  assert.equal(customerHomeRes.headers.get("location"), "http://localhost:3000/");

  // 4. OAuth cancellation (access_denied)
  const cancelRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?error=access_denied")
  );
  assert.equal(cancelRes.headers.get("location"), "http://localhost:3000/login?error=oauth_cancelled");

  // 5. Generic OAuth error
  const errRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?error=server_error")
  );
  assert.equal(errRes.headers.get("location"), "http://localhost:3000/login?error=oauth_failed");

  // 6. Missing code
  const missingCodeRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback")
  );
  assert.equal(missingCodeRes.headers.get("location"), "http://localhost:3000/login?error=auth_callback");

  // 7. Missing active role
  cbState.role = null;
  const noRoleRes = await callbackRoute.GET(
    new NextRequest("http://localhost:3000/auth/callback?code=valid-code")
  );
  assert.equal(noRoleRes.headers.get("location"), "http://localhost:3000/login?error=no_role");
});

test("Phase 8A: legacy /api/auth/[action] rejects all requests with 410 and no local JSON auth remains", async () => {
  const fs = await import("node:fs");
  const legacyRoute = require("@/app/api/auth/[action]/route");

  const getRes = await legacyRoute.GET();
  assert.equal(getRes.status, 410);
  assert.equal(getRes.headers.get("cache-control"), "no-store");
  assert.deepEqual(await getRes.json(), {
    ok: false,
    user: null,
    error: "Legacy authentication has been removed. Use Supabase Auth.",
  });

  const postRes = await legacyRoute.POST();
  assert.equal(postRes.status, 410);
  assert.equal(postRes.headers.get("cache-control"), "no-store");
  assert.equal((await postRes.json()).user, null);

  assert.equal(fs.existsSync(path.resolve(process.cwd(), "src/lib/auth/server.ts")), false);
});
