import { notFound } from "next/navigation";
import { loadCatalog } from "@/lib/catalog/server";
import { ProductView } from "@/components/views/ProductView";

type Props = { params: Promise<{ slug: string }> };
const find = async (slug: string) => (await loadCatalog()).products.find((p) => p.slug === slug && p.status === "published");
export async function generateMetadata({ params }: Props) {
  return { title: (await find((await params).slug))?.name ?? "Not found" };
}
export default async function Page({ params }: Props) {
  const product = await find((await params).slug);
  if (!product) notFound();
  return <ProductView key={product.id} product={product} />;
}
