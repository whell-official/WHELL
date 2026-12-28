import type { ProductLayer } from "@/types/product";

/** Text companion to the exploded 3D view; works for touch, keyboard and screen readers. */
export function LayersExplorer({ layers, highlight, onHighlight }: { layers: ProductLayer[]; highlight: string | null; onHighlight: (m: string | null) => void }) {
  const ordered = [...layers].sort((a, b) => a.order - b.order);
  return (
    <ol aria-label="Shoe layers" className="absolute left-3 top-14 z-10 max-h-[70%] w-44 space-y-1 overflow-y-auto">
      {ordered.map((l) => (
        <li key={l.meshName}>
          <button type="button" aria-pressed={highlight === l.meshName} onMouseEnter={() => onHighlight(l.meshName)}
            onFocus={() => onHighlight(l.meshName)} onClick={() => onHighlight(l.meshName)}
            className="w-full rounded border border-current/30 px-2 py-1 text-left text-sm aria-pressed:bg-lime aria-pressed:text-carbon">
            <strong>{l.name}</strong>
            <span className={highlight === l.meshName ? "block text-xs" : "sr-only"}>{l.description}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}
