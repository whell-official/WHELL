import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { NextRequest } from "next/server";
import {
  buildR2ObjectKey,
  isValidR2ObjectKey,
  MEDIA_LIMITS,
  validateFilenameExtension,
  validateUploadMetadata,
} from "@/lib/storage/object-keys";

// ---------- 1. Pure validation & key safety tests ----------

test("validateUploadMetadata rejects unsupported MIME types including SVG", () => {
  const svg = validateUploadMetadata({
    mime: "image/svg+xml",
    sizeBytes: 1024,
    scope: "admin",
    filename: "logo.svg",
  });
  assert.equal(svg.ok, false);

  const exe = validateUploadMetadata({
    mime: "application/x-msdownload",
    sizeBytes: 1024,
    scope: "admin",
    filename: "payload.exe",
  });
  assert.equal(exe.ok, false);
});

test("validateUploadMetadata rejects mismatched extensions and path traversal filenames", () => {
  assert.equal(validateFilenameExtension("photo.png", "image/jpeg"), false);
  assert.equal(validateFilenameExtension("../../etc/passwd.jpg", "image/jpeg"), false);
  assert.equal(validateFilenameExtension("..\\evil.webp", "image/webp"), false);
  assert.equal(validateFilenameExtension("shoe.jpeg", "image/jpeg"), true);
  assert.equal(validateFilenameExtension("shoe.avif", "image/avif"), true);

  const mismatched = validateUploadMetadata({
    mime: "image/jpeg",
    sizeBytes: 2048,
    scope: "admin",
    filename: "evil.png",
  });
  assert.equal(mismatched.ok, false);
});

test("validateUploadMetadata enforces image and GLB file size limits", () => {
  const hugeImg = validateUploadMetadata({
    mime: "image/webp",
    sizeBytes: MEDIA_LIMITS.imageMaxBytes + 1,
    scope: "branding",
    filename: "hero.webp",
  });
  assert.equal(hugeImg.ok, false);

  const hugeGlb = validateUploadMetadata({
    mime: "model/gltf-binary",
    sizeBytes: MEDIA_LIMITS.glbMaxBytes + 1,
    scope: "products/models",
    productId: "fit-rat-01",
    filename: "shoe.glb",
  });
  assert.equal(hugeGlb.ok, false);

  const validAvif = validateUploadMetadata({
    mime: "image/avif",
    sizeBytes: 512_000,
    scope: "products/gallery",
    productId: "fit-rat-01",
    filename: "side-view.avif",
  });
  assert.equal(validAvif.ok, true);
});

test("validateUploadMetadata and buildR2ObjectKey reject invalid scope and traversal", () => {
  const badScope = validateUploadMetadata({
    mime: "image/png",
    sizeBytes: 1024,
    scope: "../secrets",
    filename: "a.png",
  });
  assert.equal(badScope.ok, false);

  assert.throws(() =>
    buildR2ObjectKey({
      scope: "products/gallery",
      filename: "a.png",
      ext: "png",
      productId: "../bad",
    })
  );

  const safeKey = buildR2ObjectKey({
    scope: "products/gallery",
    filename: "../../My Cool Shoe!!.png",
    ext: "png",
    productId: "fit-rat-01",
    uniqueId: "11111111-2222-3333-4444-555555555555",
  });
  assert.equal(
    safeKey,
    "whell-products/products/fit-rat-01/gallery/my-cool-shoe-11111111-2222-3333-4444-555555555555.png"
  );
  assert.equal(isValidR2ObjectKey(safeKey), true);
  assert.equal(isValidR2ObjectKey("whell-products/../other/file.png"), false);
  assert.equal(isValidR2ObjectKey("other-bucket/admin/file.png"), false);
});

// ---------- 2. Mocked API route tests ----------

interface MockState {
  user: { id: string; email: string } | null;
  role: string | null;
  isActive: boolean;
  pendingCount: number;
  assets: Map<string, Record<string, unknown>>;
  audits: Array<Record<string, unknown>>;
  r2Head: { ContentLength?: number; ContentType?: string } | Error | null;
  r2DeletedKeys: string[];
  failDbUpdate: boolean;
  failDbInsert: boolean;
  productModelUrl: string | null;
}

const state: MockState = {
  user: null,
  role: null,
  isActive: true,
  pendingCount: 0,
  assets: new Map(),
  audits: [],
  r2Head: null,
  r2DeletedKeys: [],
  failDbUpdate: false,
  failDbInsert: false,
  productModelUrl: null,
};

function resetState() {
  state.user = { id: "admin-1", email: "admin@whell.in" };
  state.role = "admin";
  state.isActive = true;
  state.pendingCount = 0;
  state.assets.clear();
  state.audits = [];
  state.r2Head = null;
  state.r2DeletedKeys = [];
  state.failDbUpdate = false;
  state.failDbInsert = false;
  state.productModelUrl = null;
}

