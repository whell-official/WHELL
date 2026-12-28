import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCollectionBySlug, listPublishedProducts } from "@/lib/services";
import { CollectionView } from "@/components/views/CollectionView";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const collection = await getCollectionBySlug(slug);
  if (!collection) return { title: "Collection not found" };

  return {
    title: collection.seoTitle || collection.name,
    description: collection.seoDescription || collection.description,
    alternates: { canonical: `/collections/${collection.slug}` },
    openGraph: {
      title: collection.seoTitle || collection.name,
      description: collection.seoDescription || collection.description,
      images: collection.image ? [{ url: collection.image, alt: collection.name }] : undefined,
    },
  };
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  const collection = await getCollectionBySlug(slug);
  if (!collection) notFound();

  const { items: products } = await listPublishedProducts({
    collectionId: collection.id,
    page: 1,
    pageSize: 48,
  });

  return <CollectionView collection={collection} products={products} />;
}
