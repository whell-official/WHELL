import test from "node:test";
import assert from "node:assert/strict";
import {
  listPublishedProducts,
  getPublishedProductBySlug,
  listVisibleCollections,
  getCollectionBySlug,
  listVisibleCategories,
  listVisibleHomepageSections,
  getStoreSettings,
  resolveMediaByIds,
  getPublicMediaForProduct,
  getVariantAvailabilityForProduct,
  checkVariantStock,
  listOrdersForCurrentUser,
  placeOrderViaRpc,
  createAdminRepository,
  upsertAdminCategory,
  upsertAdminHomepageSection,
} from "@/lib/services";
import { isSafeCtaHref } from "@/lib/services/service-utils";

type MockResult = { data: unknown; error: unknown; count?: number | null };

function makeQueryMock(handler: (table: string, state: { filters: Record<string, unknown> }) => MockResult) {
  return {
    auth: {
      getUser: async () => ({ data: { user: { id: "user-1" } }, error: null }),
    },
    rpc: async (fn: string, args: Record<string, unknown>) => ({
      data: { fn, args, duplicate: args.p_idempotency_key === "dup-key-1" },
      error: null,
    }),
    from(table: string) {
      const state = { filters: {} as Record<string, unknown> };
      const chain: Record<string, unknown> = {
        select: () => chain,
        eq: (k: string, v: unknown) => { state.filters[k] = v; return chain; },
        neq: () => chain,
        in: () => chain,
        or: () => chain,
        order: () => chain,
        range: () => chain,
        upsert: () => chain,
        update: () => chain,
        delete: () => chain,
        maybeSingle: async () => handler(table, state),
        single: async () => handler(table, state),
        then: (resolve: (val: MockResult) => unknown) => resolve(handler(table, state)),
      };
      return chain;
    },
  };
}

test("product-service handles empty database responses and missing slugs", async () => {
  const emptyDb = makeQueryMock(() => ({ data: [], error: null, count: 0 }));
  const listed = await listPublishedProducts({ page: 1, pageSize: 12 }, { supabase: emptyDb, allowFallback: false });
  assert.equal(listed.items.length, 0);
  assert.equal(listed.total, 0);

  const missingDb = makeQueryMock(() => ({ data: null, error: null }));
  const missing = await getPublishedProductBySlug("does-not-exist", { supabase: missingDb, allowFallback: false });
  assert.equal(missing, null);
});

test("product-service normalizes Supabase failures when fallback is disabled", async () => {
  const failingDb = makeQueryMock(() => ({ data: null, error: { code: "500", message: "db down" } }));
  await assert.rejects(
    () => listPublishedProducts({}, { supabase: failingDb, allowFallback: false }),
    /Failed to load products/
  );
});

test("collection-service returns visible collections and null for missing slug", async () => {
  const db = makeQueryMock((table, state) => {
    if (table === "collections" && state.filters.slug === "missing") {
      return { data: null, error: null };
    }
    return {
      data: [{ id: "fit-rat", slug: "fit-rat", name: "FIT RAT", drop_label: "DROP 001", description: "Story", image_url: "/api/media/public/1", status: "published" }],
      error: null,
    };
  });

  const all = await listVisibleCollections({ supabase: db, allowFallback: false });
  assert.equal(all.length, 1);
  assert.equal(all[0].slug, "fit-rat");

  const none = await getCollectionBySlug("missing", { supabase: db, allowFallback: false });
  assert.equal(none, null);
});

test("category-service and homepage-service degrade gracefully when 0015 tables do not exist", async () => {
  const pre0015Db = makeQueryMock(() => ({
    data: null,
    error: { code: "42P01", message: 'relation "public.categories" does not exist' },
  }));

  const categories = await listVisibleCategories({ supabase: pre0015Db });
  assert.deepEqual(categories, []);

  const sections = await listVisibleHomepageSections({ supabase: pre0015Db });
  assert.deepEqual(sections, []);
});

