"use client";
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from '@/components/admin/router';
import { Upload, CheckCircle2, AlertTriangle, Eye, EyeOff, Focus, Save, RotateCcw, Image as ImageIcon, FileBox } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { ModelViewer } from '@/components/admin/ModelViewer';
import { Badge, Button, Card, CardHeader, EmptyState, Field, Input, PageHeader, Select, TabContent, TabList, Tabs, Tip } from '@/components/admin/ui';
import { getBlob, putBlob, validateModelFile } from '@/lib/admin/assets';
import { fmtDateTime, uid } from '@/lib/admin/data';
import {
  associateMediaWithProduct,
  uploadMediaToR2,
  type UploadedMediaAsset,
} from '@/lib/storage/admin-upload';
import type { Model3D, MeshInfo, Product } from '@/types/admin';

interface RemoteProductSummary {
  id: string;
  name: string;
  slug: string;
  model_url?: string | null;
}

export default function Studio3D() {
  const { db, saveProduct, addMedia, logAudit } = useAppStore();
  const [params, setParams] = useSearchParams();
  const [productId, setProductId] = useState(params.get('product') || db.products[0]?.id || '');
  const [product, setProduct] = useState<Product | null>(null);
  const [wireframe, setWireframe] = useState(false);
  const [bounds, setBounds] = useState(false);
  const [selected, setSelected] = useState('');
  const [validation, setValidation] = useState<{ errors: string[]; warnings: string[]; ok: boolean } | null>(null);
  const [uploading, setUploading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [remoteProducts, setRemoteProducts] = useState<RemoteProductSummary[]>([]);
  const [r2Asset, setR2Asset] = useState<UploadedMediaAsset | null>(null);
  const [r2Status, setR2Status] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [tab, setTab] = useState('scene');
  const modelInput = useRef<HTMLInputElement>(null);
  const posterInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [prodRes, mediaRes] = await Promise.all([
          fetch('/api/admin/products', { cache: 'no-store' }),
          fetch('/api/admin/media?kind=glb&limit=50', { cache: 'no-store' }),
        ]);
        const prodData = await prodRes.json().catch(() => null);
        const mediaData = await mediaRes.json().catch(() => null);
        if (!cancelled && prodRes.ok && prodData?.ok && Array.isArray(prodData.items)) {
          setRemoteProducts(prodData.items);
          if (prodData.items.length && !prodData.items.some((x: RemoteProductSummary) => x.id === productId)) {
            setProductId(prodData.items[0].id);
          }
        }
        if (!cancelled && mediaRes.ok && mediaData?.ok && Array.isArray(mediaData.items)) {
          const match = (mediaData.items as UploadedMediaAsset[]).find(
            (m) => m.product_id === productId && m.status === 'active'
          );
          setR2Asset(match ?? null);
        }
      } catch {
        // Fallback to local store when API is unavailable.
      }
    })();
    return () => { cancelled = true; };
  }, [productId]);

  useEffect(() => {
    const p = db.products.find(x => x.id === productId) ?? db.products[0];
    if (!p) return;
    let cancelled = false;
    const model = { ...p.model, meshes: [...p.model.meshes] };
    (async () => {
      const assetId = (model as Model3D & { assetId?: string }).assetId;
      if (assetId && !model.url) {
        const blob = await getBlob(assetId);
        if (blob && !cancelled) model.url = URL.createObjectURL(blob);
      }
      if (!cancelled) setProduct({ ...p, model });
    })();
    return () => { cancelled = true; };
  }, [productId, db.products]);

  const patchModel = (patch: Partial<Model3D>) => setProduct(p => p ? { ...p, model: { ...p.model, ...patch } } : p);
  const patchMesh = (name: string, patch: Partial<MeshInfo>) => patchModel({ meshes: product!.model.meshes.map(m => m.name === name ? { ...m, ...patch } : m) });

  const uploadModel = async (file: File) => {
    setUploading(true);
    setValidation(null);
    setR2Status(null);
    const result = await validateModelFile(file);
    setValidation(result);
    if (result.ok && product) {
      const uploadRes = await uploadMediaToR2({
        file,
        mime: 'model/gltf-binary',
        scope: 'products/models',
        productId,
      });

      if (!uploadRes.ok) {
        if (uploadRes.code === 'STORAGE_NOT_CONFIGURED') {
          const assetId = uid('asset');
          await putBlob(assetId, file);
          const version = (product.model.version || 1) + 1;
          patchModel({
            status: 'VALIDATED', fileName: file.name, fileSize: file.size, meshCount: result.meshes.length, triangleCount: result.triangleCount,
            meshes: result.meshes, url: URL.createObjectURL(file), assetId, version, updatedAt: new Date().toISOString(),
            versions: [{ version, fileName: file.name, size: file.size, at: new Date().toISOString(), assetId }, ...(product.model.versions || [])],
          });
          setR2Status({ kind: 'error', text: 'R2 storage is not configured locally; saved preview to browser storage only.' });
        } else {
          setR2Status({ kind: 'error', text: uploadRes.error });
        }
        setUploading(false);
        return;
      }

      setR2Asset(uploadRes.asset);
      const version = (product.model.version || 1) + 1;
      patchModel({
        status: 'VALIDATED',
        fileName: file.name,
        fileSize: file.size,
        meshCount: result.meshes.length,
        triangleCount: result.triangleCount,
        meshes: result.meshes,
        url: URL.createObjectURL(file),
        version,
        updatedAt: new Date().toISOString(),
        versions: [{ version, fileName: file.name, size: file.size, at: new Date().toISOString(), assetId: uploadRes.asset.id }, ...(product.model.versions || [])],
      });
      setR2Status({
        kind: 'success',
        text: `Uploaded "${uploadRes.asset.name}" to R2 and confirmed in Supabase (private until published).`,
      });
      logAudit('MODEL_UPLOADED', product.id, product.model.fileName, uploadRes.asset.object_key);
    }
    setUploading(false);
  };

  const togglePublishModel = async () => {
    if (!r2Asset || publishing) return;
    setPublishing(true);
    setR2Status(null);
    const nextPublic = !r2Asset.is_public;
    const res = await associateMediaWithProduct({
      mediaId: r2Asset.id,
      productId,
      isPublic: nextPublic,
    });
    setPublishing(false);
    if (!res.ok) {
      setR2Status({ kind: 'error', text: res.error });
      return;
    }
    setR2Asset(res.asset);
    setR2Status({
      kind: 'success',
      text: nextPublic
        ? `Published "${res.asset.name}" to storefront product "${productId}".`
        : `Unpublished "${res.asset.name}" (now private).`,
    });
  };
  const uploadPoster = async (file: File) => {
    const reader = new FileReader();
    reader.onload = () => patchModel({ poster: reader.result as string });
    reader.readAsDataURL(file);
  };

  const save = () => {
    if (!product) return;
    const copy = JSON.parse(JSON.stringify(product));
    delete (copy.model as Model3D & { url?: string }).url;
    saveProduct(copy, '3D viewer settings saved');
  };
  const loadDemoMeshes = () => {
    const demo = ['Outsole', 'Midsole', 'Upper', 'Heel counter', 'Tongue', 'Laces', 'Lining', 'Insole'].map(name => ({ name, displayName: name, vertices: 24, triangles: 12, materials: 1, visible: true }));
    patchModel({ meshes: demo, meshCount: demo.length, status: 'VALIDATED', fileName: 'procedural-demo-scene', triangleCount: 96 });
  };

  if (!product) return <EmptyState title="No products available" description="Create a product before configuring a 3D model." />;
  const model = product.model;
  const productOptions = remoteProducts.length
    ? remoteProducts.map(p => ({ value: p.id, label: p.name }))
    : db.products.map(p => ({ value: p.id, label: p.name }));

  return <div className="animate-in">
    <PageHeader eyebrow="Creative studio / 3D" title="3D model studio" description="Upload and validate genuine GLB assets, inspect real mesh names, and save viewer configuration per product." actions={<>
      <Select value={productId} onValueChange={v => { setParams({ product: v }); setProductId(v); setSelected(''); setR2Status(null); }} options={productOptions} className="w-[240px]" />
      <Button onClick={() => modelInput.current?.click()} disabled={uploading}><Upload size={14} /> {uploading ? 'Uploading to R2…' : 'Upload GLB'}</Button>
      <input ref={modelInput} type="file" accept=".glb,model/gltf-binary" className="hidden" onChange={e => e.target.files?.[0] && uploadModel(e.target.files[0])} />
      {r2Asset && <Button variant={r2Asset.is_public ? 'secondary' : 'lime'} onClick={() => void togglePublishModel()} disabled={publishing}>{publishing ? 'Updating…' : r2Asset.is_public ? 'Unpublish 3D model' : 'Publish to storefront'}</Button>}
      <Button variant="primary" onClick={save}><Save size={14} /> Save settings</Button>
    </>} />
    {r2Status && <div role="status" className={`mb-4 rounded-lg border px-4 py-3 text-xs ${r2Status.kind === 'error' ? 'border-[rgba(239,68,68,.35)] bg-[rgba(239,68,68,.08)] text-[#EF4444]' : 'border-[rgba(34,197,94,.35)] bg-[rgba(34,197,94,.08)] text-[#22C55E]'}`}>{r2Status.text}</div>}
    <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <div className="space-y-4">
        <ModelViewer model={model} wireframe={wireframe} grid bounds={bounds} selectedMesh={selected} onSelectMesh={setSelected} onMeshes={() => {}} height={420} />
        <div className="flex flex-wrap items-center gap-2"><Tip label="Wireframe"><Button size="sm" variant={wireframe ? 'lime' : 'secondary'} onClick={() => setWireframe(!wireframe)}>Wireframe</Button></Tip><Button size="sm" variant={bounds ? 'lime' : 'secondary'} onClick={() => setBounds(!bounds)}>Bounding box</Button><Button size="sm" onClick={() => { setSelected(''); setWireframe(false); setBounds(false); }}><RotateCcw size={13} /> Reset view</Button><Button size="sm" onClick={() => posterInput.current?.click()}><ImageIcon size={13} /> Poster</Button><input ref={posterInput} type="file" accept="image/*" className="hidden" onChange={e => e.target.files?.[0] && uploadPoster(e.target.files[0])} />{model.poster && <img src={model.poster} alt="Poster" className="h-8 w-8 rounded object-cover" />}</div>
        <Card><CardHeader title="Asset validation" subtitle="Files are checked before assignment" /><div className="p-5">
          <div className="grid gap-3 sm:grid-cols-4">{[
            ['Format', model.fileName ? 'GLB v2' : 'Not uploaded'], ['Mesh count', String(model.meshCount)], ['Triangles', model.triangleCount.toLocaleString()], ['Version', `v${model.version}`],
          ].map(([k, v]) => <div key={k} className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3"><p className="font-mono text-[9px] uppercase tracking-wider text-[var(--faint)]">{k}</p><p className="mt-1 truncate font-mono text-xs">{v}</p></div>)}</div>
          {validation && <div className="mt-4 space-y-2">{validation.errors.map(e => <p key={e} className="flex gap-2 rounded-lg border border-[rgba(239,68,68,.25)] bg-[rgba(239,68,68,.07)] p-2.5 text-[11px] text-[#EF4444]"><AlertTriangle size={13} className="shrink-0" />{e}</p>)}{validation.warnings.map(w => <p key={w} className="flex gap-2 rounded-lg border border-[rgba(245,158,11,.25)] bg-[rgba(245,158,11,.07)] p-2.5 text-[11px] text-[#F59E0B]"><AlertTriangle size={13} className="shrink-0" />{w}</p>)}{validation.ok && <p className="flex gap-2 rounded-lg border border-[rgba(34,197,94,.25)] bg-[rgba(34,197,94,.07)] p-2.5 text-[11px] text-[#22C55E]"><CheckCircle2 size={13} /> Model validated and assigned to {product.name}.</p>}</div>}
          {!model.meshes.length && <div className="mt-4 rounded-lg border border-dashed border-[var(--border)] p-4 text-center"><p className="text-xs text-[var(--muted)]">No mesh data detected. You can load the procedural demo scene to explore the inspector; it is not the original shoe asset.</p><Button size="sm" className="mt-3" onClick={loadDemoMeshes}><FileBox size={13} /> Load procedural demo meshes</Button></div>}
          {!!model.versions?.length && <div className="mt-4"><p className="mb-2 font-mono text-[10px] uppercase tracking-wider text-[var(--faint)]">Model versions</p>{model.versions.map(v => <div key={v.version} className="flex items-center justify-between border-t border-[var(--border)] py-2 text-[11px]"><span className="font-mono">v{v.version} · {v.fileName}</span><span className="text-[var(--faint)]">{fmtDateTime(v.at)}</span></div>)}</div>}
        </div></Card>
      </div>
      <div className="space-y-4">
        <Card><CardHeader title="Mesh inspector" subtitle={`${model.meshes.length} detected meshes`} /><div className="p-3">{model.meshes.length ? model.meshes.map(m => <div key={m.name} className={`mb-1 rounded-lg border p-2.5 ${selected === m.name ? 'border-[var(--accent)] bg-[rgba(232,255,101,.05)]' : 'border-transparent hover:bg-[var(--surface-2)]'}`}>
          <div className="flex items-center gap-2"><button onClick={() => setSelected(m.name)} className="min-w-0 flex-1 truncate text-left text-xs font-medium"><Focus size={12} className="mr-1 inline" />{m.displayName}</button><Tip label={m.visible ? 'Hide mesh' : 'Show mesh'}><button onClick={() => patchMesh(m.name, { visible: !m.visible })} className="text-[var(--muted)]">{m.visible ? <Eye size={13} /> : <EyeOff size={13} />}</button></Tip></div>
          <p className="mt-1 truncate font-mono text-[9px] text-[var(--faint)]">{m.name} · {m.triangles} tris · {m.materials} mat</p>
          {selected === m.name && <div className="mt-2 space-y-2 border-t border-[var(--border)] pt-2"><Field label="Display name"><Input className="h-8 text-xs" value={m.displayName} onChange={e => patchMesh(m.name, { displayName: e.target.value })} /></Field><div className="flex gap-2"><Badge>{m.vertices} verts</Badge><Badge>{m.materials} material</Badge>{m.parent && <Badge>parent: {m.parent}</Badge>}</div></div>}
        </div>) : <EmptyState icon={<FileBox size={18} />} title="No meshes detected" description="Upload a GLB with separately modelled components." />}</div></Card>
        <Card><Tabs value={tab} onValueChange={setTab}><div className="px-4 pt-3"><TabList items={[{ value: 'scene', label: 'Scene' }, { value: 'camera', label: 'Camera' }, { value: 'lighting', label: 'Lighting' }]} /></div>
          <TabContent value="scene" className="space-y-4 p-5">
            <Field label="Model scale"><Input type="number" step="0.1" value={model.scale} onChange={e => patchModel({ scale: Number(e.target.value) })} /></Field>
            <div className="grid grid-cols-3 gap-2">{(['X', 'Y', 'Z'] as const).map((axis, i) => <Field key={axis} label={`Position ${axis}`}><Input type="number" step="0.1" value={model.position[i]} onChange={e => { const p = [...model.position] as [number, number, number]; p[i] = Number(e.target.value); patchModel({ position: p }); }} /></Field>)}</div>
            <div className="grid grid-cols-3 gap-2">{(['X', 'Y', 'Z'] as const).map((axis, i) => <Field key={axis} label={`Rotate ${axis}`}><Input type="number" step="0.1" value={model.rotation[i]} onChange={e => { const r = [...model.rotation] as [number, number, number]; r[i] = Number(e.target.value); patchModel({ rotation: r }); }} /></Field>)}</div>
            <Field label="Auto-rotation speed"><Input type="number" step="0.1" value={model.autoRotate} onChange={e => patchModel({ autoRotate: Number(e.target.value) })} /></Field>
            <Field label="Viewer background"><div className="flex gap-2"><input type="color" value={model.background} onChange={e => patchModel({ background: e.target.value })} className="h-9 w-12" /><Input value={model.background} onChange={e => patchModel({ background: e.target.value })} /></div></Field>
          </TabContent>
          <TabContent value="camera" className="space-y-4 p-5"><div className="grid grid-cols-3 gap-2">{(['X', 'Y', 'Z'] as const).map((axis, i) => <Field key={axis} label={`Camera ${axis}`}><Input type="number" step="0.1" value={[model.camera.x, model.camera.y, model.camera.z][i]} onChange={e => { const c = { ...model.camera }; if (i === 0) c.x = Number(e.target.value); if (i === 1) c.y = Number(e.target.value); if (i === 2) c.z = Number(e.target.value); patchModel({ camera: c }); }} /></Field>)}</div><Field label="Field of view"><Input type="number" value={model.camera.fov} onChange={e => patchModel({ camera: { ...model.camera, fov: Number(e.target.value) } })} /></Field><div className="grid grid-cols-2 gap-2"><Field label="Min zoom"><Input type="number" value={model.camera.minDistance} onChange={e => patchModel({ camera: { ...model.camera, minDistance: Number(e.target.value) } })} /></Field><Field label="Max zoom"><Input type="number" value={model.camera.maxDistance} onChange={e => patchModel({ camera: { ...model.camera, maxDistance: Number(e.target.value) } })} /></Field></div></TabContent>
          <TabContent value="lighting" className="space-y-4 p-5"><Field label="Ambient intensity"><Input type="number" step="0.1" value={model.ambient} onChange={e => patchModel({ ambient: Number(e.target.value) })} /></Field><Field label="Directional intensity"><Input type="number" step="0.1" value={model.directional} onChange={e => patchModel({ directional: Number(e.target.value) })} /></Field><Field label="Shadow intensity"><Input type="number" step="0.1" value={model.shadow} onChange={e => patchModel({ shadow: Number(e.target.value) })} /></Field><p className="text-[11px] text-[var(--muted)]">Neutral lighting is used by default. Original shoe textures and geometry are never modified.</p></TabContent>
        </Tabs></Card>
      </div>
    </div>
  </div>;
}
