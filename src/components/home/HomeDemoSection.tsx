"use client";
import Link from "next/link";
import type { Product } from "@/types/product";
import { getSite } from "@/lib/products";
import { useAuth } from "@/stores/auth-store";
import { Viewer3D } from "@/components/three/Viewer3D";
import { Icon } from "@/components/shared/Icon";

export function HomeDemoSection({ product }: { product: Product }) {
  const { hero, tagline } = getSite();
  const user = useAuth((s) => s.user);
  const authHref = user ? "/account" : "/login";
  const authLabel = user ? "My Account" : "Login";

  return (
    <section className="hero-wall on-dark relative overflow-hidden text-white" aria-label="Featured sneaker">
      <div className="hero-floor pointer-events-none absolute inset-x-0 bottom-0 h-2/5" />
      <div className="wrap relative grid items-center gap-2 py-6 md:min-h-[min(78vh,680px)] md:grid-cols-[1fr_1.15fr]">
        <div className="z-10">
          <h1>
            <span className="display block text-[clamp(5rem,13vw,11rem)] font-black italic">{hero.title}</span>
            <span className="display block text-[clamp(2.1rem,4.6vw,4rem)] font-black italic">{hero.subtitle}</span>
          </h1>
          <p className="display mt-4 inline-block -skew-x-6 bg-lime px-3 py-1 text-xl italic text-carbon">{hero.label}</p>
          <p className="mt-2 text-lg italic tracking-[.35em]">{tagline}</p>
          <div className="mt-6 hidden flex-wrap items-center gap-3 md:flex">
            <Link href={`/products/${product.slug}`} className="btn btn-lime">{hero.cta} <Icon name="arrow" /></Link>
            <Link href={authHref} className="btn border border-white/40 text-white hover:border-lime hover:text-lime">{authLabel}</Link>
          </div>
        </div>
        <div className="h-[300px] sm:h-[420px] md:h-[540px]">
          <Viewer3D product={product} variant="home" />
        </div>
        <div className="flex flex-wrap items-center gap-3 md:hidden">
          <Link href={`/products/${product.slug}`} className="btn btn-lime">{hero.cta} <Icon name="arrow" /></Link>
          <Link href={authHref} className="btn border border-white/40 text-white hover:border-lime hover:text-lime">{authLabel}</Link>
        </div>
      </div>
    </section>
  );
}
