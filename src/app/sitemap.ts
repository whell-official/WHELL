import type { MetadataRoute } from "next";
import { listPublishedProducts, listVisibleCollections } from "@/lib/services";

export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || "https://whell.in";
  const now = new Date();

  const staticRoutes: MetadataRoute.Sitemap = [
    { url: `${baseUrl}/`, lastModified: now },
    { url: `${baseUrl}/shop`, lastModified: now },
    { url: `${baseUrl}/our-story`, lastModified: now },
    { url: `${baseUrl}/support`, lastModified: now },
  ];

  try {
    const [{ items: products }, collections] = await Promise.all([
      listPublishedProducts({ page: 1, pageSize: 100 }),
      listVisibleCollections(),
    ]);

    const productRoutes: MetadataRoute.Sitemap = products.map((p) => ({
      url: `${baseUrl}/products/${p.slug}`,
      lastModified: now,
    }));

    const collectionRoutes: MetadataRoute.Sitemap = collections.map((c) => ({
      url: `${baseUrl}/collections/${c.slug}`,
      lastModified: now,
    }));

    return [...staticRoutes, ...collectionRoutes, ...productRoutes];
  } catch {
    return staticRoutes;
  }
}