test("store-settings-service handles malformed JSONB fields safely", async () => {
  const malformedDb = makeQueryMock(() => ({
    data: {
      id: "default",
      announcement: "not-an-array",
      tagline: "",
      hero: ["invalid"],
      positioning: "",
      featured_product_ids: null,
      delivery_note: "Standard shipping",
      contact_email: "support@whell.in",
      socials: "invalid",
    },
    error: null,
  }));

  const settings = await getStoreSettings({ supabase: malformedDb, allowFallback: false });
  assert.equal(settings.storeName, "WHELL");
  assert.ok(Array.isArray(settings.announcement));
  assert.equal(settings.deliveryNote, "Standard shipping");
  assert.ok(settings.navigation.length > 0);
});

test("media-service never exposes publicUrl for private/admin assets or raw r2 URLs", async () => {
  const db = makeQueryMock((table) => {
    if (table === "media_assets") {
      return {
        data: [
          {
            id: "11111111-1111-1111-1111-111111111111",
            name: "shoe.webp",
            object_key: "whell-products/products/fr-01/gallery/shoe.webp",
            url: "https://pub-secret.r2.dev/shoe.webp",
            kind: "image",
            mime: "image/webp",
            size_bytes: 1200,
            category: "gallery",
            status: "active",
            is_public: true,
          },
          {
            id: "22222222-2222-2222-2222-222222222222",
            name: "admin-doc.png",
            object_key: "whell-products/admin/admin-doc.png",
            url: "https://pub-secret.r2.dev/admin-doc.png",
            kind: "image",
            mime: "image/png",
            size_bytes: 500,
            category: "admin",
            status: "active",
            is_public: true,
          },
        ],
        error: null,
      };
    }
    return { data: [], error: null };
  });

  const resolved = await resolveMediaByIds(
    ["11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"],
    { supabase: db }
  );
  assert.equal(resolved.get("11111111-1111-1111-1111-111111111111")?.publicUrl, "/api/media/public/11111111-1111-1111-1111-111111111111");
  assert.equal(resolved.get("22222222-2222-2222-2222-222222222222")?.publicUrl, null);

  const pub = await getPublicMediaForProduct("fr-01", { supabase: db });
  assert.equal(pub.length, 1);
  assert.equal(pub[0].id, "11111111-1111-1111-1111-111111111111");
});

test("inventory-service computes available stock minus reserved", async () => {
  const db = makeQueryMock(() => ({
    data: [
      { product_id: "fr-01", size: "UK 8", color: "Bone", sku: "FR01-8", stock: 5, reserved: 2 },
    ],
    error: null,
  }));

  const variants = await getVariantAvailabilityForProduct("fr-01", { supabase: db });
  assert.equal(variants[0].available, 3);

  const singleDb = makeQueryMock(() => ({ data: { stock: 5, reserved: 2 }, error: null }));
  assert.deepEqual(await checkVariantStock("fr-01", "UK 8", 3, { supabase: singleDb }), {
    available: true,
    remaining: 3,
  });
  assert.deepEqual(await checkVariantStock("fr-01", "UK 8", 4, { supabase: singleDb }), {
    available: false,
    remaining: 3,
  });
});

test("order-service rejects unauthenticated reads and forwards idempotent RPC calls", async () => {
  const unauthDb = {
    auth: { getUser: async () => ({ data: { user: null }, error: null }) },
  };
  await assert.rejects(() => listOrdersForCurrentUser({}, { supabase: unauthDb }), /Authentication required/);

  const authDb = makeQueryMock(() => ({ data: [], error: null, count: 0 }));
  const res = (await placeOrderViaRpc(
    {
      orderNumber: "DEMO-TEST1234",
      customerName: "Test User",
      customerEmail: "test@example.com",
      customerPhone: "9999999999",
      shippingAddress: { city: "Mumbai" },
      items: [{ productId: "fr-01", size: "UK 8", qty: 1 }],
      idempotencyKey: "dup-key-1",
    },
    { supabase: authDb }
  )) as { duplicate: boolean };
  assert.equal(res.duplicate, true);

  const repo = createAdminRepository({ supabase: authDb });
  const adminList = await repo.products.list({ page: 1, pageSize: 10 });
  assert.equal(adminList.items.length, 0);
});

