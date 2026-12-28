import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPublishedProductBySlug } from "@/lib/services";
import { ProductView } from "@/components/views/ProductView";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublishedProductBySlug(slug);
  if (!product) return { title: "Not found" };

  const title = product.seoTitle || product.name;
  const description = product.seoDescription || product.shortDescription || product.description;
  const image = product.posterUrl || product.images[0];

  return {
    title,
    description,
    alternates: { canonical: `/products/${product.slug}` },
    openGraph: {
      title,
      description,
      images: image ? [{ url: image, alt: product.name }] : undefined,
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const product = await getPublishedProductBySlug(slug);
  if (!product) notFound();

  const totalStock = Object.values(product.stock).reduce((sum, n) => sum + (n > 0 ? n : 0), 0);
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description,
    image: product.images.length ? product.images : product.posterUrl ? [product.posterUrl] : [],
    sku: product.sku || product.id,
    offers:
      product.price !== null
        ? {
            "@type": "Offer",
            priceCurrency: product.currency,
            price: product.price,
            availability: totalStock > 0 ? "https://schema.org/InStock" : "https://schema.org/OutOfStock",
          }
        : undefined,
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
      />
      <ProductView key={product.id} product={product} />
    </>
  );
}
