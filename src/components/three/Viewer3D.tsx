"use client";
import Image from "next/image";
import { Component, lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import type { Product } from "@/types/product";
import { asset } from "@/lib/asset";
import { Icon } from "@/components/shared/Icon";

const ModelCanvas = lazy(() => import("./ModelCanvas"));

class Boundary extends Component<{ onError: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch() { this.props.onError(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export interface Viewer3DProps {
  product: Product;
  variant: "home" | "gallery";
  explode?: boolean;
  highlight?: string | null;
  onHighlight?: (mesh: string | null) => void;
  /** false while the viewer is hidden behind another slide */
  active?: boolean;
}

/**
 * Shows the poster immediately, then loads the GLB once the page is idle.
 * Without a GLB it is an honest photo preview (tilt + zoom, no fake rotation).
 */
export function Viewer3D({ product, variant, explode = false, highlight = null, onHighlight, active = true }: Viewer3DProps) {
  const box = useRef<HTMLDivElement>(null);
  const [load, setLoad] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [resetKey, setResetKey] = useState(0);
  const hasModel = Boolean(product.modelUrl) && !failed;

  useEffect(() => {
    if (!product.modelUrl) return;
    const id = setTimeout(() => setLoad(true), 300);
    return () => clearTimeout(id);
  }, [product.modelUrl]);

  const move = (e: React.PointerEvent) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const r = box.current!.getBoundingClientRect();
    setTilt({ x: (e.clientX - r.left) / r.width - 0.5, y: (e.clientY - r.top) / r.height - 0.5 });
  };
  const doReset = () => { setZoom(1); setTilt({ x: 0, y: 0 }); setResetKey((k) => k + 1); };
  const ctl = "grid h-10 w-10 place-items-center rounded-full border border-current/40 bg-black/10 backdrop-blur";

  return (
    <div ref={box} className="relative h-full w-full overflow-hidden" onPointerMove={move} onPointerLeave={() => setTilt({ x: 0, y: 0 })}>
      <Image
        src={asset(product.posterUrl)}
        alt={`${product.name} sneaker, ${product.colors[0]?.name}`}
        fill
        priority
        sizes="(max-width: 767px) 92vw, 55vw"
        className="object-contain px-[4%] pb-14 pt-6 drop-shadow-[0_28px_18px_rgb(0_0_0/.45)] transition-[transform,opacity] duration-200"
        style={{
          opacity: hasModel && ready ? 0 : 1,
          transform: `perspective(900px) rotateY(${tilt.x * 10}deg) rotateX(${-tilt.y * 7}deg) scale(${zoom})`,
        }}
      />
      {hasModel && load && (
        <Boundary onError={() => setFailed(true)}>
          <Suspense fallback={null}>
            <ModelCanvas product={product} home={variant === "home"} explode={explode} highlight={highlight}
              onHighlight={onHighlight} active={active} zoom={zoom} resetKey={resetKey} onReady={() => setReady(true)} />
          </Suspense>
        </Boundary>
      )}
      <p className="pointer-events-none absolute bottom-3 left-3 max-w-[55%] text-[11px] font-semibold uppercase tracking-wider opacity-85" role="status">
        {failed ? "3D model could not load · showing photo"
          : !product.modelUrl ? "Photo preview · 3D model coming soon"
          : ready ? "Drag to rotate" : "Loading 3D…"}
      </p>
      <div className="absolute bottom-2 right-2 flex gap-2">
        <button type="button" className={ctl} aria-label="Zoom out" onClick={() => setZoom((z) => Math.max(0.8, z - 0.2))}><Icon name="minus" size={16} /></button>
        <button type="button" className={ctl} aria-label="Zoom in" onClick={() => setZoom((z) => Math.min(1.8, z + 0.2))}><Icon name="plus" size={16} /></button>
        <button type="button" className={ctl} aria-label="Reset view" onClick={doReset}><Icon name="reset" size={16} /></button>
      </div>
    </div>
  );
}
