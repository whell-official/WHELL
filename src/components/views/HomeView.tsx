"use client";
import Image from "next/image";
import Link from "next/link";
import { getCollections, getFeatured, getHomeDemo, getHomepageSections, getNewArrivals } from "@/lib/products";
import { asset } from "@/lib/asset";
import { HomeDemoSection } from "@/components/home/HomeDemoSection";
import { ReviewSection } from "@/components/home/ReviewSection";
import { Reveal } from "@/components/home/Reveal";
import { ProductCard } from "@/components/products/ProductCard";
import { Icon } from "@/components/shared/Icon";
import type { Product } from "@/types/product";

function ProductRow({ n, title, tag, items }: { n: string; title: [string, string]; tag: string; items: Product[] }) {
  if (!items.length) return null;
  return (
    <section className="border-t border-black/10 py-8" aria-label={title.join(" ")}>
      <Reveal>
        <div className="wrap grid gap-5 lg:grid-cols-[240px_1fr]">
          <div>
            <p className="display text-xl italic">{n}/</p>
            <h2 className="display text-5xl">{title[0]}<br />{title[1]}</h2>
            <p className="display mt-3 inline-block rounded-full border border-carbon px-4 py-1 text-sm">{tag}</p>
          </div>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">{items.map((p) => <ProductCard key={p.id} product={p} />)}</div>
        </div>
      </Reveal>
    </section>
  );
}

const why = [
  { icon: "materials", title: "Materials", text: "Textured panels and patterned surfaces. Full material specifications are coming with the drop." },
  { icon: "comfort", title: "Comfort", text: "Fit and comfort details will be published once they are verified." },
  { icon: "star", title: "Design", text: "Original stories, distinct visuals, and collectible designs." },
];
const built = [
  { icon: "layers", title: "Considered panels", text: "Colour and texture, built up in pieces." },
  { icon: "pattern", title: "Pattern stories", text: "Prints rooted in culture and nostalgia." },
  { icon: "mark", title: "Distinct look", text: "An original WHELL design language." },
];

export function HomeView() {
  const collections = getCollections();
  const cmsSections = getHomepageSections();
  const visibleMap = new Map(cmsSections.map((s) => [s.sectionKey, s]));
  const isShown = (key: string) => (visibleMap.has(key) ? Boolean(visibleMap.get(key)?.isVisible) : true);
  const demoProduct = getHomeDemo();

  return (
    <>
      {demoProduct && isShown("hero") && <HomeDemoSection product={demoProduct} />}

      {collections.length > 0 && isShown("collection_feature") && (
        <section className="py-6" aria-label="Explore the collection">
          {collections.map((c) => (
            <Link key={c.id} href={`/collections/${c.slug}`} className="group wrap grid items-center gap-4 md:grid-cols-[320px_1fr]">
              <div>
                <p className="display text-xl italic">01/</p>
                <h2 className="display text-5xl md:text-6xl">Explore the<br />collection.</h2>
                <p className="mt-3 text-sm tracking-widest">{c.name}{c.drop ? ` — ${c.drop}` : ""}</p>
              </div>
              <div className="relative overflow-hidden [clip-path:polygon(6%_0,100%_0,100%_100%,0_100%)]">
                {c.image && (
                  <Image
                    src={asset(c.image)}
                    alt={`${c.name} collection`}
                    width={960}
                    height={274}
                    sizes="(max-width: 767px) 94vw, 66vw"
                    className="aspect-[7/2] min-h-44 w-full object-cover transition-transform duration-500 group-hover:scale-[1.03]"
                  />
                )}
                <span className="absolute bottom-1/2 right-4 grid h-11 w-11 translate-y-1/2 place-items-center rounded-full border border-white bg-black/50 text-white"><Icon name="right" /></span>
              </div>
            </Link>
          ))}
        </section>
      )}

      {isShown("featured_products") && (
        <ProductRow n="02" title={["The most", "wanted."]} tag={visibleMap.get("featured_products")?.subtitle || "Featured products"} items={getFeatured()} />
      )}
      {isShown("new_arrivals") && (
        <ProductRow n="03" title={["Fresh to", "the street."]} tag={visibleMap.get("new_arrivals")?.subtitle || "New arrivals"} items={getNewArrivals()} />
      )}

      <section className="border-t-4 border-carbon bg-offwhite" aria-labelledby="why">
        <div className="grid md:grid-cols-[34%_1fr]">
          <div className="hero-wall flex items-center justify-center px-6 py-10 text-white md:[clip-path:polygon(0_0,100%_0,86%_100%,0_100%)]">
            <h2 id="why" className="display text-5xl italic lg:text-6xl">Why Whell?</h2>
          </div>
          <ul className="grid gap-6 p-6 sm:grid-cols-3 sm:divide-x sm:divide-black/15">
            {why.map((w) => (
              <li key={w.title} className="sm:px-5">
                <Icon name={w.icon} size={34} />
                <h3 className="display mt-2 text-2xl">{w.title}</h3>
                <p className="text-sm text-graphite">{w.text}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="hero-wall text-white" aria-labelledby="built">
        <div className="wrap grid items-center gap-5 py-6 lg:grid-cols-[1.2fr_2fr]">
          <h2 id="built" className="display text-4xl"><span className="block text-xl italic">04/</span>Built with intention.</h2>
          <ul className="grid gap-5 sm:grid-cols-3">
            {built.map((b) => (
              <li key={b.title} className="flex items-start gap-3 border-white/25 sm:border-l sm:pl-4">
                <Icon name={b.icon} size={34} />
                <div><h3 className="display text-xl">{b.title}</h3><p className="text-sm text-white/75">{b.text}</p></div>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <ReviewSection />
    </>
  );
}
