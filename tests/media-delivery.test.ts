import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { NextRequest } from "next/server";

// ---------- 1. Install mocks before importing delivery modules ----------

const mockState = {
  user: { id: "admin-1", email: "admin@whell.in" } as { id: string; email: string } | null,
  role: "admin" as string | null,
  isActive: true,
  row: null as Record<string, unknown> | null,
  listRows: [] as Array<Record<string, unknown>>,
};

function installDeliveryMocks() {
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

  const r2Path = require.resolve(path.join(distSrc, "lib/storage/r2-client.js"));
  require.cache[r2Path] = {
    id: r2Path,
    filename: r2Path,
    loaded: true,
    exports: {
      getR2Client: () => ({
        config: {
          accountId: "a".repeat(32),
          bucketName: "whell-products",
          accessKeyId: "test-key",
          secretAccessKey: "test-secret",
          publicUrl: "https://pub-test.r2.dev",
          endpoint: "https://test.r2.cloudflarestorage.com",
        },
        client: {},
      }),
    },
  } as NodeJS.Module;

  const presignerPath = require.resolve("@aws-sdk/s3-request-presigner");
  require.cache[presignerPath] = {
    id: presignerPath,
    filename: presignerPath,
    loaded: true,
    exports: {
      getSignedUrl: async (_client: unknown, cmd: { input?: { Key?: string } }, opts?: { expiresIn?: number }) =>
        `https://signed.r2.example/${cmd.input?.Key ?? "key"}?X-Amz-Expires=${opts?.expiresIn ?? 0}`,
    },
  } as NodeJS.Module;

  const sbPath = require.resolve(path.join(distSrc, "lib/supabase/server.js"));
  require.cache[sbPath] = {
    id: sbPath,
    filename: sbPath,
    loaded: true,
    exports: {
      createClient: async () => ({
        auth: {
          getUser: async () =>
            mockState.user
              ? { data: { user: mockState.user }, error: null }
              : { data: { user: null }, error: { message: "No user" } },
        },
        from: (table: string) => {
          if (table === "user_roles") {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () =>
                    mockState.role
                      ? { data: { role: mockState.role, is_active: mockState.isActive }, error: null }
                      : { data: null, error: null },
                }),
              }),
            };
          }
          if (table === "media_assets") {
            const filters: Record<string, unknown> = {};
            const chain: Record<string, unknown> = {
              select: () => chain,
              eq: (k: string, v: unknown) => {
                filters[k] = v;
                return chain;
              },
              neq: () => chain,
              ilike: () => chain,
              order: () => chain,
              range: async () => ({
                data: mockState.listRows,
                count: mockState.listRows.length,
                error: null,
              }),
              maybeSingle: async () => {
                if (!mockState.row) return { data: null, error: null };
                if ("status" in filters && mockState.row.status !== filters.status) {
                  return { data: null, error: null };
                }
                if ("is_public" in filters && mockState.row.is_public !== filters.is_public) {
                  return { data: null, error: null };
                }
                return { data: mockState.row, error: null };
              },
            };
            return chain;
          }
          return {};
        },
      }),
    },
  } as NodeJS.Module;
}

installDeliveryMocks();

const {
  buildSafeInlineDisposition,
  PRIVATE_GET_EXPIRES_SECONDS,
  PUBLIC_GET_EXPIRES_SECONDS,
  PUBLIC_REDIRECT_MAX_AGE_SECONDS,
  toSafeMediaResponse,
} = require("@/lib/storage/media-delivery");

const privateUrlRoute = require("@/app/api/admin/media/[id]/url/route");
const publicMediaRoute = require("@/app/api/media/public/[id]/route");
const adminListRoute = require("@/app/api/admin/media/route");

test("buildSafeInlineDisposition sanitizes filenames and rejects unsupported MIME types", () => {
  assert.equal(
    buildSafeInlineDisposition('../../evil"\r\nX-Inject: 1.png', "image/png"),
    'inline; filename="evil-x-inject-1.png"'
  );
  assert.equal(
    buildSafeInlineDisposition("Fit Rat 01!.webp", "image/webp"),
    'inline; filename="fit-rat-01.webp"'
  );
  assert.throws(() => buildSafeInlineDisposition("vector.svg", "image/svg+xml"));
});

test("toSafeMediaResponse strips raw R2 url and exposes publicUrl only for active non-admin public assets", () => {
  const privateActive = toSafeMediaResponse({
    id: "11111111-1111-4111-8111-111111111111",
    name: "shoe.webp",
    object_key: "whell-products/products/fit-rat-01/gallery/shoe-12345678.webp",
    url: "https://pub-dev.r2.dev/whell-products/products/fit-rat-01/gallery/shoe-12345678.webp",
    kind: "image",
    mime: "image/webp",
    size_bytes: 1024,
    category: "gallery",
    status: "active",
    is_public: false,
  });
  assert.equal("url" in privateActive, false);
  assert.equal(privateActive.previewUrl, "/api/admin/media/11111111-1111-4111-8111-111111111111/url");
  assert.equal(privateActive.publicUrl, null);

  const adminMisflagged = toSafeMediaResponse({
    id: "22222222-2222-4222-8222-222222222222",
    name: "internal.png",
    object_key: "whell-products/admin/internal-12345678.png",
    url: "https://pub-dev.r2.dev/whell-products/admin/internal-12345678.png",
    kind: "image",
    mime: "image/png",
    size_bytes: 1024,
    category: "admin",
    status: "active",
    is_public: true,
  });
  assert.equal(adminMisflagged.publicUrl, null);

  const publicGallery = toSafeMediaResponse({
    id: "33333333-3333-4333-8333-333333333333",
    name: "hero.webp",
    object_key: "whell-products/products/fit-rat-01/gallery/hero-12345678.webp",
    url: "https://pub-dev.r2.dev/whell-products/products/fit-rat-01/gallery/hero-12345678.webp",
    kind: "image",
    mime: "image/webp",
    size_bytes: 2048,
    category: "gallery",
    status: "active",
    is_public: true,
  });
  assert.equal("url" in publicGallery, false);
  assert.equal(publicGallery.publicUrl, "/api/media/public/33333333-3333-4333-8333-333333333333");
});

