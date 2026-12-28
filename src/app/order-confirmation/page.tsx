import { ConfirmationView } from "@/components/views/ConfirmationView";
export const metadata = { title: "Order confirmation" };
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  return <ConfirmationView id={(await searchParams).id ?? ""} />;
}
