"use client";
import { useEffect, useState } from 'react';
import { useSearchParams } from '@/components/admin/router';
import { Play, Pause, RotateCcw, Save, GripVertical, CheckCircle2, AlertTriangle, ChevronRight } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { ModelViewer } from '@/components/admin/ModelViewer';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Select, Switch, Textarea, Tip } from '@/components/admin/ui';
import { getBlob } from '@/lib/admin/assets';
import { uid } from '@/lib/admin/data';
import type { Product, ProductLayer } from '@/types/admin';

export default function LayerEditor() {
  const { db, saveProduct } = useAppStore();
  const [params, setParams] = useSearchParams();
  const [productId, setProductId] = useState(params.get('product') || db.products[0]?.id || '');
  const [product, setProduct] = useState<Product | null>(null);
  const [explode, setExplode] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [selected, setSelected] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    const p = db.products.find(x => x.id === productId); if (!p) return;
    let cancelled = false;
    const model = { ...p.model };
    (async () => { if (model.assetId && !model.url) { const blob = await getBlob(model.assetId); if (blob && !cancelled) model.url = URL.createObjectURL(blob); } if (!cancelled) setProduct({ ...p, model }); })();
    return () => { cancelled = true; };
  }, [productId, db.products]);

  useEffect(() => {
    if (!playing) return;
    let raf = 0; const start = performance.now(); const from = explode;
    const tick = (t: number) => {
      const progress = Math.min(1, (t - start) / 1600);
      const eased = 1 - Math.pow(1 - progress, 3);
      setExplode(from + (100 - from) * eased);
      if (progress < 1) raf = requestAnimationFrame(tick); else setPlaying(false);
    };
    raf = requestAnimationFrame(tick); return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing]);

  const meshNames = product?.model.meshes.map(m => m.name) || [];
  const configureFromMeshes = () => {
    if (!product) return;
    const layers: ProductLayer[] = product.model.meshes.map((m, i) => ({
      id: uid('layer'), meshName: m.name, displayName: m.displayName || m.name,
      description: `${m.displayName || m.name} component of the shoe construction.`,
      order: i, direction: i % 2 ? 'y' : 'z', offset: 0.8 + i * 0.12, duration: 700, delay: i * 80,
      highlight: '#E8FF65', visible: m.visible,
    }));
    setProduct({ ...product, layers });
  };
  const patchLayer = (id: string, patch: Partial<ProductLayer>) => product && setProduct({ ...product, layers: product.layers.map(l => l.id === id ? { ...l, ...patch } : l) });
  const reorder = (from: number, to: number) => {
    if (!product) return;
    const layers = [...product.layers]; const [moved] = layers.splice(from, 1); layers.splice(to, 0, moved);
    setProduct({ ...product, layers: layers.map((l, i) => ({ ...l, order: i })) }); setDragIndex(null);
  };
  const unmapped = meshNames.filter(n => !product?.layers.some(l => l.meshName === n));
  const invalid = product?.layers.filter(l => !l.displayName.trim() || !meshNames.includes(l.meshName)) || [];
  const singleMesh = meshNames.length === 1;

  const saveLayers = () => { if (!product) return; saveProduct(product, `Layer mapping saved (${product.layers.length} layers)`); setSaved(true); setTimeout(() => setSaved(false), 2200); };

  if (!product) return <EmptyState title="No products available" description="Create a product first." />;
  return <div className="animate-in">
    <PageHeader eyebrow="Creative studio / gallery slide 2" title="Exploded shoe layer editor" description="Map the actual meshes in a GLB model to the storefront layer animation. No internal parts are invented." actions={<>
      <Select value={productId} onValueChange={v => { setParams({ product: v }); setProductId(v); setSelected(''); }} options={db.products.map(p => ({ value: p.id, label: p.name }))} className="w-[240px]" />
      <Button onClick={configureFromMeshes} disabled={!meshNames.length}>Auto-map detected meshes</Button>
      <Button variant="primary" onClick={saveLayers}><Save size={14} /> {saved ? 'Saved' : 'Publish layers'}</Button>
    </>} />
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
      <div className="space-y-4">
        <ModelViewer model={product.model} layers={product.layers} explode={explode} playing={playing} selectedMesh={selected} onSelectMesh={setSelected} height={420} wireframe bounds={false} />
        <Card className="p-5"><div className="mb-3 flex items-center justify-between"><span className="text-xs font-medium">Explode timeline</span><span className="font-mono text-xs text-[var(--accent)]">{Math.round(explode)}%</span></div>
          <input type="range" min={0} max={100} value={explode} onChange={e => setExplode(Number(e.target.value))} className="w-full" />
          <div className="mt-3 flex flex-wrap items-center gap-2"><Button size="sm" variant="primary" onClick={() => { if (playing) setPlaying(false); else { setExplode(0); setPlaying(true); } }}>{playing ? <Pause size={13} /> : <Play size={13} />}{playing ? 'Pause' : 'Play animation'}</Button><Button size="sm" onClick={() => { setPlaying(false); setExplode(0); }}><RotateCcw size={13} /> Reassemble</Button><Button size="sm" onClick={() => setExplode(100)}>Full explode</Button><span className="ml-auto font-mono text-[10px] text-[var(--faint)]">Slide 2 preview · fixed gallery order</span></div>
          <div className="mt-4 flex h-8 items-end gap-1">{product.layers.map((l, i) => <div key={l.id} className="group relative flex-1" style={{ height: `${40 + Math.min(l.duration / 20, 60)}%` }}><div className="h-full rounded-t bg-[var(--accent)] opacity-40 transition group-hover:opacity-80" style={{ marginLeft: `${Math.min(l.delay / 20, 40)}%` }} /><Tip label={`${l.displayName} · ${l.duration}ms · +${l.delay}ms`}><div className="absolute inset-0" /></Tip><span className="sr-only">{i}</span></div>)}</div>
        </Card>
        <Card><CardHeader title="Validation" subtitle="Required before publishing the layer experience" /><div className="space-y-2 p-4">
          {!meshNames.length && <p className="flex gap-2 rounded-lg border border-[rgba(245,158,11,.25)] bg-[rgba(245,158,11,.07)] p-3 text-[11px] text-[#F59E0B]"><AlertTriangle size={14} className="shrink-0" />No GLB meshes detected. Upload a model in the 3D Studio with separately modelled components.</p>}
          {singleMesh && <p className="flex gap-2 rounded-lg border border-[rgba(245,158,11,.25)] bg-[rgba(245,158,11,.07)] p-3 text-[11px] text-[#F59E0B]"><AlertTriangle size={14} className="shrink-0" />This model contains one combined mesh. An exploded shoe requires separate meshes; the preview above is procedural demo geometry, not a real component breakdown.</p>}
          {!!unmapped.length && <p className="flex gap-2 rounded-lg border border-[var(--border)] p-3 text-[11px] text-[var(--muted)]"><AlertTriangle size={14} className="shrink-0" />Unmapped meshes: {unmapped.join(', ')}</p>}
          {!!invalid.length && <p className="flex gap-2 rounded-lg border border-[rgba(239,68,68,.25)] p-3 text-[11px] text-[#EF4444]"><AlertTriangle size={14} className="shrink-0" />{invalid.length} layer(s) have invalid mesh mappings.</p>}
          {meshNames.length > 1 && !unmapped.length && !invalid.length && <p className="flex gap-2 rounded-lg border border-[rgba(34,197,94,.25)] bg-[rgba(34,197,94,.07)] p-3 text-[11px] text-[#22C55E]"><CheckCircle2 size={14} />All {meshNames.length} detected meshes are mapped with valid names.</p>}
        </div></Card>
      </div>
      <div className="space-y-4">
        <Card><CardHeader title="Layer order" subtitle={`${product.layers.length} configured layers`} action={<Badge tone={meshNames.length > 1 ? 'success' : 'warning'}>{meshNames.length} meshes</Badge>} />
          <div className="space-y-2 p-3">{product.layers.length ? [...product.layers].sort((a, b) => a.order - b.order).map((l, index) => <div key={l.id} draggable onDragStart={() => setDragIndex(index)} onDragOver={e => e.preventDefault()} onDrop={() => dragIndex !== null && reorder(dragIndex, index)} className={`rounded-lg border p-3 transition ${selected === l.meshName ? 'border-[var(--accent)] bg-[rgba(232,255,101,.04)]' : 'border-[var(--border)] bg-[var(--surface-2)]'}`}>
            <div className="flex items-center gap-2"><GripVertical size={14} className="cursor-grab text-[var(--faint)]" /><button onClick={() => setSelected(l.meshName)} className="min-w-0 flex-1 truncate text-left text-xs font-medium">{l.displayName}</button><Switch checked={l.visible} onCheckedChange={v => patchLayer(l.id, { visible: v })} /></div>
            <p className="mt-1 truncate font-mono text-[9px] text-[var(--faint)]">mesh: {l.meshName}</p>
            {selected === l.meshName && <div className="mt-3 space-y-3 border-t border-[var(--border)] pt-3"><Field label="Display name"><Input className="h-8 text-xs" value={l.displayName} onChange={e => patchLayer(l.id, { displayName: e.target.value })} /></Field><Field label="Description"><Textarea className="min-h-[60px] text-xs" value={l.description} onChange={e => patchLayer(l.id, { description: e.target.value })} /></Field><div className="grid grid-cols-2 gap-2"><Field label="Direction"><Select value={l.direction} onValueChange={v => patchLayer(l.id, { direction: v as ProductLayer['direction'] })} options={['x', 'y', 'z'].map(v => ({ value: v, label: v.toUpperCase() }))} /></Field><Field label="Offset"><Input type="number" step="0.1" className="h-9" value={l.offset} onChange={e => patchLayer(l.id, { offset: Number(e.target.value) })} /></Field><Field label="Duration (ms)"><Input type="number" className="h-9" value={l.duration} onChange={e => patchLayer(l.id, { duration: Number(e.target.value) })} /></Field><Field label="Delay (ms)"><Input type="number" className="h-9" value={l.delay} onChange={e => patchLayer(l.id, { delay: Number(e.target.value) })} /></Field></div><Field label="Highlight colour"><div className="flex gap-2"><input type="color" value={l.highlight} onChange={e => patchLayer(l.id, { highlight: e.target.value })} className="h-9 w-12" /><Input className="h-9" value={l.highlight} onChange={e => patchLayer(l.id, { highlight: e.target.value })} /></div></Field><Button size="sm" variant="ghost" onClick={() => setProduct({ ...product, layers: product.layers.filter(x => x.id !== l.id) })}>Remove mapping</Button></div>}
            <div className="mt-2 flex items-center gap-1 text-[9px] text-[var(--faint)]">{l.direction.toUpperCase()} +{l.offset} <ChevronRight size={9} /> {l.duration}ms</div>
          </div>) : <EmptyState title="No layers configured" description="Auto-map the meshes detected in your GLB model." />}</div></Card>
      </div>
    </div>
  </div>;
}
