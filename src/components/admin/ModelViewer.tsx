"use client";
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { Canvas, useThree } from '@react-three/fiber';
import { Grid, OrbitControls, useGLTF } from '@react-three/drei';

useGLTF.setDecoderPath('/draco/');
import * as THREE from 'three';
import { Box, Grid2X2, Maximize2, RotateCcw } from 'lucide-react';
import { Button, Tip } from '@/components/admin/ui';
import type { Model3D, ProductLayer } from '@/types/admin';

interface ViewerProps {
  model: Model3D;
  layers?: ProductLayer[];
  explode?: number;
  wireframe?: boolean;
  grid?: boolean;
  bounds?: boolean;
  selectedMesh?: string;
  onSelectMesh?: (name: string) => void;
  onMeshes?: (names: { name: string; vertices: number; triangles: number; materials: number }[]) => void;
  compact?: boolean;
  playing?: boolean;
  height?: number;
}

function GlbModel({ url, wireframe, selectedMesh, onSelectMesh, onMeshes, explode, layers }: {
  url: string; wireframe: boolean; selectedMesh?: string; onSelectMesh?: (n: string) => void;
  onMeshes?: ViewerProps['onMeshes']; explode: number; layers?: ProductLayer[];
}) {
  const gltf = useGLTF(url);
  const scene = useMemo(() => gltf.scene.clone(true), [gltf.scene]);
  useEffect(() => {
    const found: { name: string; vertices: number; triangles: number; materials: number }[] = [];
    scene.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        found.push({ name: mesh.name || `Mesh ${found.length + 1}`, vertices: mesh.geometry.attributes.position?.count || 0, triangles: mesh.geometry.index ? mesh.geometry.index.count / 3 : (mesh.geometry.attributes.position?.count || 0) / 3, materials: Array.isArray(mesh.material) ? mesh.material.length : 1 });
      }
    });
    onMeshes?.(found);
  }, [scene, onMeshes]);
  useEffect(() => {
    scene.traverse(obj => {
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        mats.forEach(m => { if ('wireframe' in m) (m as THREE.MeshStandardMaterial).wireframe = wireframe; });
        const layer = layers?.find(l => l.meshName === mesh.name);
        if (layer && layer.visible) {
          const dir = layer.direction === 'x' ? new THREE.Vector3(1, 0, 0) : layer.direction === 'y' ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(0, 0, 1);
          mesh.position.copy(dir.multiplyScalar(layer.offset * explode * 0.01));
        }
        if (selectedMesh && mesh.name === selectedMesh) mesh.scale.setScalar(1.03); else mesh.scale.setScalar(1);
      }
    });
  }, [scene, wireframe, selectedMesh, layers, explode]);
  return <primitive object={scene} onClick={(e: { stopPropagation: () => void; object: { name: string } }) => { e.stopPropagation(); onSelectMesh?.(e.object.name); }} />;
}

function DemoMeshPart({ name, position, args, color, explode, layer, wireframe, selected, onSelect }: {
  name: string; position: [number, number, number]; args: [number, number, number]; color: string;
  explode: number; layer?: ProductLayer; wireframe: boolean; selected: boolean; onSelect?: (n: string) => void;
}) {
  const offset = layer && layer.visible ? layer.offset * explode * 0.01 : 0;
  const pos: [number, number, number] = layer?.direction === 'x' ? [position[0] + offset, position[1], position[2]] : layer?.direction === 'y' ? [position[0], position[1] + offset, position[2]] : [position[0], position[1], position[2] + offset];
  return <mesh name={name} position={pos} onClick={e => { e.stopPropagation(); onSelect?.(name); }} castShadow>
    <boxGeometry args={args} />
    <meshStandardMaterial color={selected ? '#E8FF65' : color} wireframe={wireframe} roughness={0.62} metalness={0.08} />
  </mesh>;
}

function DemoGeometry({ explode, layers, wireframe, selectedMesh, onSelectMesh }: { explode: number; layers?: ProductLayer[]; wireframe: boolean; selectedMesh?: string; onSelectMesh?: (n: string) => void }) {
  const parts: { name: string; position: [number, number, number]; args: [number, number, number]; color: string }[] = [
    { name: 'Outsole', position: [0, -0.44, 0], args: [2.5, 0.22, 1], color: '#3F444B' },
    { name: 'Midsole', position: [0, -0.2, 0], args: [2.4, 0.34, 0.94], color: '#E7E4DB' },
    { name: 'Upper', position: [-0.08, 0.12, 0], args: [1.9, 0.52, 0.84], color: '#C8CDC6' },
    { name: 'Heel counter', position: [0.95, 0.1, 0], args: [0.5, 0.72, 0.82], color: '#5D646B' },
    { name: 'Tongue', position: [-0.42, 0.44, 0], args: [0.64, 0.36, 0.56], color: '#B3B8B0' },
    { name: 'Laces', position: [-0.28, 0.4, 0.45], args: [0.9, 0.06, 0.08], color: '#F4F2EA' },
    { name: 'Lining', position: [0.1, 0.4, -0.2], args: [1.2, 0.1, 0.5], color: '#8A908A' },
    { name: 'Insole', position: [0, 0.28, 0], args: [1.6, 0.08, 0.7], color: '#DD9C7C' },
  ];
  return <group rotation={[0, -0.28, 0]}>
    {parts.map(p => <DemoMeshPart key={p.name} {...p} explode={explode} layer={layers?.find(l => l.meshName === p.name)} wireframe={wireframe} selected={selectedMesh === p.name} onSelect={onSelectMesh} />)}
  </group>;
}

