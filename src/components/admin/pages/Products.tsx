"use client";
import { useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useSearchParams } from '@/components/admin/router';
import { useReactTable, getCoreRowModel, getFilteredRowModel, getSortedRowModel, getPaginationRowModel, flexRender, type ColumnDef, type SortingState } from '@tanstack/react-table';
import { Plus, Download, Upload, Archive, Trash2, MoreHorizontal, ChevronLeft, ChevronRight, History, X, Box, Palette, Layers3 } from 'lucide-react';
import Papa from 'papaparse';
import { useAppStore, can } from '@/stores/admin-store';
import type { Product } from '@/types/admin';
import { defaultThemeTokens, downloadText, fmtDateTime, inr, uid } from '@/lib/admin/data';
import { Badge, Button, Card, Checkbox, ConfirmDialog, Dropdown, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, TabContent, TabList, Tabs, Textarea, Toolbar } from '@/components/admin/ui';

const blankProduct = (): Product => ({
  id: uid('prd'), name: '', slug: '', sku: '', collectionId: 'col_fitrat', category: 'Sneakers', tags: [], materials: '', care: '', fit: '', weight: 300,
  price: 0, compareAt: undefined, cost: undefined, taxClass: 'Standard 5% GST', colors: ['Bone'], variants: [], description: '', shortDescription: '', story: '', status: 'DRAFT',
  images: [], model: { status: 'NONE', version: 1, meshCount: 0, triangleCount: 0, meshes: [], camera: { x: 3.4, y: 1.9, z: 4.2, fov: 38, minDistance: 2, maxDistance: 12 }, scale: 1, position: [0, 0, 0], rotation: [0, -0.4, 0], ambient: 0.85, directional: 1.5, autoRotate: 0.4, background: '#191B1F', shadow: 0.5 },
  layers: [], features: [], onFootImages: [], seo: { title: '', description: '' }, versions: [], createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
});

