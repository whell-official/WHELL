"use client";
import { useState } from "react";
import { getCategories, getCollections, getProducts, inStock } from "@/lib/products";
import { ProductCard } from "@/components/products/ProductCard";
import { Icon } from "@/components/shared/Icon";

type Key = "collection" | "color" | "size" | "category";
type Filters = Record<Key, string[]>;
const none: Filters = { collection: [], color: [], size: [], category: [] };
const uniq = (a: string[]) => [...new Set(a)];
const PAGE_SIZE = 12;

export function ShopView({
  initialQuery = "",
  initialCategory = "",
  initialCollection = "",
}: {
  initialQuery?: string;
  initialCategory?: string;
  initialCollection?: string;
}) {
  const all = getProducts();
  const collections = getCollections();
  const dynamicCategories = getCategories();
  const [query, setQuery] = useState(initialQuery);
  const [filters, setFilters] = useState<Filters>({
    collection: initialCollection ? [initialCollection] : [],
    color: [],
    size: [],
    category: initialCategory ? [initialCategory] : [],
  });
  const [maxPrice, setMaxPrice] = useState<number | null>(null);
  const [sort, setSort] = useState("featured");
  const [page, setPage] = useState(1);
  const [drawer, setDrawer] = useState(false);

  const prices = all.flatMap((p) => (p.price === null ? [] : [p.price]));
  const priceSteps = uniq(prices.map(String)).map(Number).sort((a, b) => a - b);
  const toggle = (k: Key, v: string) =>
    setFilters((f) => ({ ...f, [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] }));
  const clear = () => { setFilters(none); setQuery(""); setMaxPrice(null); };

  const q = query.trim().toLowerCase();
  const shown = all
    .filter((p) =>
      (!q || [p.name, p.description, p.category, p.colors[0]?.name].join(" ").toLowerCase().includes(q)) &&
      (!filters.collection.length || filters.collection.includes(p.collectionId)) &&
      (!filters.category.length || filters.category.includes(p.category)) &&
      (!filters.color.length || p.colors.some((c) => filters.color.includes(c.name))) &&
      (!filters.size.length || filters.size.some((s) => inStock(p, s))) &&
      (maxPrice === null || (p.price !== null && p.price <= maxPrice)))
    .sort((a, b) =>
      sort === "name" ? a.name.localeCompare(b.name)
      : sort === "price-asc" ? (a.price ?? Infinity) - (b.price ?? Infinity)
      : sort === "price-desc" ? (b.price ?? -1) - (a.price ?? -1)
      : 0);

  const check = (k: Key, value: string, label: string, count: number) => (
    <label key={value} className="flex min-h-8 items-center gap-2 text-sm">
      <input type="checkbox" className="h-4 w-4 accent-carbon" checked={filters[k].includes(value)} onChange={() => toggle(k, value)} />
      {label} <span className="text-graphite">({count})</span>
    </label>
  );
  const group = (title: string, children: React.ReactNode) => (
    <details open className="border-t border-black/10 py-3">
      <summary className="mb-2 text-sm font-bold uppercase">{title}</summary>{children}
    </details>
  );

  const categoryNames = dynamicCategories.length
    ? dynamicCategories.map((c) => c.name)
    : uniq(all.map((p) => p.category));
  const totalPages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages);
  const paged = shown.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const panel = (
    <>
      <div className="flex items-center justify-between pb-2">
        <h2 className="display text-2xl">Filters</h2>
        <button className="text-sm underline" onClick={() => { clear(); setPage(1); }}>Clear all</button>
      </div>
      {group("Collection", collections.map((c) => check("collection", c.id, c.name, all.filter((p) => p.collectionId === c.id).length)))}
      {group("Color", (
        <div className="flex flex-wrap gap-3">
          {all.flatMap((p) => p.colors).map((c) => (
            <button key={c.name} type="button" title={c.name} aria-label={c.name} aria-pressed={filters.color.includes(c.name)} onClick={() => { toggle("color", c.name); setPage(1); }}
              className="h-8 w-8 rounded-full border border-black/20 aria-pressed:ring-2 aria-pressed:ring-carbon aria-pressed:ring-offset-2" style={{ background: c.hex }} />
          ))}
        </div>
      ))}
      {group("Size", uniq(all.flatMap((p) => p.sizes)).map((s) => check("size", s, s, all.filter((p) => inStock(p, s)).length)))}
      {group("Category", categoryNames.map((c) => check("category", c, c, all.filter((p) => p.category === c).length)))}
      {priceSteps.length > 0 && group("Price", (
        <select className="field" aria-label="Maximum price" value={maxPrice ?? ""} onChange={(e) => { setMaxPrice(e.target.value ? Number(e.target.value) : null); setPage(1); }}>
          <option value="">Any price</option>
          {priceSteps.map((p) => <option key={p} value={p}>Up to ₹{p.toLocaleString("en-IN")}</option>)}
        </select>
      ))}
    </>
  );

  return (
    <div className="wrap py-6">
      <h1 className="display text-5xl">Shop all</h1>
      <div className="mt-4 grid gap-6 md:grid-cols-[220px_1fr]">
        <aside className="hidden md:block" aria-label="Filters">{panel}</aside>
        <div>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <input type="search" className="field max-w-xs" placeholder="Search products" aria-label="Search products" value={query} onChange={(e) => { setQuery(e.target.value); setPage(1); }} />
            <p className="text-sm" role="status">{shown.length} {shown.length === 1 ? "Product" : "Products"}</p>
            <button className="btn btn-dark md:hidden" onClick={() => setDrawer(true)}>Filters</button>
            <label className="ml-auto flex items-center gap-2 text-sm">Sort by:
              <select className="field !w-auto font-semibold" value={sort} onChange={(e) => { setSort(e.target.value); setPage(1); }}>
                <option value="featured">Featured</option>
                <option value="name">Name</option>
                {priceSteps.length > 0 && <><option value="price-asc">Price: low to high</option><option value="price-desc">Price: high to low</option></>}
              </select>
            </label>
          </div>
          {paged.length ? (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{paged.map((p, i) => <ProductCard key={p.id} product={p} priority={i < 2} />)}</div>
              {totalPages > 1 && (
                <div className="mt-6 flex items-center justify-center gap-3">
                  <button type="button" className="btn border border-black/20 px-4 py-2 text-sm disabled:opacity-40" disabled={safePage <= 1} onClick={() => setPage((n) => Math.max(1, n - 1))}>Previous</button>
                  <span className="text-sm">Page {safePage} of {totalPages}</span>
                  <button type="button" className="btn border border-black/20 px-4 py-2 text-sm disabled:opacity-40" disabled={safePage >= totalPages} onClick={() => setPage((n) => Math.min(totalPages, n + 1))}>Next</button>
                </div>
              )}
            </>
          ) : (
            <div className="rounded-lg bg-concrete p-8 text-center">
              <p className="mb-3">No pairs match those filters.</p>
              <button className="btn btn-dark" onClick={clear}>Clear all</button>
            </div>
          )}
        </div>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-40 bg-black/50 md:hidden" onKeyDown={(e) => e.key === "Escape" && setDrawer(false)}>
          <div role="dialog" aria-modal="true" aria-label="Filters" className="ml-auto flex h-full w-[85%] max-w-sm flex-col bg-offwhite p-4">
            <button autoFocus className="ml-auto grid h-10 w-10 place-items-center" aria-label="Close filters" onClick={() => setDrawer(false)}><Icon name="close" /></button>
            <div className="flex-1 overflow-y-auto">{panel}</div>
            <button className="btn btn-lime mt-3" onClick={() => setDrawer(false)}>Show {shown.length} results</button>
          </div>
        </div>
      )}
    </div>
  );
}
