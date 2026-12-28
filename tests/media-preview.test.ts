import test from "node:test";
import assert from "node:assert/strict";
import { resolveMediaSrc } from "@/lib/storage/media-preview";
import { toSafeMediaResponse } from "@/lib/storage/media-delivery";

test("resolveMediaSrc uses publicUrl directly without calling preview endpoint", async () => {
  let called = false;
  const result = await resolveMediaSrc(
    {
      previewUrl: "/api/admin/media/11111111-1111-4111-8111-111111111111/url",
      publicUrl: "/api/media/public/11111111-1111-4111-8111-111111111111",
    },
    (async () => {
      called = true;
      throw new Error("should not fetch");
    }) as unknown as typeof fetch
  );
  assert.equal(called, false);
  assert.deepEqual(result, {
    ok: true,
    src: "/api/media/public/11111111-1111-4111-8111-111111111111",
  });
});

test("resolveMediaSrc fetches previewUrl with no-store and recovers fresh URL on retry", async () => {
  let count = 0;
  const mockFetch = (async (_url: string, init?: RequestInit) => {
    count += 1;
    assert.equal(init?.cache, "no-store");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        signedUrl: `https://signed.r2.example/asset.webp?attempt=${count}`,
      }),
    } as Response;
  }) as unknown as typeof fetch;

  const first = await resolveMediaSrc(
    { previewUrl: "/api/admin/media/11111111-1111-4111-8111-111111111111/url", publicUrl: null },
    mockFetch
  );
  assert.deepEqual(first, { ok: true, src: "https://signed.r2.example/asset.webp?attempt=1" });

  const refreshed = await resolveMediaSrc(
    { previewUrl: "/api/admin/media/11111111-1111-4111-8111-111111111111/url", publicUrl: null },
    mockFetch
  );
  assert.deepEqual(refreshed, { ok: true, src: "https://signed.r2.example/asset.webp?attempt=2" });
});

test("resolveMediaSrc handles missing previewUrl, authorization failures, and server errors", async () => {
  const missing = await resolveMediaSrc({ previewUrl: null, publicUrl: null });
  assert.deepEqual(missing, { ok: false, reason: "missing" });

  const forbidden = await resolveMediaSrc(
    { previewUrl: "/api/admin/media/11111111-1111-4111-8111-111111111111/url" },
    (async () => ({ ok: false, status: 403 }) as Response) as unknown as typeof fetch
  );
  assert.deepEqual(forbidden, { ok: false, reason: "forbidden" });

  const serverErr = await resolveMediaSrc(
    { previewUrl: "/api/admin/media/11111111-1111-4111-8111-111111111111/url" },
    (async () => ({ ok: false, status: 500 }) as Response) as unknown as typeof fetch
  );
  assert.deepEqual(serverErr, { ok: false, reason: "error" });
});

test("admin and temporary media never receive publicUrl even if is_public=true", () => {
  for (const category of ["admin", "temporary"]) {
    const safe = toSafeMediaResponse({
      id: "11111111-1111-4111-8111-111111111111",
      name: "secret.webp",
      object_key: `whell-products/${category}/secret-12345678.webp`,
      url: `https://pub-test.r2.dev/whell-products/${category}/secret-12345678.webp`,
      kind: "image",
      mime: "image/webp",
      size_bytes: 512,
      category,
      status: "active",
      is_public: true,
    });
    assert.equal(safe.publicUrl, null);
    assert.equal(safe.previewUrl, "/api/admin/media/11111111-1111-4111-8111-111111111111/url");
  }
});
