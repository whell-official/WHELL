"use client";
import { useEffect, useState } from 'react';
import { useSearchParams } from '@/components/admin/router';
import { ChevronLeft, ChevronRight, Plus, Trash2, GripVertical, Save, Lock, Image as ImageIcon } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { ModelViewer } from '@/components/admin/ModelViewer';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Select, Textarea } from '@/components/admin/ui';
import { getBlob } from '@/lib/admin/assets';
import { uid } from '@/lib/admin/data';
import type { Product } from '@/types/admin';

const icons = ['Layers', 'Footprints', 'Sparkles', 'Shield', 'Wind', 'Timer', 'Compass', 'Zap'];

export default function GalleryManager() {
  const { db, saveProduct } = useAppStore();
  const [params, setParams] = useSearchParams();
  const [productId, setProductId] = useState(params.get('product') || db.products[0]?.id || '');
  const [product, setProduct] = useState<Product | null>(null);
  const [slide, setSlide] = useState(0);
  const [explode, setExplode] = useState(100);

  useEffect(() => {
    const p = db.products.find(x => x.id === productId); if (!p) return;
    let cancelled = false; const model = { ...p.model };
    (async () => { if (model.assetId && !model.url) { const blob = await getBlob(model.assetId); if (blob && !cancelled) model.url = URL.createObjectURL(blob); } if (!cancelled) setProduct({ ...p, model }); })();
    return () => { cancelled = true; };
  }, [productId, db.products]);
  if (!product) return <EmptyState title="No products available" description="Create a product first." />;
  const patch = (p: Partial<Product>) => setProduct({ ...product, ...p });
  const slides = [
    { title: 'Interactive 3D shoe', subtitle: 'Required · slide 1', locked: true },
    { title: 'Individual shoe layers', subtitle: 'Required · slide 2', locked: true },
    { title: 'Features & short descriptions', subtitle: 'Required · slide 3', locked: true },
    { title: 'On-foot experience', subtitle: 'Optional · additional', locked: false },
  ];
  const save = () => { saveProduct(product, 'Gallery content saved'); };

  return <div className="animate-in">
    <PageHeader eyebrow="Creative studio / product gallery" title="Gallery manager" description="The first three slides are mandatory and always remain in this exact order." actions={<>
      <Select value={productId} onValueChange={v => { setParams({ product: v }); setProductId(v); setSlide(0); }} options={db.products.map(p => ({ value: p.id, label: p.name }))} className="w-[240px]" />
      <Button variant="primary" onClick={save}><Save size={14} /> Save gallery</Button>
    </>} />
    <div className="grid gap-5 xl:grid-cols-[330px_minmax(0,1fr)]">
      <Card className="overflow-hidden"><CardHeader title="Gallery slides" subtitle="Fixed storefront order" /><div className="divide-y divide-[var(--border)]">{slides.map((s, i) => <button key={s.title} onClick={() => setSlide(i)} className={`flex w-full items-center gap-3 px-4 py-3 text-left transition ${slide === i ? 'bg-[rgba(232,255,101,.05)]' : 'hover:bg-[var(--surface-2)]'}`}><span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-[var(--border)] font-mono text-[10px]">{i + 1}</span><span className="min-w-0 flex-1"><span className="block text-xs font-medium">{s.title}</span><span className="block text-[10px] text-[var(--faint)]">{s.subtitle}</span></span>{s.locked ? <Lock size={12} className="text-[var(--faint)]" /> : <Badge tone="info">Optional</Badge>}</button>)}</div></Card>
      <div className="space-y-5">
        <Card><CardHeader title={`Slide ${slide + 1} · ${slides[slide].title}`} subtitle="Configuration" /><div className="p-5">
          {slide === 0 && <div className="grid gap-4 md:grid-cols-2"><Field label="Assigned GLB"><Input value={product.model.fileName || 'None assigned'} disabled /></Field><Field label="Poster image"><div className="flex gap-2">{product.model.poster ? <img src={product.model.poster} className="h-9 w-9 rounded object-cover" alt="" /> : <span className="flex h-9 w-9 items-center justify-center rounded border border-[var(--border)] text-[var(--faint)]"><ImageIcon size={14} /></span>}<Input value={product.model.poster ? 'Poster set' : 'No poster'} disabled /></div></Field><Field label="Camera FOV"><Input type="number" value={product.model.camera.fov} onChange={e => patch({ model: { ...product.model, camera: { ...product.model.camera, fov: Number(e.target.value) } } })} /></Field><Field label="Auto-rotation"><Select value={String(product.model.autoRotate)} onValueChange={v => patch({ model: { ...product.model, autoRotate: Number(v) } })} options={[{ value: '0', label: 'Off' }, { value: '0.4', label: 'Slow' }, { value: '1', label: 'Normal' }]} /></Field><Field label="Fallback photographs" className="md:col-span-2"><Textarea value={product.images.join('\n')} onChange={e => patch({ images: e.target.value.split('\n').filter(Boolean) })} /></Field></div>}
          {slide === 1 && <div className="space-y-3"><p className="text-xs text-[var(--muted)]">Slide 2 uses the layer mappings configured in the exploded layer editor. {product.layers.length} layer(s) mapped.</p>{product.layers.map((l, i) => <div key={l.id} className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3"><GripVertical size={13} className="text-[var(--faint)]" /><span className="font-mono text-[10px] text-[var(--faint)]">{i + 1}</span><div className="min-w-0 flex-1"><p className="text-xs font-medium">{l.displayName}</p><p className="truncate text-[11px] text-[var(--muted)]">{l.description}</p></div><Badge tone={l.visible ? 'success' : 'neutral'}>{l.visible ? 'Visible' : 'Hidden'}</Badge></div>)}<div className="flex items-center gap-3"><span className="text-xs text-[var(--muted)]">Preview explode</span><input type="range" min={0} max={100} value={explode} onChange={e => setExplode(Number(e.target.value))} className="flex-1" /><span className="font-mono text-xs">{explode}%</span></div></div>}
          {slide === 2 && <div className="space-y-3"><div className="flex items-center justify-between"><p className="text-xs text-[var(--muted)]">Feature cards appear on mandatory slide 3.</p><Button size="sm" onClick={() => patch({ features: [...product.features, { id: uid('feat'), icon: 'Sparkles', title: 'New feature', description: 'One-line description.' }] })}><Plus size={13} /> Add feature</Button></div>{product.features.map((f, i) => <div key={f.id} className="grid gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 md:grid-cols-[40px_1fr_1fr_32px]"><Select value={f.icon} onValueChange={v => patch({ features: product.features.map(x => x.id === f.id ? { ...x, icon: v } : x) })} options={icons.map(v => ({ value: v, label: v }))} /><Input className="h-9" value={f.title} onChange={e => patch({ features: product.features.map(x => x.id === f.id ? { ...x, title: e.target.value } : x) })} /><Input className="h-9" value={f.description} onChange={e => patch({ features: product.features.map(x => x.id === f.id ? { ...x, description: e.target.value } : x) })} /><Button size="icon" variant="ghost" onClick={() => patch({ features: product.features.filter(x => x.id !== f.id) })}><Trash2 size={13} /></Button><span className="font-mono text-[9px] text-[var(--faint)] md:col-span-4">Position {i + 1} · reorder by editing saved list</span></div>)}</div>}
          {slide === 3 && <div className="space-y-3"><p className="text-xs text-[var(--muted)]">Authentic on-foot photos or compatible avatar assets. This experience sits after the three mandatory slides and does not change their order.</p><Field label="On-foot image URLs (one per line)"><Textarea value={product.onFootImages.join('\n')} onChange={e => patch({ onFootImages: e.target.value.split('\n').filter(Boolean) })} /></Field><div className="flex flex-wrap gap-3">{product.onFootImages.map((img, i) => <img key={i} src={img} alt="" className="h-24 w-20 rounded-lg border border-[var(--border)] object-cover" />)}</div></div>}
        </div></Card>
        <Card className="overflow-hidden"><CardHeader title="Live customer-side preview" subtitle={`${product.name} · slide ${slide + 1} of ${slides.length}`} /><div className="relative bg-[#141618] p-4">
          <div className="mb-3 flex items-center justify-between font-mono text-[10px] text-[#8B9098]"><span>WHELL / {product.slug}</span><span>{slide + 1} / {slides.length}</span></div>
          <div className="relative min-h-[320px] overflow-hidden rounded-xl border border-[#2C3036] bg-[#1A1D21]">
            {slide === 0 && <ModelViewer model={product.model} height={300} compact />}
            {slide === 1 && product.model.status !== 'NONE' && <ModelViewer model={product.model} layers={product.layers} explode={explode} height={300} compact />}
            {slide === 1 && product.model.status === 'NONE' && <div className="flex h-[300px] items-center justify-center text-xs text-[#8B9098]">Upload a GLB and map meshes to see the real layer preview.</div>}
            {slide === 2 && <div className="grid gap-3 p-5 sm:grid-cols-3">{product.features.map(f => <div key={f.id} className="rounded-lg border border-[#33373D] bg-[#22252A] p-4"><div className="mb-3 flex h-8 w-8 items-center justify-center rounded bg-[var(--accent)] font-mono text-[10px] text-[#101113]">{f.icon.slice(0, 2)}</div><p className="text-sm font-semibold text-[#F8F8F4]">{f.title}</p><p className="mt-1 text-[11px] text-[#A1A1AA]">{f.description}</p></div>)}</div>}
            {slide === 3 && (product.onFootImages.length ? <div className="flex gap-3 overflow-auto p-4">{product.onFootImages.map((img, i) => <img key={i} src={img} className="h-64 rounded-lg object-cover" alt="" />)}</div> : <div className="flex h-[300px] items-center justify-center text-xs text-[#8B9098]">No on-foot media added.</div>)}
            <button onClick={() => setSlide(Math.max(0, slide - 1))} className="absolute left-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#3A3E44] bg-[#22252A]/90 text-[#F8F8F4] disabled:opacity-30" disabled={slide === 0}><ChevronLeft size={15} /></button>
            <button onClick={() => setSlide(Math.min(slides.length - 1, slide + 1))} className="absolute right-3 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full border border-[#3A3E44] bg-[#22252A]/90 text-[#F8F8F4] disabled:opacity-30" disabled={slide === slides.length - 1}><ChevronRight size={15} /></button>
          </div>
          <div className="mt-3 flex justify-center gap-1.5">{slides.map((_, i) => <button key={i} onClick={() => setSlide(i)} className={`h-1.5 rounded-full transition-all ${i === slide ? 'w-6 bg-[var(--accent)]' : 'w-1.5 bg-[#4A4E55]'}`} />)}</div>
        </div></Card>
      </div>
    </div>
  </div>;
}
