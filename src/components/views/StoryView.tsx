"use client";
import Link from "next/link";
import { getSite } from "@/lib/products";

export function StoryView() {
  const site = getSite();
  return (
    <>
      <section className="hero-wall text-white">
        <div className="wrap py-16">
          <h1 className="display text-7xl italic md:text-9xl">Our story.</h1>
          <p className="mt-3 text-lg italic tracking-[.35em]">{site.tagline}</p>
        </div>
      </section>
      <div className="wrap max-w-3xl space-y-8 py-10">
        <p className="text-2xl leading-snug">{site.positioning}</p>
        <section id="fit-rat" className="scroll-mt-24">
          <h2 className="display text-4xl">FIT RAT — DROP 001</h2>
          <p className="mt-2">FIT RAT is the first WHELL collection: four pairs, each with its own colour and surface story. The full story behind the drop will be told here.</p>
          <Link href="/collections/fit-rat" className="btn btn-dark mt-4">See the collection</Link>
        </section>
      </div>
    </>
  );
}
