import Image from "next/image";
import Link from "next/link";
import type { Product } from "@/types/product";
import { asset } from "@/lib/asset";

/** Each colourway is its own product with its own photos; nothing is recoloured. */
export function ColourSwatchPicker({ current, options }: { current: Product; options: Product[] }) {
  return (
    <div>
      <p className="mb-2 text-sm"><strong className="uppercase">Color:</strong> {current.colors[0]?.name}</p>
      <ul className="flex gap-3">
        {options.map((p) => (
          <li key={p.id}>
            <Link href={`/products/${p.slug}`} aria-label={`${p.name}: ${p.colors[0]?.name}`} aria-current={p.id === current.id ? "true" : undefined}
              className="grid h-12 w-12 place-items-center overflow-hidden rounded-full border-2 border-black/15 bg-concrete aria-[current=true]:border-[var(--product-accent)] aria-[current=true]:ring-2 aria-[current=true]:ring-[var(--product-accent)]">
              <Image src={asset(p.posterUrl)} alt="" width={56} height={56} sizes="56px" className="w-[130%] max-w-none" />
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
