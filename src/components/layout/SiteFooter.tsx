import Link from "next/link";
import { getSite } from "@/lib/products";
import { Logo } from "./SiteHeader";

export function SiteFooter() {
  const site = getSite();
  const cols = site.footerColumns;

  return (
    <footer className="on-dark bg-carbon text-white">
      <div className="wrap grid gap-8 py-10 sm:grid-cols-2 md:grid-cols-[2fr_1fr_1fr_1fr]">
        <div>
          <Logo />
          <p className="text-sm italic tracking-[.3em]">{site.tagline}</p>
          {site.contactEmail && (
            <p className="mt-2 text-xs text-white/75">
              <a className="hover:text-lime" href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a>
            </p>
          )}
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
              {c.links.map((link) => (
                <li key={`${c.title}-${link.href}-${link.label}`}>
                  <Link className="hover:text-lime" href={link.href}>{link.label}</Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
    </footer>
  );
}