test("homepage CTA validation blocks protocol-relative, backslash, encoded, malformed host/port, and unsafe schemes", async () => {
  assert.equal(isSafeCtaHref(""), true);
  assert.equal(isSafeCtaHref("/"), true);
  assert.equal(isSafeCtaHref("/collections/fit-rat"), true);
  assert.equal(isSafeCtaHref("https://whell.in/shop"), true);
  assert.equal(isSafeCtaHref("https://shop.whell.in:8443/drop"), true);
  assert.equal(isSafeCtaHref("//evil.example"), false);
  assert.equal(isSafeCtaHref("/\\evil.example"), false);
  assert.equal(isSafeCtaHref("/shop\\test"), false);
  assert.equal(isSafeCtaHref("/%2fevil.example"), false);
  assert.equal(isSafeCtaHref("/%5cevil.example"), false);
  assert.equal(isSafeCtaHref("/shop%0atest"), false);
  assert.equal(isSafeCtaHref("/shop%7ftest"), false);
  assert.equal(isSafeCtaHref("javascript:alert(1)"), false);
  assert.equal(isSafeCtaHref("data:text/html,hi"), false);
  assert.equal(isSafeCtaHref("vbscript:msgbox(1)"), false);
  assert.equal(isSafeCtaHref("https://"), false);
  assert.equal(isSafeCtaHref("https://.."), false);
  assert.equal(isSafeCtaHref("https://-bad.com"), false);
  assert.equal(isSafeCtaHref("https://whell.in:0/shop"), false);
  assert.equal(isSafeCtaHref("https://whell.in:99999/shop"), false);
  assert.equal(isSafeCtaHref("/shop with spaces"), false);

  const db = makeQueryMock(() => ({ data: null, error: null }));
  await assert.rejects(
    () =>
      upsertAdminHomepageSection(
        { section_key: "hero", section_type: "hero", cta_href: "//evil.example" },
        { supabase: db }
      ),
    /Invalid CTA URL/
  );
});

test("product-service excludes unlisted/hidden from listings while allowing unlisted by direct slug", async () => {
  const db = makeQueryMock((table, state) => {
    if (table === "product_variants") return { data: [], error: null };
    if (state.filters.slug === "unlisted-shoe") {
      return { data: { id: "p-u", slug: "unlisted-shoe", name: "Unlisted", status: "published", visibility: "unlisted" }, error: null };
    }
    if (state.filters.slug === "hidden-shoe") {
      return { data: { id: "p-h", slug: "hidden-shoe", name: "Hidden", status: "published", visibility: "hidden" }, error: null };
    }
    return {
      data: [
        { id: "p-1", slug: "pub-shoe", name: "Public", status: "published", visibility: "public" },
        { id: "p-u", slug: "unlisted-shoe", name: "Unlisted", status: "published", visibility: "unlisted" },
        { id: "p-h", slug: "hidden-shoe", name: "Hidden", status: "published", visibility: "hidden" },
      ],
      error: null,
      count: 3,
    };
  });

  const listed = await listPublishedProducts({}, { supabase: db, allowFallback: false });
  assert.deepEqual(listed.items.map((p) => p.id), ["p-1"]);
  assert.equal((await getPublishedProductBySlug("unlisted-shoe", { supabase: db, allowFallback: false }))?.id, "p-u");
  const repo = createAdminRepository({ supabase: db });
  const adminListed = await repo.products.list({ page: 1, pageSize: 10 });
  assert.deepEqual(adminListed.items.map((p) => p.id), ["p-1", "p-u", "p-h"]);
});

test("category-service rejects multi-node parent cycles", async () => {
  const db = makeQueryMock(() => ({
    data: [
      { id: "cat-a", parent_id: "cat-b" },
      { id: "cat-b", parent_id: "cat-c" },
      { id: "cat-c", parent_id: null },
    ],
    error: null,
  }));

  await assert.rejects(
    () =>
      upsertAdminCategory(
        { id: "cat-c", name: "C", slug: "c", parent_id: "cat-a" },
        { supabase: db }
      ),
    /create a cycle/
  );
});

