"use client";
import { getSite } from "@/lib/products";

const faqs = [
  ["Can I buy a pair today?", "Not yet. Checkout runs in demo mode: no payment is taken and nothing ships."],
  ["What sizes are listed?", "UK 6 to UK 11. A measured size chart is coming soon."],
  ["What are the delivery and return policies?", "They have not been published yet."],
  ["Where is my cart saved?", "In this browser, on this device."],
];

export function SupportView() {
  const site = getSite();
  return (
    <div className="wrap max-w-3xl py-8">
      <h1 className="display text-5xl">Help &amp; FAQs</h1>
      {faqs.map(([q, a]) => (
        <details key={q} className="border-b border-black/15 py-4"><summary className="font-semibold">{q}</summary><p className="mt-2 text-sm">{a}</p></details>
      ))}
      <section id="contact" className="mt-8 scroll-mt-24">
        <h2 className="display text-3xl">Contact</h2>
        {site.contactEmail ? <a className="underline" href={`mailto:${site.contactEmail}`}>{site.contactEmail}</a> : <p>Contact details will be published soon.</p>}
      </section>
    </div>
  );
}