const VALID_ID = "11111111-1111-4111-8111-111111111111";

test("GET /api/admin/media/[id]/url enforces role, ownership, category, and non-cacheable headers", async () => {
  mockState.row = {
    id: VALID_ID,
    name: "shoe.webp",
    object_key: "whell-products/products/fit-rat-01/gallery/shoe-12345678.webp",
    mime: "image/webp",
    category: "gallery",
    status: "active",
    is_public: false,
    uploaded_by: "admin-1",
  };

  // Unauthenticated -> 401
  mockState.user = null;
  const unauthRes = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(unauthRes.status, 401);

  // Customer -> 403
  mockState.user = { id: "cust-1", email: "c@whell.in" };
  mockState.role = "customer";
  const custRes = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(custRes.status, 403);

  // Staff can read active gallery media -> 200
  mockState.user = { id: "staff-1", email: "staff@whell.in" };
  mockState.role = "staff";
  const staffOk = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(staffOk.status, 200);
  const staffJson = await staffOk.json();
  assert.equal(staffJson.expiresIn, PRIVATE_GET_EXPIRES_SECONDS);
  assert.match(staffOk.headers.get("cache-control") ?? "", /no-store/);
  assert.match(staffOk.headers.get("cache-control") ?? "", /private/);

  // Staff CANNOT read admin or temporary media -> 403
  mockState.row = {
    ...mockState.row,
    category: "admin",
    object_key: "whell-products/admin/secret-12345678.webp",
  };
  const staffAdminRes = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(staffAdminRes.status, 403);

  // Admin CAN read admin media -> 200
  mockState.user = { id: "admin-1", email: "admin@whell.in" };
  mockState.role = "admin";
  const adminOk = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(adminOk.status, 200);

  // Pending upload: non-owner admin -> 403; super_admin -> 200
  mockState.row = { ...mockState.row, status: "pending", uploaded_by: "other-admin" };
  const nonOwnerRes = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(nonOwnerRes.status, 403);

  mockState.role = "super_admin";
  const superRes = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(superRes.status, 200);

  // Deleted asset -> 404
  mockState.row = { ...mockState.row, status: "deleted" };
  const delRes = await privateUrlRoute.GET(
    new NextRequest(`http://localhost:3000/api/admin/media/${VALID_ID}/url`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(delRes.status, 404);
});

test("GET /api/media/public/[id] allows only active public non-admin media and bounds cache TTL", async () => {
  assert.equal(PUBLIC_REDIRECT_MAX_AGE_SECONDS < PUBLIC_GET_EXPIRES_SECONDS, true);

  // Active public gallery -> 302
  mockState.row = {
    id: VALID_ID,
    name: "fit-rat.webp",
    object_key: "whell-products/products/fit-rat-01/gallery/fit-rat-12345678.webp",
    mime: "image/webp",
    category: "gallery",
    status: "active",
    is_public: true,
  };
  const okRes = await publicMediaRoute.GET(
    new NextRequest(`http://localhost:3000/api/media/public/${VALID_ID}`),
    { params: Promise.resolve({ id: VALID_ID }) }
  );
  assert.equal(okRes.status, 302);
  assert.match(okRes.headers.get("location") ?? "", /^https:\/\/signed\.r2\.example\//);
  assert.equal(
    okRes.headers.get("cache-control"),
    `public, max-age=${PUBLIC_REDIRECT_MAX_AGE_SECONDS}, s-maxage=${PUBLIC_REDIRECT_MAX_AGE_SECONDS}`
  );

  // Rejects unpublished, pending, deleted, admin, temporary -> 404
  for (const override of [
    { is_public: false },
    { status: "pending" },
    { status: "deleted" },
    { category: "admin", object_key: "whell-products/admin/a-12345678.webp" },
    { category: "temporary", object_key: "whell-products/temporary/a-12345678.webp" },
    { object_key: "other-bucket/gallery/a-12345678.webp" },
  ]) {
    mockState.row = { ...mockState.row, ...override };
    const res = await publicMediaRoute.GET(
      new NextRequest(`http://localhost:3000/api/media/public/${VALID_ID}`),
      { params: Promise.resolve({ id: VALID_ID }) }
    );
    assert.equal(res.status, 404);
  }
});

test("GET /api/admin/media omits raw r2.dev url from response items", async () => {
  mockState.user = { id: "admin-1", email: "admin@whell.in" };
  mockState.role = "admin";
  mockState.listRows = [
    {
      id: VALID_ID,
      name: "shoe.webp",
      object_key: "whell-products/admin/shoe-12345678.webp",
      url: "https://pub-test.r2.dev/whell-products/admin/shoe-12345678.webp",
      kind: "image",
      mime: "image/webp",
      size_bytes: 1024,
      category: "admin",
      status: "active",
      is_public: false,
    },
  ];
  const res = await adminListRoute.GET(new NextRequest("http://localhost:3000/api/admin/media"));
  assert.equal(res.status, 200);
  const json = await res.json();
  assert.equal("url" in json.items[0], false);
  assert.equal(json.items[0].previewUrl, `/api/admin/media/${VALID_ID}/url`);
  assert.equal(json.items[0].publicUrl, null);
});