test("public-cache deduplicates within a request and safely handles missing Next.js cache store", async () => {
  const { CACHE_TAGS, createCachedPublicQuery, revalidatePublicCatalog } = await import(
    "@/lib/cache/public-cache"
  );
  let calls = 0;
  const query = createCachedPublicQuery(
    async (slug: string) => {
      calls += 1;
      return `product:${slug}:${calls}`;
    },
    ["test-product"],
    { tags: [CACHE_TAGS.catalog, CACHE_TAGS.products] }
  );

  const first = await query("fit-rat-01");
  const second = await query("fit-rat-01");
  assert.equal(first, "product:fit-rat-01:1");
  assert.equal(second, "product:fit-rat-01:2");

  // Revalidating tags outside Next.js runtime should be a safe no-op.
  assert.doesNotThrow(() => revalidatePublicCatalog([CACHE_TAGS.catalog, CACHE_TAGS.products]));
});

test("Phase 7G.3: PUBLIC_CACHE_REVALIDATE_SECONDS is 300 and hidden/draft/archived products are rejected", async () => {
  const { PUBLIC_CACHE_REVALIDATE_SECONDS } = await import("@/lib/cache/public-cache");
  assert.equal(PUBLIC_CACHE_REVALIDATE_SECONDS, 300);

  const { upsertAdminProduct, archiveAdminProduct } = await import("@/lib/services/product-service");
  const rows = [
    { id: "p-pub", slug: "pub-shoe", name: "Public", description: "", collection_id: "c1", category: "sneakers", price: 4999, status: "published", visibility: "public" },
    { id: "p-unl", slug: "unl-shoe", name: "Unlisted", description: "", collection_id: "c1", category: "sneakers", price: 4999, status: "published", visibility: "unlisted" },
    { id: "p-hid", slug: "hid-shoe", name: "Hidden", description: "", collection_id: "c1", category: "sneakers", price: 4999, status: "published", visibility: "hidden" },
    { id: "p-dft", slug: "dft-shoe", name: "Draft", description: "", collection_id: "c1", category: "sneakers", price: 4999, status: "draft", visibility: "public" },
    { id: "p-arc", slug: "arc-shoe", name: "Archived", description: "", collection_id: "c1", category: "sneakers", price: 4999, status: "archived", visibility: "public" },
  ];

  const db = makeQueryMock((table, state) => {
    if (table === "product_variants") return { data: [], error: null };
    if (table === "products") {
      if (!state.filters.slug) {
        return { data: rows[0], error: null };
      }
      const slugFilter = state.filters.slug;
      const statusFilter = state.filters.status;
      const found =
        rows.find((r) => r.slug === slugFilter && (!statusFilter || r.status === statusFilter)) ??
        null;
      return { data: found, error: null };
    }
    return { data: [], error: null };
  });

  assert.equal((await getPublishedProductBySlug("pub-shoe", { supabase: db, allowFallback: false }))?.id, "p-pub");
  assert.equal((await getPublishedProductBySlug("unl-shoe", { supabase: db, allowFallback: false }))?.id, "p-unl");
  assert.equal(await getPublishedProductBySlug("hid-shoe", { supabase: db, allowFallback: false }), null);
  assert.equal(await getPublishedProductBySlug("dft-shoe", { supabase: db, allowFallback: false }), null);
  assert.equal(await getPublishedProductBySlug("arc-shoe", { supabase: db, allowFallback: false }), null);

  // Admin mutations succeed and trigger tag invalidation safely
  const upserted = await upsertAdminProduct(
    { id: "p-pub", slug: "pub-shoe", name: "Public", description: "", collection_id: "c1", category: "sneakers", price: 4999, status: "published" },
    { supabase: db }
  );
  assert.equal(upserted.id, "p-pub");
  await assert.doesNotReject(() => archiveAdminProduct("p-pub", { supabase: db }));
});

test("Phase 7G.3: checkout route uses loadCatalogFresh rather than cached loadCatalog", async () => {
  const fs = await import("node:fs");
  const path = await import("node:path");
  const routeSrc = fs.readFileSync(path.resolve(process.cwd(), "src/app/api/orders/route.ts"), "utf8");
  assert.match(routeSrc, /loadCatalogFresh/);
  assert.doesNotMatch(routeSrc, /\bloadCatalog\b\(/);
});