function installRouteMocks() {
  const distSrc = path.resolve(__dirname, "..", "src");

  // Mock @/lib/supabase/env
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

  // Mock @/lib/storage/r2-client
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
        client: {
          send: async (cmd: { constructor: { name: string }; input?: { Key?: string } }) => {
            if (cmd.constructor.name === "HeadObjectCommand") {
              if (state.r2Head instanceof Error) throw state.r2Head;
              if (!state.r2Head) {
                const err = new Error("NotFound");
                err.name = "NotFound";
                throw err;
              }
              return state.r2Head;
            }
            if (cmd.constructor.name === "DeleteObjectCommand") {
              if (cmd.input?.Key) state.r2DeletedKeys.push(cmd.input.Key);
              return {};
            }
            return {};
          },
        },
      }),
    },
  } as NodeJS.Module;

  // Mock @aws-sdk/s3-request-presigner
  const presignerPath = require.resolve("@aws-sdk/s3-request-presigner");
  require.cache[presignerPath] = {
    id: presignerPath,
    filename: presignerPath,
    loaded: true,
    exports: {
      getSignedUrl: async (_client: unknown, cmd: { input?: { Key?: string } }) =>
        `https://presigned.r2.example/${cmd.input?.Key ?? "key"}?X-Amz-Signature=mock`,
    },
  } as NodeJS.Module;

  // Mock @/lib/supabase/server
  const sbPath = require.resolve(path.join(distSrc, "lib/supabase/server.js"));
  require.cache[sbPath] = {
    id: sbPath,
    filename: sbPath,
    loaded: true,
    exports: {
      createClient: async () => ({
        auth: {
          getUser: async () =>
            state.user
              ? { data: { user: state.user }, error: null }
              : { data: { user: null }, error: { message: "No user" } },
        },
        from: (table: string) => {
          if (table === "user_roles") {
            return {
              select: () => ({
                eq: () => ({
                  maybeSingle: async () =>
                    state.role
                      ? { data: { role: state.role, is_active: state.isActive }, error: null }
                      : { data: null, error: null },
                }),
              }),
            };
          }
          if (table === "audit_logs") {
            return {
              insert: async (row: Record<string, unknown>) => {
                state.audits.push(row);
                return { error: null };
              },
            };
          }
          if (table === "products") {
            return {
              select: () => ({
                eq: (_col: string, id: string) => ({
                  maybeSingle: async () =>
                    id === "fr-01"
                      ? { data: { id: "fr-01", model_url: state.productModelUrl ?? null }, error: null }
                      : { data: null, error: null },
                }),
              }),
              update: (patch: Record<string, unknown>) => ({
                eq: async (_col: string, id: string) => {
                  if (id === "fr-01") state.productModelUrl = (patch.model_url as string | null) ?? null;
                  return { error: null };
                },
              }),
            };
          }
          if (table === "media_assets") {
            return {
              select: (_cols: string, opts?: { count?: string; head?: boolean }) => {
                if (opts?.head) {
                  return {
                    eq: () => ({
                      eq: async () => ({ count: state.pendingCount, error: null }),
                    }),
                  };
                }
                const filters: Record<string, unknown> = {};
                const chain: Record<string, unknown> = {
                  eq: (k: string, v: unknown) => {
                    filters[k] = v;
                    return chain;
                  },
                  neq: () => chain,
                  ilike: () => chain,
                  order: () => chain,
                  range: async () => {
                    const list = Array.from(state.assets.values()).filter((a) => a.status !== "deleted");
                    return { data: list, count: list.length, error: null };
                  },
                  maybeSingle: async () => {
                    const id = String(filters.id ?? "");
                    return { data: state.assets.get(id) ?? null, error: null };
                  },
                };
                return chain;
              },
              insert: (row: Record<string, unknown>) => ({
                select: () => ({
                  single: async () => {
                    if (state.failDbInsert) {
                      return { data: null, error: { message: "DB insert failed" } };
                    }
                    const id = "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee";
                    const stored = { id, ...row, created_at: new Date().toISOString() };
                    state.assets.set(id, stored);
                    return { data: { id }, error: null };
                  },
                }),
              }),
              update: (patch: Record<string, unknown>) => {
                const filters: Record<string, unknown> = {};
                const chain: Record<string, unknown> = {
                  eq: (k: string, v: unknown) => {
                    filters[k] = v;
                    if (k === "id" && !("selectCalled" in chain)) {
                      // allow awaiting directly
                    }
                    return chain;
                  },
                  then: (resolve: (val: unknown) => void) => {
                    if (state.failDbUpdate) {
                      return resolve({ error: { message: "DB update failed" } });
                    }
                    const id = String(filters.id ?? "");
                    const existing = state.assets.get(id);
                    if (existing) {
                      state.assets.set(id, { ...existing, ...patch });
                    }
                    return resolve({ error: null });
                  },
                  select: () => ({
                    single: async () => {
                      if (state.failDbUpdate) {
                        return { data: null, error: { message: "DB update failed" } };
                      }
                      const id = String(filters.id ?? "");
                      const existing = state.assets.get(id);
                      if (!existing) return { data: null, error: { message: "Not found" } };
                      const updated = { ...existing, ...patch, updated_at: new Date().toISOString() };
                      state.assets.set(id, updated);
                      return { data: updated, error: null };
                    },
                  }),
                };
                return chain;
              },
              delete: () => ({
                eq: async () => ({ error: null }),
              }),
            };
          }
          return {};
        },
      }),
    },
  } as NodeJS.Module;
}

