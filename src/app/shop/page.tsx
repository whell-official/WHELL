import { ShopView } from "@/components/views/ShopView";
export const metadata = { title: "Shop" };
export default async function Page({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  return <ShopView key={q} initialQuery={q} />;
}
