import type { Metadata } from "next";
import { ShopView } from "@/components/views/ShopView";

export const metadata: Metadata = {
  title: "Shop",
  description: "Explore the latest WHELL athletic footwear drops, filters, and collections.",
  alternates: { canonical: "/shop" },
};

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; category?: string; collection?: string }>;
}) {
  const { q = "", category = "", collection = "" } = await searchParams;
  return (
    <ShopView
      key={`${q}|${category}|${collection}`}
      initialQuery={q}
      initialCategory={category}
      initialCollection={collection}
    />
  );
}