installRouteMocks();

// Import route handlers after mocks are installed
const uploadUrlRoute = require("@/app/api/admin/media/upload-url/route");
const confirmRoute = require("@/app/api/admin/media/confirm/route");
const listRoute = require("@/app/api/admin/media/route");
const deleteRoute = require("@/app/api/admin/media/[id]/route");

function makeReq(url: string, method: string, body?: unknown) {
  return new NextRequest(url, {
    method,
    headers: {
      origin: "http://localhost:3000",
      host: "localhost:3000",
      "content-type": "application/json",
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

test("Unauthenticated and customer upload requests are rejected (401 / 403)", async () => {
  resetState();
  state.user = null;
  const unauthRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "shoe.webp",
      mime: "image/webp",
      sizeBytes: 1024,
      scope: "admin",
    })
  );
  assert.equal(unauthRes.status, 401);

  resetState();
  state.role = "customer";
  const custRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "shoe.webp",
      mime: "image/webp",
      sizeBytes: 1024,
      scope: "admin",
    })
  );
  assert.equal(custRes.status, 403);
});

test("Staff has read-only access on GET /api/admin/media but cannot mutate", async () => {
  resetState();
  state.role = "staff";
  const listRes = await listRoute.GET(new NextRequest("http://localhost:3000/api/admin/media"));
  assert.equal(listRes.status, 200);

  const mutRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "shoe.webp",
      mime: "image/webp",
      sizeBytes: 1024,
      scope: "admin",
    })
  );
  assert.equal(mutRes.status, 403);
});

test("Authorized admin presigned URL generation, confirmation, duplicate check, and deletion", async () => {
  resetState();
  const initRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "fit-rat.webp",
      mime: "image/webp",
      sizeBytes: 2048,
      scope: "admin",
    })
  );
  assert.equal(initRes.status, 200);
  const initJson = await initRes.json();
  assert.equal(initJson.ok, true);
  assert.match(initJson.uploadUrl, /^https:\/\/presigned\.r2\.example\/whell-products\/admin\//);
  assert.equal(state.assets.get(initJson.mediaId)?.is_public, false);
  assert.equal(state.assets.get(initJson.mediaId)?.status, "pending");

  // Missing R2 object returns 404
  state.r2Head = null;
  const missingRes = await confirmRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId: initJson.mediaId })
  );
  assert.equal(missingRes.status, 404);

  // Present R2 object confirms and stays private by default
  state.r2Head = { ContentLength: 2048, ContentType: "image/webp" };
  const confirmRes = await confirmRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId: initJson.mediaId })
  );
  assert.equal(confirmRes.status, 200);
  const confirmJson = await confirmRes.json();
  assert.equal(confirmJson.asset.status, "active");
  assert.equal(confirmJson.asset.is_public, false);

  // Duplicate confirmation returns 409
  const dupRes = await confirmRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId: initJson.mediaId })
  );
  assert.equal(dupRes.status, 409);

  // Customer cannot delete
  state.role = "customer";
  const unauthDel = await deleteRoute.DELETE(
    makeReq(`http://localhost:3000/api/admin/media/${initJson.mediaId}`, "DELETE"),
    { params: Promise.resolve({ id: initJson.mediaId }) }
  );
  assert.equal(unauthDel.status, 403);

  // Admin can delete
  state.role = "admin";
  const delRes = await deleteRoute.DELETE(
    makeReq(`http://localhost:3000/api/admin/media/${initJson.mediaId}`, "DELETE"),
    { params: Promise.resolve({ id: initJson.mediaId }) }
  );
  assert.equal(delRes.status, 200);
  assert.equal(state.r2DeletedKeys.length, 1);
  assert.equal(state.assets.get(initJson.mediaId)?.status, "deleted");
});

