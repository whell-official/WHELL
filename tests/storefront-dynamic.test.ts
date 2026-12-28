import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  setCatalog,
  getProducts,
  getCollections,
  getCollectionBySlug,
  getCategories,
  getHomepageSections,
  getSite,
} from "@/lib/products";

test("dynamic catalog hydration updates collections, categories, homepage sections, and navigation", () => {
  setCatalog({
    products: [
      {
        id: "dyn-01",
        slug: "dyn-01",
        name: "Dynamic Shoe",
        description: "DB-backed shoe",
        collectionId: "col-dyn",
        category: "Runner",
        price: 8999,
        priceIsSample: false,
        currency: "INR",
        colors: [{ name: "Black", hex: "#111" }],
        sizes: ["UK 8"],
        stock: { "UK 8": 4 },
        images: ["/api/media/public/11111111-1111-1111-1111-111111111111"],
        modelUrl: null,
        posterUrl: "/api/media/public/11111111-1111-1111-1111-111111111111",
        layers: [],
        features: [],
        materials: null,
        care: null,
        onFootImages: [],
        releaseDate: "2026-02-01",
        theme: {
          backgroundColor: "#F8F8F4",
          textColor: "#17191C",
          secondaryTextColor: "#5E6269",
          accentColor: "#E8FF65",
          galleryBackground: "#E6E7E5",
          galleryTextColor: "#17191C",
          buttonBackground: "#E8FF65",
          buttonTextColor: "#17191C",
          headingFont: "barlow",
          bodyFont: "inter",
          buttonRadius: 6,
          themeMode: "light",
        },
        isHomeDemo: true,
        status: "published",
      },
      {
        id: "empty-01",
        slug: "empty-01",
        name: "Broken Card",
        description: "No media",
        collectionId: "col-dyn",
        category: "Runner",
        price: 5000,
        priceIsSample: false,
        currency: "INR",
        colors: [],
        sizes: [],
        stock: {},
        images: [],
        modelUrl: null,
        posterUrl: "",
        layers: [],
        features: [],
        materials: null,
        care: null,
        onFootImages: [],
        releaseDate: null,
        theme: {
          backgroundColor: "#F8F8F4",
          textColor: "#17191C",
          secondaryTextColor: "#5E6269",
          accentColor: "#E8FF65",
          galleryBackground: "#E6E7E5",
          galleryTextColor: "#17191C",
          buttonBackground: "#E8FF65",
          buttonTextColor: "#17191C",
          headingFont: "barlow",
          bodyFont: "inter",
          buttonRadius: 6,
          themeMode: "light",
        },
        isHomeDemo: false,
        status: "published",
      },
    ],
    collections: [
      {
        id: "col-dyn",
        slug: "dynamic-drop",
        name: "DYNAMIC DROP",
        drop: "DROP 002",
        description: "Dynamic collection",
        image: "/api/media/public/22222222-2222-2222-2222-222222222222",
      },
    ],
    categories: [
      {
        id: "runner",
        name: "Runner",
        slug: "runner",
        description: "",
        thumbnailMediaId: null,
        thumbnailUrl: null,
        parentId: null,
        displayOrder: 1,
        isVisible: true,
        seoTitle: "",
        seoDescription: "",
      },
    ],
    homepageSections: [
      {
        id: "sec-1",
        sectionKey: "hero",
        sectionType: "hero",
        title: "WHELL",
        subtitle: "LIVE",
        body: "",
        ctaLabel: "SHOP",
        ctaHref: "/shop",
        desktopMediaId: null,
        mobileMediaId: null,
        desktopMediaUrl: null,
        mobileMediaUrl: null,
        config: {},
        displayOrder: 1,
        isVisible: true,
      },
    ],
    site: {
      storeName: "WHELL",
      currency: "INR",
      logoMediaId: null,
      faviconMediaId: null,
      logoUrl: null,
      faviconUrl: null,
      announcement: ["LIVE"],
      tagline: "leave a legacy",
      hero: { title: "WHELL.", subtitle: "LIVE", label: "DROP 002", cta: "SHOP" },
      positioning: "Dynamic positioning",
      featuredProductIds: ["dyn-01"],
      deliveryNote: "Ships in 2 days",
      contactEmail: "help@whell.in",
      socials: [],
      navigation: [{ label: "Shop", href: "/shop" }],
      footerColumns: [{ title: "Shop", links: [{ label: "All", href: "/shop" }] }],
    },
  });

  // Empty-media product is filtered out; valid product remains
  assert.equal(getProducts().length, 1);
  assert.equal(getProducts()[0].id, "dyn-01");
  assert.equal(getCollections().length, 1);
  assert.equal(getCollectionBySlug("dynamic-drop")?.name, "DYNAMIC DROP");
  assert.equal(getCollectionBySlug("missing-drop"), undefined);
  assert.equal(getCategories()[0].slug, "runner");
  assert.equal(getHomepageSections()[0].sectionKey, "hero");
  assert.equal(getSite().navigation[0].href, "/shop");
  assert.equal(getSite().contactEmail, "help@whell.in");
});

test("client components respect server/client boundary and never import server-only services", () => {
  const componentsDir = path.resolve(__dirname, "..", "..", "src", "components");
  const files: string[] = [];
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name.endsWith(".tsx") || entry.name.endsWith(".ts")) files.push(full);
    }
  };
  walk(componentsDir);

  for (const file of files) {
    const content = fs.readFileSync(file, "utf8");
    const isClient = content.includes('"use client"') || content.includes("'use client'");
    if (isClient) {
      assert.equal(
        /from\s+["']@\/lib\/services(?:\/(?!types["']).*)?["']/.test(content),
        false,
        `Client component ${file} must not import server-only @/lib/services`
      );
    }
  }
});
