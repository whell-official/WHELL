"use client";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Bounds, ContactShadows, OrbitControls, useGLTF } from "@react-three/drei";

useGLTF.setDecoderPath("/draco/");
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import type { Product } from "@/types/product";
import { asset } from "@/lib/asset";

interface Props {
  product: Product; home: boolean; explode: boolean; highlight: string | null;
  onHighlight?: (mesh: string | null) => void; active: boolean; zoom: number; resetKey: number; onReady: () => void;
}

function Shoe({ product, explode, highlight, onHighlight, onReady, reduced }: Pick<Props, "product" | "explode" | "highlight" | "onHighlight" | "onReady"> & { reduced: boolean }) {
  const { scene } = useGLTF(asset(product.modelUrl!));
  const invalidate = useThree((s) => s.invalidate);

  const { model, parts, spread, scale, offset } = useMemo(() => {
    const model = scene.clone(true);
    // normalise any export to the same on-screen size, resting just above the shadow
    const box = new THREE.Box3().setFromObject(model);
    const size = box.getSize(new THREE.Vector3());
    const center = box.getCenter(new THREE.Vector3());
    const height = size.y;
    const scale = 2 / Math.max(size.x, size.y, size.z);
    const offset: [number, number, number] = [-center.x * scale, -0.6 - box.min.y * scale, -center.z * scale];
    const ordered = [...product.layers].sort((a, b) => a.order - b.order);
    const parts = ordered.flatMap((layer, i) => {
      const node = model.getObjectByName(layer.meshName);
      if (!node) return [];
      node.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh) { m.material = (m.material as THREE.Material).clone(); m.userData.layer = layer.meshName; }
      });
      return [{ node, baseY: node.position.y, rank: i }];
    });
    return { model, parts, spread: height * 0.45, scale, offset };
  }, [scene, product.layers]);

  useEffect(() => { onReady(); }, [model, onReady]);
  useEffect(() => { invalidate(); }, [explode, invalidate]);
  useEffect(() => {
    model.traverse((o) => {
      const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!mat?.emissive || !o.userData.layer) return;
      mat.emissive.set(o.userData.layer === highlight ? "#556600" : "#000000");
    });
    invalidate();
  }, [highlight, model, invalidate]);

  useFrame((_, delta) => {
    let moving = false;
    const mid = (parts.length - 1) / 2;
    for (const p of parts) {
      // order 1 is the topmost layer
      const target = p.baseY + (explode ? (mid - p.rank) * spread : 0);
      p.node.position.y = reduced ? target : THREE.MathUtils.damp(p.node.position.y, target, 7, delta);
      if (Math.abs(p.node.position.y - target) > 0.001) moving = true;
    }
    if (moving) invalidate();
  });

  return (
    <primitive object={model} scale={scale} position={offset}
      onPointerOver={(e: { object: THREE.Object3D; stopPropagation: () => void }) => { if (explode) { e.stopPropagation(); onHighlight?.(e.object.userData.layer ?? null); } }}
      onClick={(e: { object: THREE.Object3D; stopPropagation: () => void }) => { if (explode) { e.stopPropagation(); onHighlight?.(e.object.userData.layer ?? null); } }} />
  );
}

function CameraZoom({ zoom }: { zoom: number }) {
  const { camera, invalidate } = useThree();
  useEffect(() => { camera.zoom = zoom; camera.updateProjectionMatrix(); invalidate(); }, [zoom, camera, invalidate]);
  return null;
}

export default function ModelCanvas({ product, home, explode, highlight, onHighlight, active, zoom, resetKey, onReady }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(true);
  const [touched, setTouched] = useState(false);
  const reduced = useMemo(() => matchMedia("(prefers-reduced-motion: reduce)").matches, []);

  useEffect(() => {
    let onScreen = true;
    const update = () => setVisible(onScreen && !document.hidden);
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; update(); });
    io.observe(host.current!);
    document.addEventListener("visibilitychange", update);
    return () => { io.disconnect(); document.removeEventListener("visibilitychange", update); };
  }, []);

  const spinning = home && !touched && !reduced;
  return (
    <div ref={host} className="absolute inset-0">
      <Canvas dpr={[1, 1.75]} camera={{ position: [2.6, 1.4, 3.2], fov: 32 }} gl={{ alpha: true, antialias: true }}
        frameloop={!visible || !active ? "never" : spinning ? "always" : "demand"}
        // pan-y keeps the homepage scrollable on touch screens
        style={{ touchAction: home ? "pan-y" : "none" }}>
        {/* neutral lighting: page themes must not tint the shoe */}
        <hemisphereLight args={["#ffffff", "#777777", 1.5]} />
        <directionalLight position={[4, 6, 3]} intensity={2.2} />
        <directionalLight position={[-5, 2, -3]} intensity={0.9} />
        <Suspense fallback={null}>
          <Bounds fit clip observe margin={1.15}>
            <Shoe product={product} explode={explode} highlight={highlight} onHighlight={onHighlight} onReady={onReady} reduced={reduced} />
          </Bounds>
          <ContactShadows position={[0, -0.62, 0]} opacity={0.5} blur={2.4} scale={8} />
        </Suspense>
        <OrbitControls key={resetKey} makeDefault enablePan={false} enableZoom={!home} minDistance={1.5} maxDistance={8}
          autoRotate={spinning} autoRotateSpeed={0.8} onStart={() => setTouched(true)}
          ref={(c) => { if (c?.domElement && home) (c.domElement as HTMLElement).style.touchAction = "pan-y"; }} />
        <CameraZoom zoom={explode ? zoom * 0.65 : zoom} />
      </Canvas>
    </div>
  );
}