export default function Products() {
  const { db, session, saveProduct, deleteProducts, bulkProducts, saveTheme } = useAppStore();
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('ALL');
  const [collection, setCollection] = useState('ALL');
  const [sorting, setSorting] = useState<SortingState>([]);
  const [rowSelection, setRowSelection] = useState({});
  const [editing, setEditing] = useState<Product | null>(null);
  const [tab, setTab] = useState('basics');
  const [historyOpen, setHistoryOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string[]>([]);
  const [toast, setToast] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const newParam = params.get('new'); const openParam = params.get('open');
    if (newParam && can(session, 'products.create')) { setEditing(blankProduct()); setParams({}, { replace: true }); }
    if (openParam) { const p = db.products.find(x => x.id === openParam); if (p) setEditing(JSON.parse(JSON.stringify(p))); setParams({}, { replace: true }); }
  }, [params.get('new'), params.get('open')]);

  useEffect(() => {
    if (!editing) return;
    const timer = setTimeout(() => localStorage.setItem('whell-product-autosave', JSON.stringify(editing)), 700);
    return () => clearTimeout(timer);
  }, [editing]);

  const flash = (msg: string) => { setToast(msg); setTimeout(() => setToast(''), 2600); };
  const filtered = useMemo(() => db.products.filter(p =>
    (!search || `${p.name} ${p.sku} ${p.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())) &&
    (status === 'ALL' || p.status === status) && (collection === 'ALL' || p.collectionId === collection)
  ), [db.products, search, status, collection]);

  const columns = useMemo<ColumnDef<Product>[]>(() => [
    { id: 'select', header: ({ table }) => <Checkbox checked={table.getIsAllRowsSelected() ? true : table.getIsSomeRowsSelected() ? 'indeterminate' : false} onCheckedChange={v => table.toggleAllRowsSelected(v)} />, cell: ({ row }) => <Checkbox checked={row.getIsSelected()} onCheckedChange={v => row.toggleSelected(v)} />, enableSorting: false },
    { id: 'product', header: 'Product', accessorKey: 'name', cell: ({ row }) => <div className="flex min-w-[230px] items-center gap-3"><img src={row.original.images[0] || '/images/products/fit-rat-01.webp'} alt="" className="h-10 w-10 rounded-md border border-[var(--border)] object-cover" /><div className="min-w-0"><p className="truncate text-xs font-medium">{row.original.name}</p><p className="font-mono text-[10px] text-[var(--faint)]">{row.original.sku} · {row.original.colors[0] || '—'}</p></div></div> },
    { accessorKey: 'collectionId', header: 'Collection', cell: ({ getValue }) => db.collections.find(c => c.id === getValue())?.name || 'Unassigned' },
    { accessorKey: 'price', header: 'Price', cell: ({ row }) => <span className="font-mono text-xs">{inr(row.original.price)}</span> },
    { id: 'stock', header: 'Stock', cell: ({ row }) => { const s = row.original.variants.reduce((a, v) => a + v.stock, 0); return <span className={`font-mono text-xs ${s < 20 ? 'text-[#F59E0B]' : ''}`}>{s}</span>; } },
    { accessorKey: 'status', header: 'Status', cell: ({ getValue }) => <StatusBadge value={String(getValue())} /> },
    { id: 'readiness', header: '3D / Layers / Theme', cell: ({ row }) => <div className="flex gap-1"><Badge tone={row.original.model.status === 'NONE' ? 'neutral' : 'success'}>3D</Badge><Badge tone={row.original.layers.length ? 'success' : 'neutral'}>Layers</Badge><Badge tone={db.themes.find(t => t.productId === row.original.id)?.status === 'PUBLISHED' ? 'success' : 'warning'}>Theme</Badge></div> },
    { accessorKey: 'updatedAt', header: 'Last modified', cell: ({ getValue }) => <span className="text-[11px] text-[var(--muted)]">{fmtDateTime(String(getValue()))}</span> },
    { id: 'actions', header: '', enableSorting: false, cell: ({ row }) => <Dropdown trigger={<Button size="icon" variant="ghost"><MoreHorizontal size={15} /></Button>} items={[
      { label: 'Edit product', onSelect: () => { setEditing(JSON.parse(JSON.stringify(row.original))); setTab('basics'); } },
      { label: 'Duplicate', onSelect: () => { const copy = { ...JSON.parse(JSON.stringify(row.original)), id: uid('prd'), name: row.original.name + ' (copy)', slug: row.original.slug + '-copy', sku: row.original.sku + '-COPY', status: 'DRAFT' as const }; saveProduct(copy, 'Product duplicated'); flash('Product duplicated as draft'); } },
      { label: 'Open 3D studio', onSelect: () => navigate(`/studio/3d?product=${row.original.id}`) },
      { label: 'Open theme studio', onSelect: () => navigate(`/studio/themes?product=${row.original.id}`) },
      { label: 'Archive', onSelect: () => bulkProducts([row.original.id], { status: 'ARCHIVED' }) },
      { label: 'Delete', danger: true, onSelect: () => setConfirmDelete([row.original.id]) },
    ]} /> },
  ], [db.collections, db.themes, navigate, saveProduct, bulkProducts]);

  const table = useReactTable({ data: filtered, columns, state: { sorting, rowSelection }, onSortingChange: setSorting, onRowSelectionChange: setRowSelection, getCoreRowModel: getCoreRowModel(), getFilteredRowModel: getFilteredRowModel(), getSortedRowModel: getSortedRowModel(), getPaginationRowModel: getPaginationRowModel(), initialState: { pagination: { pageSize: 10 } }, getRowId: row => row.id });

  const exportCSV = () => {
    const rows = [['Name', 'SKU', 'Collection', 'Price', 'Status', 'Stock'], ...filtered.map(p => [p.name, p.sku, db.collections.find(c => c.id === p.collectionId)?.name || '', String(p.price), p.status, String(p.variants.reduce((a, v) => a + v.stock, 0))])];
    downloadText('whell-products.csv', Papa.unparse(rows));
  };
  const importCSV = (file: File) => {
    Papa.parse<Record<string, string>>(file, { header: true, complete: result => {
      let count = 0;
      result.data.forEach(row => {
        if (!row.Name) return;
        const p = blankProduct(); p.name = row.Name; p.sku = row.SKU || uid('SKU'); p.price = Number(row.Price || 0); p.slug = row.Name.toLowerCase().replace(/[^a-z0-9]+/g, '-'); p.description = row.Description || '';
        saveProduct(p, 'Imported via CSV'); count++;
      });
      flash(`${count} products imported as drafts`);
    }});
  };
  const selectedIds = Object.keys(rowSelection).filter(k => rowSelection[k as keyof typeof rowSelection]);

  const updateEditing = (patch: Partial<Product>) => setEditing(e => e ? { ...e, ...patch } : e);
  const save = () => {
    if (!editing || !editing.name.trim()) { flash('Product name is required'); return; }
    saveProduct(editing);
    if (!db.themes.some(t => t.productId === editing.id)) saveTheme(editing.id, defaultThemeTokens(), false, 'Default theme created');
    setEditing(null); flash('Product saved with a new version');
  };

  return <div className="animate-in">
    <PageHeader eyebrow="Commerce / Catalog" title="Products" description={`${db.products.length} products · ${db.products.filter(p => p.status === 'PUBLISHED').length} published · variant-level inventory`} actions={<>
      {can(session, 'products.create') && <Button variant="primary" onClick={() => setEditing(blankProduct())}><Plus size={14} /> New product</Button>}
      <Button onClick={() => fileRef.current?.click()}><Upload size={14} /> Import CSV</Button>
      <input ref={fileRef} type="file" accept=".csv" className="hidden" onChange={e => e.target.files?.[0] && importCSV(e.target.files[0])} />
      <Button onClick={exportCSV}><Download size={14} /> Export</Button>
    </>} />
    {selectedIds.length > 0 && <div className="mb-4 flex flex-wrap items-center gap-2 rounded-lg border border-[var(--accent)]/30 bg-[var(--accent)]/5 px-4 py-2.5 text-xs"><span className="font-medium">{selectedIds.length} selected</span><Button size="sm" onClick={() => { bulkProducts(selectedIds, { status: 'PUBLISHED' }); flash(`${selectedIds.length} products published`); }}>Publish</Button><Button size="sm" onClick={() => bulkProducts(selectedIds, { status: 'ARCHIVED' })}><Archive size={13} /> Archive</Button><Button size="sm" variant="danger" onClick={() => setConfirmDelete(selectedIds)}><Trash2 size={13} /> Delete</Button><Button size="sm" variant="ghost" onClick={() => setRowSelection({})}>Clear</Button></div>}
    <Card className="overflow-hidden">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border)] p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search name, SKU, tags…" className="w-full sm:w-72" /><Select value={status} onValueChange={setStatus} options={[{ value: 'ALL', label: 'All statuses' }, { value: 'DRAFT', label: 'Draft' }, { value: 'SCHEDULED', label: 'Scheduled' }, { value: 'PUBLISHED', label: 'Published' }, { value: 'ARCHIVED', label: 'Archived' }]} className="w-[150px]" /><Select value={collection} onValueChange={setCollection} options={[{ value: 'ALL', label: 'All collections' }, ...db.collections.map(c => ({ value: c.id, label: c.name }))]} className="w-[170px]" /><span className="ml-auto font-mono text-[10px] text-[var(--faint)]">{filtered.length} results</span></div>
      <div className="overflow-x-auto"><table className="w-full min-w-[1050px] text-left text-xs"><thead className="border-b border-[var(--border)]">{table.getHeaderGroups().map(hg => <tr key={hg.id}>{hg.headers.map(h => <th key={h.id} className="whitespace-nowrap px-4 py-3 font-mono text-[10px] font-medium uppercase tracking-wider text-[var(--faint)]">{flexRender(h.column.columnDef.header, h.getContext())}</th>)}</tr>)}</thead><tbody>{table.getRowModel().rows.length ? table.getRowModel().rows.map(row => <tr key={row.id} className="border-b border-[var(--border)]/60 transition hover:bg-[var(--surface-2)]">{row.getVisibleCells().map(cell => <td key={cell.id} className="px-4 py-3">{flexRender(cell.column.columnDef.cell, cell.getContext())}</td>)}</tr>) : <tr><td colSpan={columns.length}><EmptyState title="No products found" description="Try adjusting your filters or import a CSV." /></td></tr>}</tbody></table></div>
      <div className="flex items-center justify-between border-t border-[var(--border)] px-4 py-3"><span className="font-mono text-[10px] text-[var(--faint)]">Page {table.getState().pagination.pageIndex + 1} of {table.getPageCount()}</span><Toolbar><Button size="sm" disabled={!table.getCanPreviousPage()} onClick={() => table.previousPage()}><ChevronLeft size={14} /></Button><Button size="sm" disabled={!table.getCanNextPage()} onClick={() => table.nextPage()}><ChevronRight size={14} /></Button></Toolbar></div>
    </Card>

    <Modal open={!!editing} onOpenChange={v => !v && setEditing(null)} title={editing?.versions.length ? 'Edit product' : 'New product'} description={editing?.name || 'Create a product for the WHELL catalog'} width="max-w-4xl" footer={<><Button variant="ghost" onClick={() => setHistoryOpen(true)}><History size={14} /> History</Button><div className="flex-1" /><Button onClick={() => setEditing(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save version</Button></>}>
      {editing && <Tabs value={tab} onValueChange={setTab}>
        <TabList items={[{ value: 'basics', label: 'Basics' }, { value: 'pricing', label: 'Pricing' }, { value: 'variants', label: 'Variants & sizes' }, { value: 'media', label: 'Media' }, { value: 'creative', label: '3D / Theme' }, { value: 'seo', label: 'SEO' }]} />
        <TabContent value="basics" className="grid gap-4 md:grid-cols-2">
          <Field label="Product name"><Input value={editing.name} onChange={e => updateEditing({ name: e.target.value, slug: e.target.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') })} /></Field>
          <Field label="Slug"><Input value={editing.slug} onChange={e => updateEditing({ slug: e.target.value })} /></Field>
          <Field label="SKU"><Input value={editing.sku} onChange={e => updateEditing({ sku: e.target.value })} /></Field>
          <Field label="Collection"><Select value={editing.collectionId} onValueChange={v => updateEditing({ collectionId: v })} options={[{ value: '', label: 'Unassigned' }, ...db.collections.map(c => ({ value: c.id, label: c.name }))]} /></Field>
          <Field label="Category"><Input value={editing.category} onChange={e => updateEditing({ category: e.target.value })} /></Field>
          <Field label="Tags (comma separated)"><Input value={editing.tags.join(', ')} onChange={e => updateEditing({ tags: e.target.value.split(',').map(t => t.trim()).filter(Boolean) })} /></Field>
          <Field label="Materials"><Input value={editing.materials} onChange={e => updateEditing({ materials: e.target.value })} /></Field>
          <Field label="Fit"><Input value={editing.fit} onChange={e => updateEditing({ fit: e.target.value })} /></Field>
          <Field label="Short description" className="md:col-span-2"><Textarea value={editing.shortDescription} onChange={e => updateEditing({ shortDescription: e.target.value })} /></Field>
          <Field label="Product story" className="md:col-span-2"><Textarea value={editing.story} onChange={e => updateEditing({ story: e.target.value })} /></Field>
          <Field label="Publication status" className="md:col-span-2"><Select value={editing.status} onValueChange={v => updateEditing({ status: v as Product['status'] })} options={['DRAFT', 'SCHEDULED', 'PUBLISHED', 'ARCHIVED'].map(v => ({ value: v, label: v }))} /></Field>
        </TabContent>
        <TabContent value="pricing" className="grid gap-4 md:grid-cols-2">
          <Field label="Price (INR)"><Input type="number" value={editing.price} onChange={e => updateEditing({ price: Number(e.target.value) })} /></Field>
          <Field label="Compare-at price"><Input type="number" value={editing.compareAt ?? ''} onChange={e => updateEditing({ compareAt: e.target.value ? Number(e.target.value) : undefined })} /></Field>
          <Field label="Cost price (internal only)"><Input type="number" value={editing.cost ?? ''} onChange={e => updateEditing({ cost: e.target.value ? Number(e.target.value) : undefined })} /></Field>
          <Field label="Tax classification"><Input value={editing.taxClass} onChange={e => updateEditing({ taxClass: e.target.value })} /></Field>
          <Field label="Weight (grams)"><Input type="number" value={editing.weight} onChange={e => updateEditing({ weight: Number(e.target.value) })} /></Field>
          <Field label="Barcode"><Input value={editing.barcode || ''} onChange={e => updateEditing({ barcode: e.target.value })} /></Field>
        </TabContent>
        <TabContent value="variants">
          <div className="mb-3 flex items-center justify-between"><p className="text-xs text-[var(--muted)]">Inventory is tracked per size, colour and SKU.</p><Button size="sm" onClick={() => updateEditing({ variants: [...editing.variants, { id: uid('var'), size: 'UK ' + (6 + editing.variants.length), color: editing.colors[0] || 'Default', sku: `${editing.sku}-${editing.variants.length}`, stock: 0, reserved: 0, incoming: 0, damaged: 0, returned: 0, sold: 0, warehouse: 'WH-01' }] })}><Plus size={13} /> Add variant</Button></div>
          <div className="overflow-x-auto rounded-lg border border-[var(--border)]"><table className="w-full min-w-[620px] text-xs"><thead className="bg-[var(--surface-2)] text-[10px] uppercase text-[var(--faint)]"><tr>{['Size', 'Color', 'SKU', 'Available', 'Reserved', 'Incoming', ''].map(h => <th key={h} className="px-3 py-2 text-left font-medium">{h}</th>)}</tr></thead><tbody>{editing.variants.map((v, i) => <tr key={v.id} className="border-t border-[var(--border)]"><td className="px-3 py-2"><Input className="h-8 w-20" value={v.size} onChange={e => { const vs = [...editing.variants]; vs[i] = { ...v, size: e.target.value }; updateEditing({ variants: vs }); }} /></td><td className="px-3 py-2"><Input className="h-8 w-24" value={v.color} onChange={e => { const vs = [...editing.variants]; vs[i] = { ...v, color: e.target.value }; updateEditing({ variants: vs }); }} /></td><td className="px-3 py-2 font-mono text-[10px]">{v.sku}</td><td className="px-3 py-2"><Input type="number" className="h-8 w-20" value={v.stock} onChange={e => { const vs = [...editing.variants]; vs[i] = { ...v, stock: Number(e.target.value) }; updateEditing({ variants: vs }); }} /></td><td className="px-3 py-2 font-mono">{v.reserved}</td><td className="px-3 py-2 font-mono">{v.incoming}</td><td><Button size="icon" variant="ghost" onClick={() => updateEditing({ variants: editing.variants.filter(x => x.id !== v.id) })}><X size={13} /></Button></td></tr>)}</tbody></table></div>
        </TabContent>
        <TabContent value="media" className="space-y-4"><Field label="Product image URLs (one per line)"><Textarea value={editing.images.join('\n')} onChange={e => updateEditing({ images: e.target.value.split('\n').filter(Boolean) })} /></Field><Field label="On-foot experience images"><Textarea value={editing.onFootImages.join('\n')} onChange={e => updateEditing({ onFootImages: e.target.value.split('\n').filter(Boolean) })} /></Field><div className="flex gap-3">{editing.images.map((img, i) => <img key={i} src={img} alt="" className="h-20 w-20 rounded-lg border border-[var(--border)] object-cover" />)}</div></TabContent>
        <TabContent value="creative" className="grid gap-3 sm:grid-cols-3">
          <Card className="p-4"><Box size={18} className="mb-2 text-[var(--accent)]" /><p className="text-xs font-medium">3D model</p><p className="mt-1 text-[11px] text-[var(--muted)]">{editing.model.status === 'NONE' ? 'No GLB assigned' : editing.model.fileName}</p><Button size="sm" className="mt-3" onClick={() => { saveProduct(editing, 'Auto-saved before studio'); navigate(`/studio/3d?product=${editing.id}`); }}>Open 3D studio</Button></Card>
          <Card className="p-4"><Layers3 size={18} className="mb-2 text-[var(--accent)]" /><p className="text-xs font-medium">Exploded layers</p><p className="mt-1 text-[11px] text-[var(--muted)]">{editing.layers.length} mapped meshes</p><Button size="sm" className="mt-3" onClick={() => { saveProduct(editing, 'Auto-saved before studio'); navigate(`/studio/layers?product=${editing.id}`); }}>Open layer editor</Button></Card>
          <Card className="p-4"><Palette size={18} className="mb-2 text-[var(--accent)]" /><p className="text-xs font-medium">Product theme</p><p className="mt-1 text-[11px] text-[var(--muted)]">{db.themes.find(t => t.productId === editing.id)?.status || 'None'}</p><Button size="sm" className="mt-3" onClick={() => { saveProduct(editing, 'Auto-saved before studio'); navigate(`/studio/themes?product=${editing.id}`); }}>Open theme studio</Button></Card>
        </TabContent>
        <TabContent value="seo" className="grid gap-4 md:grid-cols-2"><Field label="SEO title"><Input value={editing.seo.title} onChange={e => updateEditing({ seo: { ...editing.seo, title: e.target.value } })} /></Field><Field label="SEO description"><Input value={editing.seo.description} onChange={e => updateEditing({ seo: { ...editing.seo, description: e.target.value } })} /></Field></TabContent>
      </Tabs>}
    </Modal>

    <Modal open={historyOpen} onOpenChange={setHistoryOpen} title="Version history" description="Restore a prior product snapshot as a new draft." footer={<Button onClick={() => setHistoryOpen(false)}>Close</Button>}>
      <div className="space-y-2">{editing?.versions.map(v => <div key={v.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"><div><p className="text-xs font-medium">{v.label}</p><p className="font-mono text-[10px] text-[var(--faint)]">{fmtDateTime(v.at)}</p></div><Button size="sm" onClick={() => { updateEditing({ ...v.snapshot, versions: editing.versions }); setHistoryOpen(false); flash('Snapshot loaded — save to create a new version'); }}>Restore</Button></div>)}</div>
    </Modal>
    <ConfirmDialog open={confirmDelete.length > 0} onOpenChange={v => !v && setConfirmDelete([])} title="Delete products?" description={`${confirmDelete.length} product(s) will be removed. This cannot be undone.`} confirmLabel="Delete" danger onConfirm={() => { deleteProducts(confirmDelete); flash('Products deleted'); setConfirmDelete([]); }} />
    {toast && <div className="fixed bottom-5 left-1/2 z-[130] -translate-x-1/2 rounded-lg border border-[var(--border)] bg-[var(--surface)] px-4 py-2 text-xs shadow-2xl">{toast}</div>}
  </div>;
}