function CameraRig({ preset, model }: { preset: string; model: Model3D }) {
  const { camera } = useThree();
  const controls = useRef<React.ComponentRef<typeof OrbitControls>>(null);
  useEffect(() => {
    const positions: Record<string, [number, number, number]> = {
      front: [0, 0.6, 5], back: [0, 0.6, -5], left: [-5, 0.6, 0], right: [5, 0.6, 0], top: [0, 5.5, 0.01],
      perspective: [model.camera.x, model.camera.y, model.camera.z],
    };
    const p = positions[preset] || positions.perspective;
    camera.position.set(...p);
    (camera as THREE.PerspectiveCamera).fov = model.camera.fov;
    camera.updateProjectionMatrix();
    controls.current?.target.set(0, 0, 0); controls.current?.update();
  }, [preset, camera, model.camera]);
  return <OrbitControls ref={controls} enablePan enableZoom minDistance={model.camera.minDistance} maxDistance={model.camera.maxDistance} />;
}

export function ModelViewer({ model, layers = [], explode = 0, wireframe = false, grid = true, bounds = false, selectedMesh, onSelectMesh, onMeshes, compact, playing, height = 380 }: ViewerProps) {
  const [preset, setPreset] = useState('perspective');
  const [showGrid, setShowGrid] = useState(grid);
  const wrapRef = useRef<HTMLDivElement>(null);
  const hasModel = model.status === 'VALIDATED' || model.status === 'UPLOADED' ? !!model.url : false;
  const url = (model as Model3D & { url?: string }).url;
  return <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[#15171A]">
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#2A2D32] px-3 py-2">
      <div className="flex items-center gap-1.5">
        {['perspective', 'front', 'back', 'left', 'right', 'top'].map(p => <button key={p} onClick={() => setPreset(p)} className={`rounded-md px-2 py-1 font-mono text-[10px] uppercase transition ${preset === p ? 'bg-[var(--accent)] text-[#101113]' : 'text-[#8C9199] hover:bg-[#26292E] hover:text-white'}`}>{p}</button>)}
      </div>
      <div className="flex items-center gap-1">
        <Tip label="Reset camera"><Button size="icon" variant="ghost" onClick={() => setPreset('perspective')} className="text-[#A1A1AA]"><RotateCcw size={14} /></Button></Tip>
        <Tip label="Toggle grid"><Button size="icon" variant="ghost" onClick={() => setShowGrid(!showGrid)} className={showGrid ? 'text-[var(--accent)]' : 'text-[#A1A1AA]'}><Grid2X2 size={14} /></Button></Tip>
        <Tip label="Fullscreen"><Button size="icon" variant="ghost" onClick={() => wrapRef.current?.requestFullscreen?.()} className="text-[#A1A1AA]"><Maximize2 size={14} /></Button></Tip>
      </div>
    </div>
    <div ref={wrapRef} className="relative" style={{ height }}>
      <Canvas shadows camera={{ position: [model.camera.x, model.camera.y, model.camera.z], fov: model.camera.fov }} gl={{ antialias: true, preserveDrawingBuffer: true }} onCreated={({ gl }) => gl.setClearColor(model.background || '#191B1F')}>
        <ambientLight intensity={model.ambient} />
        <directionalLight position={[4, 7, 5]} intensity={model.directional} castShadow shadow-mapSize={[1024, 1024]} />
        <directionalLight position={[-5, 3, -4]} intensity={model.directional * 0.35} />
        <Suspense fallback={null}>
          {hasModel && url ? <GlbModel url={url} wireframe={wireframe} selectedMesh={selectedMesh} onSelectMesh={onSelectMesh} onMeshes={onMeshes} explode={explode} layers={layers} /> : <DemoGeometry explode={explode} layers={layers} wireframe={wireframe} selectedMesh={selectedMesh} onSelectMesh={onSelectMesh} />}
        </Suspense>
        {showGrid && <Grid position={[0, -0.62, 0]} args={[14, 14]} cellSize={0.5} cellThickness={0.5} cellColor="#555A62" sectionSize={2} sectionThickness={0.8} sectionColor="#777D86" fadeDistance={12} infiniteGrid />}
        {bounds && <lineSegments position={[0, 0, 0]}><edgesGeometry args={[new THREE.BoxGeometry(2.6, 1.3, 1.1)]} /><lineBasicMaterial color="#E8FF65" transparent opacity={0.65} /></lineSegments>}
        <CameraRig preset={preset} model={model} />
      </Canvas>
      <div className="pointer-events-none absolute left-3 top-3 flex flex-col gap-1">
        <span className="font-mono text-[9px] uppercase tracking-widest text-[#8B9098]">{hasModel ? model.fileName : 'Procedural demo geometry'}</span>
        {!hasModel && <span className="rounded bg-[#2A2D32]/90 px-2 py-1 text-[9px] text-[#C9CDD3]">Upload a GLB to preview the real model</span>}
        {playing && <span className="w-fit rounded bg-[rgba(232,255,101,.15)] px-2 py-1 font-mono text-[9px] text-[var(--accent)]">PLAYING · {Math.round(explode)}%</span>}
      </div>
      {!compact && <div className="pointer-events-none absolute bottom-3 right-3 flex items-center gap-2 font-mono text-[9px] text-[#7E838B]"><Box size={11} /> drag to rotate · scroll to zoom</div>}
    </div>
  </div>;
}
