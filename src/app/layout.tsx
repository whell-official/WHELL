import type { Metadata } from "next";
import { Archivo, Barlow_Condensed, Inter, Space_Grotesk } from "next/font/google";
import "./globals.css";
import { SiteShell } from "@/components/layout/SiteShell";
import { CatalogHydrator } from "@/components/shared/CatalogHydrator";
import { loadCatalog } from "@/lib/catalog/server";

const barlowCondensed = Barlow_Condensed({
  subsets: ["latin"],
  weight: ["700", "800", "900"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-body",
  display: "swap",
});

const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  variable: "--font-space",
  preload: false,
  display: "swap",
});

const archivo = Archivo({
  subsets: ["latin"],
  weight: ["400", "600", "700"],
  variable: "--font-archivo",
  preload: false,
  display: "swap",
});

/** Pages are built per request to read the live catalogue. */
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "WHELL — leave a legacy", template: "%s | WHELL" },
  description: "WHELL is a story-driven, collectible sneaker brand. FIT RAT — Drop 001.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const catalog = await loadCatalog();
  return (
    <html
      lang="en-IN"
      className={`${barlowCondensed.variable} ${inter.variable} ${spaceGrotesk.variable} ${archivo.variable}`}
    >
      <body>
        <CatalogHydrator catalog={catalog} />
        <SiteShell>{children}</SiteShell>
      </body>
    </html>
  );
}
