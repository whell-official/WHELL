"use client";
import Image from "next/image";
import { useRef, useState } from "react";
import type { Product } from "@/types/product";
import { Viewer3D } from "@/components/three/Viewer3D";
import { Icon } from "@/components/shared/Icon";
import { asset } from "@/lib/asset";
import { FeatureList } from "./FeatureList";
import { LayersExplorer } from "./LayersExplorer";

/** R3: the order is fixed in code, so no product can change it. */
const SLIDES = ["3D view", "Layers", "Features"] as const;

export function ProductGallery({ product }: { product: Product }) {
  const [index, setIndex] = useState(0);
  const [highlight, setHighlight] = useState<string | null>(null);
  const stage = useRef<HTMLDivElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);
  const go = (i: number) => { setIndex((i + SLIDES.length) % SLIDES.length); setHighlight(null); };
  const hasLayers = Boolean(product.modelUrl) && product.layers.length > 0;

  const arrow = "absolute top-1/2 z-20 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full border border-current/50 bg-black/10";
  return (
    <section aria-roledescription="carousel" aria-label={`${product.name} gallery`} className="grid gap-3 sm:grid-cols-[88px_1fr]">
      <div className="order-2 grid grid-cols-3 gap-2 sm:order-1 sm:flex sm:flex-col">
        {SLIDES.map((s, i) => (
          <button key={s} type="button" onClick={() => go(i)} aria-current={index === i}
            className="flex aspect-square flex-col items-center justify-center gap-1 rounded-md border-2 border-transparent bg-[var(--gallery-bg)] p-1 text-[11px] font-bold uppercase text-[var(--gallery-text)] aria-[current=true]:border-lime max-sm:aspect-[2/1]">
            {i === 0 ? <Image src={asset(product.posterUrl)} alt="" width={88} height={88} sizes="88px" className="h-3/5 w-auto object-contain" /> : <Icon name={i === 1 ? "layers" : "shoe"} size={30} />}
            {i === 0 ? "3D" : s}
          </button>
        ))}
      </div>

      <div ref={stage} tabIndex={0} aria-label={`Slide ${index + 1} of 3: ${SLIDES[index]}. Use left and right arrow keys.`}
        className="relative order-1 h-[400px] overflow-hidden rounded-lg bg-[var(--gallery-bg)] text-[var(--gallery-text)] sm:order-2 sm:h-[520px]"
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") { e.preventDefault(); go(index + 1); }
          if (e.key === "ArrowLeft") { e.preventDefault(); go(index - 1); }
        }}
        onPointerDown={(e) => {
          // dragging inside the 3D canvas rotates the model instead of swiping
          start.current = (e.target as HTMLElement).tagName === "CANVAS" ? null : { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={(e) => {
          if (!start.current) return;
          const dx = e.clientX - start.current.x, dy = e.clientY - start.current.y;
          start.current = null;
          if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) go(index + (dx < 0 ? 1 : -1));
        }}
        style={{ touchAction: "pan-y" }}>
        <span className="display absolute left-3 top-3 z-20 rounded-full border border-current px-3 py-0.5 text-sm">
          {index === 0 ? (product.modelUrl ? "3D" : "Photo") : SLIDES[index]}
        </span>
        <button type="button" className="absolute right-2 top-2 z-20 grid h-10 w-10 place-items-center" aria-label="Toggle full screen"
          onClick={() => (document.fullscreenElement ? document.exitFullscreen() : stage.current?.requestFullscreen?.())}>
          <Icon name="expand" />
        </button>

        {/* Slides 1 and 2 share this single viewer, so the GLB loads once */}
        <div className={`absolute inset-0 transition-opacity duration-300 ${index === 2 ? "invisible opacity-0" : "opacity-100"}`}>
          <Viewer3D product={product} variant="gallery" explode={index === 1} highlight={highlight} onHighlight={setHighlight} active={index !== 2} />
        </div>

        {index === 1 && hasLayers && <LayersExplorer layers={product.layers} highlight={highlight} onHighlight={setHighlight} />}
        {index === 1 && !hasLayers && (
          <div className="absolute inset-x-14 top-14 z-10 rounded-md bg-black/80 p-4 text-center text-white">
            <p className="display text-2xl">Layer view coming soon</p>
            <p className="text-sm">It switches on when a 3D model with separate, named parts is added. We don't draw construction we haven't seen.</p>
          </div>
        )}
        {index === 2 && <div className="absolute inset-0 flex overflow-y-auto pt-12"><FeatureList features={product.features} /></div>}

        <button type="button" className={`${arrow} left-2`} aria-label="Previous slide" onClick={() => go(index - 1)}><Icon name="left" /></button>
        <button type="button" className={`${arrow} right-2`} aria-label="Next slide" onClick={() => go(index + 1)}><Icon name="right" /></button>
        <div className="absolute inset-x-0 bottom-14 z-20 flex justify-center">
          {SLIDES.map((s, i) => (
            <button key={s} type="button" aria-label={`Go to slide ${i + 1}: ${s}`} aria-current={index === i} onClick={() => go(i)}
              className="group grid h-6 w-6 place-items-center">
              <span className="h-2.5 w-2.5 rounded-full bg-current opacity-45 group-aria-[current=true]:bg-lime group-aria-[current=true]:opacity-100 group-aria-[current=true]:ring-1 group-aria-[current=true]:ring-carbon" />
            </button>
          ))}
        </div>
      </div>
    </section>
  );
}
