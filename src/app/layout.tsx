import type { Metadata } from "next";
import "@fontsource/barlow-condensed/700.css";
import "@fontsource/barlow-condensed/800.css";
import "@fontsource/barlow-condensed/900.css";
import "@fontsource/barlow-condensed/700-italic.css";
import "@fontsource/barlow-condensed/800-italic.css";
import "@fontsource/barlow-condensed/900-italic.css";
import "@fontsource-variable/inter";
import "@fontsource-variable/space-grotesk";
import "@fontsource-variable/archivo";
import "./globals.css";
import { SiteShell } from "@/components/layout/SiteShell";
import { CatalogHydrator } from "@/components/shared/CatalogHydrator";
import { loadCatalog } from "@/lib/catalog/server";

/** Pages are built per request to read the live catalogue. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "WHELL — leave a legacy", template: "%s | WHELL" },
  description: "WHELL is a story-driven, collectible sneaker brand. FIT RAT — Drop 001.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const catalog = await loadCatalog();
  return (
    <html lang="en-IN">
      <body>
        <CatalogHydrator catalog={catalog} />
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