test("Confirm rejects mismatched R2 metadata and handles DB update failure safely", async () => {
  resetState();
  const initRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "fit-rat.png",
      mime: "image/png",
      sizeBytes: 4096,
      scope: "admin",
    })
  );
  const { mediaId, objectKey } = await initRes.json();

  // R2 reports wrong ContentType
  state.r2Head = { ContentLength: 4096, ContentType: "image/svg+xml" };
  const mismatchRes = await confirmRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId })
  );
  assert.equal(mismatchRes.status, 422);
  assert.equal(state.r2DeletedKeys.includes(objectKey), true);

  // DB failure on confirm does not return fake success
  resetState();
  const init2 = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "fit-rat2.png",
      mime: "image/png",
      sizeBytes: 4096,
      scope: "admin",
    })
  );
  const { mediaId: id2 } = await init2.json();
  state.r2Head = { ContentLength: 4096, ContentType: "image/png" };
  state.failDbUpdate = true;
  const dbFailRes = await confirmRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId: id2 })
  );
  assert.equal(dbFailRes.status >= 400, true);
});

test("Phase 7H: GLB products/models upload, confirmation, product association, and publish privacy", async () => {
  resetState();
  state.role = "admin";

  // 1. Oversized GLB (> 50 MB) is rejected
  const bigRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "shoe.glb",
      mime: "model/gltf-binary",
      sizeBytes: 51 * 1024 * 1024,
      scope: "products/models",
      productId: "fr-01",
    })
  );
  assert.equal(bigRes.status, 400);

  // 2. Valid GLB upload-url under products/models
  const initRes = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "fit-rat-01.glb",
      mime: "model/gltf-binary",
      sizeBytes: 204800,
      scope: "products/models",
      productId: "fr-01",
    })
  );
  assert.equal(initRes.status, 200);
  const { mediaId, objectKey } = await initRes.json();
  assert.match(objectKey, /^whell-products\/products\/fr-01\/models\/fit-rat-01-.*\.glb$/);

  // 3. Pending GLB cannot be published before confirmation
  const pendingPatch = await deleteRoute.PATCH(
    makeReq(`http://localhost:3000/api/admin/media/${mediaId}`, "PATCH", {
      productId: "fr-01",
      isPublic: true,
    }),
    { params: Promise.resolve({ id: mediaId }) }
  );
  assert.equal(pendingPatch.status, 409);

  // 4. Confirm GLB -> active, is_public remains false
  state.r2Head = { ContentLength: 204800, ContentType: "model/gltf-binary" };
  const confirmRes = await confirmRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId })
  );
  assert.equal(confirmRes.status, 200);
  const confirmed = await confirmRes.json();
  assert.equal(confirmed.asset.status, "active");
  assert.equal(confirmed.asset.is_public, false);
  assert.equal(confirmed.asset.publicUrl, null);

  // 5. Publish active GLB to fr-01 -> updates products.model_url and exposes publicUrl
  const pubRes = await deleteRoute.PATCH(
    makeReq(`http://localhost:3000/api/admin/media/${mediaId}`, "PATCH", {
      productId: "fr-01",
      isPublic: true,
    }),
    { params: Promise.resolve({ id: mediaId }) }
  );
  assert.equal(pubRes.status, 200);
  const pubData = await pubRes.json();
  assert.equal(pubData.asset.is_public, true);
  assert.equal(pubData.asset.publicUrl, `/api/media/public/${mediaId}`);
  assert.equal(state.productModelUrl, `/api/media/public/${mediaId}`);

  // 6. Unpublish GLB -> clears products.model_url
  const unpubRes = await deleteRoute.PATCH(
    makeReq(`http://localhost:3000/api/admin/media/${mediaId}`, "PATCH", {
      productId: "fr-01",
      isPublic: false,
    }),
    { params: Promise.resolve({ id: mediaId }) }
  );
  assert.equal(unpubRes.status, 200);
  assert.equal(state.productModelUrl, null);

  // 7. Admin/temporary asset cannot be made public
  const adminInit = await uploadUrlRoute.POST(
    makeReq("http://localhost:3000/api/admin/media/upload-url", "POST", {
      filename: "internal.glb",
      mime: "model/gltf-binary",
      sizeBytes: 1024,
      scope: "admin",
    })
  );
  const { mediaId: adminId } = await adminInit.json();
  state.r2Head = { ContentLength: 1024, ContentType: "model/gltf-binary" };
  await confirmRoute.POST(makeReq("http://localhost:3000/api/admin/media/confirm", "POST", { mediaId: adminId }));
  const privBlock = await deleteRoute.PATCH(
    makeReq(`http://localhost:3000/api/admin/media/${adminId}`, "PATCH", { isPublic: true }),
    { params: Promise.resolve({ id: adminId }) }
  );
  assert.equal(privBlock.status, 400);
});
