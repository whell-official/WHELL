import Link from "next/link";
import { getSite } from "@/lib/products";
import { Logo } from "./SiteHeader";

const cols = [
  { title: "Shop", links: [["All Products", "/shop"], ["FIT RAT", "/collections/fit-rat"], ["Wishlist", "/wishlist"]] },
  { title: "Our Story", links: [["About WHELL", "/our-story"], ["The FIT RAT Story", "/our-story#fit-rat"]] },
  { title: "Support", links: [["Help & FAQs", "/support"], ["Contact", "/support#contact"], ["My Orders", "/account"], ["Create account", "/register"]] },
];

export function SiteFooter() {
  const site = getSite();
  return (
    <footer className="on-dark bg-carbon text-white">
      <div className="wrap grid gap-8 py-10 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="text-sm italic tracking-[.3em]">{site.tagline}</p>
          {site.socials.length > 0 && (
            <ul className="mt-4 flex gap-4 text-sm">
              {site.socials.map((s) => <li key={s.url}><a href={s.url} rel="noreferrer" target="_blank">{s.label}</a></li>)}
            </ul>
          )}
        </div>
        {cols.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="display mb-2 text-lg">{c.title}</h2>
            <ul className="space-y-1 text-sm text-white/75">
              {c.links.map(([label, href]) => <li key={label}><Link className="hover:text-lime" href={href}>{label}</Link></li>)}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
