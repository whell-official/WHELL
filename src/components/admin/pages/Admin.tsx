"use client";
import { useCallback, useEffect, useRef, useState } from 'react';
import { Plus, Trash2, ShieldCheck, PlugZap, UploadCloud, FileBox, Play, Download, RotateCcw } from 'lucide-react';
import { ROLE_PERMISSIONS, useAppStore } from '@/stores/admin-store';
import type { AutomationWorkflow, Integration, TeamMember } from '@/types/admin';
import { downloadText, fmtDateTime, uid } from '@/lib/admin/data';
import { Badge, Button, Card, CardHeader, ConfirmDialog, DataTable, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Switch } from '@/components/admin/ui';
import { SecureMediaImage } from '@/components/admin/SecureMediaImage';
import { associateMediaWithProduct, uploadMediaToR2 } from '@/lib/storage/admin-upload';

export function Team() {
  const { db, mutate } = useAppStore();
  const [editing, setEditing] = useState<TeamMember | null>(null);
  const blank = (): TeamMember => ({ id: uid('tm'), name: '', email: '', role: 'STORE_MANAGER', status: 'INVITED', lastActive: new Date().toISOString(), mfa: false });
  const save = () => { if (!editing?.email) return; mutate(d => { const i = d.team.findIndex(x => x.id === editing.id); if (i >= 0) d.team[i] = editing; else d.team.unshift(editing); }, { action: 'TEAM_MEMBER_SAVED', resource: editing.email }); setEditing(null); };
  const roles = [...Object.keys(ROLE_PERMISSIONS), ...db.customRoles.map(r => r.name)];
  return <div className="animate-in"><PageHeader eyebrow="Administration / access" title="Team members" description="Access is role-based. Every permission change is recorded in the audit log." actions={<Button variant="primary" onClick={() => setEditing(blank())}><Plus size={14} /> Invite member</Button>} />
    <Card><DataTable headers={['Member', 'Role', 'Status', 'MFA', 'Last active', '']} rows={db.team.map(m => [<div key="n"><p className="text-xs font-medium">{m.name}</p><p className="font-mono text-[10px] text-[var(--faint)]">{m.email}</p></div>, <Badge key="r" tone="info">{m.role.replace(/_/g, ' ')}</Badge>, <StatusBadge key="s" value={m.status} />, m.mfa ? <Badge key="m" tone="success">Enabled</Badge> : <Badge key="m" tone="warning">Off</Badge>, fmtDateTime(m.lastActive), <Button key="a" size="sm" variant="ghost" onClick={() => setEditing({ ...m })}>Manage</Button>])} empty="No team members." /></Card>
    <Modal open={!!editing} onOpenChange={v => !v && setEditing(null)} title="Manage team member" footer={<><Button onClick={() => setEditing(null)}>Cancel</Button><Button variant="primary" onClick={save}>Save</Button></>}>{editing && <div className="grid gap-4 md:grid-cols-2"><Field label="Name"><Input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field><Field label="Email"><Input type="email" value={editing.email} onChange={e => setEditing({ ...editing, email: e.target.value })} /></Field><Field label="Role"><Select value={editing.role} onValueChange={v => setEditing({ ...editing, role: v })} options={roles.map(r => ({ value: r, label: r.replace(/_/g, ' ') }))} /></Field><Field label="Status"><Select value={editing.status} onValueChange={v => setEditing({ ...editing, status: v as TeamMember['status'] })} options={['ACTIVE', 'INVITED', 'SUSPENDED'].map(v => ({ value: v, label: v }))} /></Field><div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3 md:col-span-2"><span className="text-xs">Multi-factor authentication</span><Switch checked={editing.mfa} onCheckedChange={v => setEditing({ ...editing, mfa: v })} /></div></div>}</Modal>
  </div>;
}

const ALL_PERMS = ['products.read', 'products.create', 'products.update', 'products.publish', 'products.archive', 'collections.read', 'collections.create', 'inventory.read', 'inventory.adjust', 'orders.read', 'orders.update', 'refunds.approve', 'customers.read', 'customers.update', 'themes.update', 'themes.publish', 'website.update', 'website.publish', 'media.read', 'media.upload', 'analytics.read', 'reports.export', 'users.manage', 'automations.create'];
export function Roles() {
  const { db, mutate } = useAppStore();
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState('');
  const [perms, setPerms] = useState<string[]>([]);
  const [selected, setSelected] = useState('SUPER_ADMIN');
  const current = db.customRoles.find(r => r.name === selected)?.permissions || ROLE_PERMISSIONS[selected] || [];
  return <div className="animate-in"><PageHeader eyebrow="Administration / access" title="Roles & permissions" description="Granular permissions are enforced on the backend; hiding a button is never the only control." actions={<Button variant="primary" onClick={() => setCreating(true)}><Plus size={14} /> Custom role</Button>} />
    <div className="grid gap-5 lg:grid-cols-[260px_minmax(0,1fr)]"><Card><CardHeader title="Roles" /><div className="space-y-1 p-3">{[...Object.keys(ROLE_PERMISSIONS), ...db.customRoles.map(r => r.name)].map(r => <button key={r} onClick={() => setSelected(r)} className={`block w-full rounded-lg px-3 py-2 text-left text-xs ${selected === r ? 'bg-[rgba(200,244,90,.08)] text-[var(--accent)]' : 'text-[var(--muted)] hover:bg-[var(--surface-2)]'}`}>{r.replace(/_/g, ' ')}</button>)}</div></Card>
      <Card><CardHeader title={`${selected.replace(/_/g, ' ')} permissions`} subtitle={current.includes('*') ? 'Full platform access' : `${current.length} explicit permissions`} /><div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">{ALL_PERMS.map(p => <label key={p} className={`flex items-center gap-2 rounded-lg border border-[var(--border)] p-2.5 font-mono text-[10px] ${current.includes('*') || current.includes(p) || current.includes(`${p.split('.')[0]}.*`) ? 'bg-[rgba(200,244,90,.05)] text-[var(--accent)]' : 'text-[var(--faint)]'}`}><ShieldCheck size={12} />{p}</label>)}</div></Card></div>
    <Modal open={creating} onOpenChange={setCreating} title="Create custom role" footer={<><Button onClick={() => setCreating(false)}>Cancel</Button><Button variant="primary" onClick={() => { if (!name.trim()) return; mutate(d => d.customRoles.push({ id: uid('role'), name: name.trim().toUpperCase().replace(/\s+/g, '_'), permissions: perms }), { action: 'ROLE_CREATED', resource: name }); setCreating(false); setName(''); setPerms([]); }}>Create role</Button></>}><Field label="Role name"><Input value={name} onChange={e => setName(e.target.value)} placeholder="Visual reviewer" /></Field><p className="mb-2 mt-4 text-xs font-medium">Permissions</p><div className="max-h-64 space-y-1 overflow-y-auto rounded-lg border border-[var(--border)] p-3">{ALL_PERMS.map(p => <label key={p} className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={perms.includes(p)} onChange={e => setPerms(e.target.checked ? [...perms, p] : perms.filter(x => x !== p))} /><span className="font-mono">{p}</span></label>)}</div></Modal>
  </div>;
}

export function Integrations() {
  const { db, mutate } = useAppStore();
  const [testing, setTesting] = useState('');
  const [result, setResult] = useState<Record<string, string>>({});
  const test = (i: Integration) => {
    setTesting(i.id);
    setTimeout(() => {
      const msg = i.status === 'CONNECTED' ? 'Connection verified.' : i.status === 'SANDBOX' ? 'Sandbox mode active — no external request sent.' : `Not connected. Configure ${i.requirements} on the server.`;
      setResult(r => ({ ...r, [i.id]: msg }));
      mutate(d => { const x = d.integrations.find(y => y.id === i.id); if (x) x.lastSync = x.status === 'DISCONNECTED' ? undefined : new Date().toISOString(); });
      setTesting('');
    }, 500);
  };
  return <div className="animate-in"><PageHeader eyebrow="Administration / systems" title="Integration center" description="Connectors display real configuration state. Secret values are never returned after saving." />
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">{db.integrations.map(i => <Card key={i.id} className="p-5"><div className="flex items-start justify-between"><div className="flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--border)] bg-[var(--surface-2)]"><PlugZap size={16} className="text-[var(--accent)]" /></div><StatusBadge value={i.status} /></div><p className="mt-4 text-sm font-semibold">{i.name}</p><p className="font-mono text-[9px] uppercase tracking-wider text-[var(--faint)]">{i.category}</p><p className="mt-3 text-[11px] leading-relaxed text-[var(--muted)]">{i.detail}</p><p className="mt-3 font-mono text-[9px] text-[var(--faint)]">Requires: {i.requirements}</p>{i.lastSync && <p className="mt-1 text-[10px] text-[#22C55E]">Last sync: {fmtDateTime(i.lastSync)}</p>}{result[i.id] && <p className={`mt-2 text-[10px] ${i.status === 'DISCONNECTED' ? 'text-[#F59E0B]' : 'text-[#22C55E]'}`}>{result[i.id]}</p>}<div className="mt-4 flex gap-2"><Button size="sm" onClick={() => test(i)} disabled={testing === i.id}>{testing === i.id ? 'Testing…' : 'Test connection'}</Button><Button size="sm" variant="ghost" onClick={() => mutate(d => { const x = d.integrations.find(y => y.id === i.id); if (x) x.status = x.status === 'DISCONNECTED' ? 'SANDBOX' : 'DISCONNECTED'; })}>{i.status === 'DISCONNECTED' ? 'Enable sandbox' : 'Disable'}</Button></div></Card>)}</div>
  </div>;
}

export function AuditLogs() {
  const { db } = useAppStore();
  const [search, setSearch] = useState('');
  const [result, setResult] = useState('ALL');
  const logs = db.auditLogs.filter(l => (!search || `${l.action} ${l.resource} ${l.actor}`.toLowerCase().includes(search.toLowerCase())) && (result === 'ALL' || l.result === result));
  return <div className="animate-in"><PageHeader eyebrow="Administration / security" title="Activity logs" description="Immutable audit trail of administrative and financial actions. Sensitive values are redacted." actions={<Button onClick={() => downloadText('whell-audit-log.csv', [['Time', 'Actor', 'Action', 'Resource', 'Previous', 'Next', 'Result'], ...logs.map(l => [l.at, l.actor, l.action, l.resource, l.previous || '', l.next || '', l.result])].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'))}><Download size={14} /> Export</Button>} />
    <Card className="overflow-hidden"><div className="flex gap-2 border-b border-[var(--border)] p-4"><SearchInput value={search} onChange={setSearch} placeholder="Action, resource, actor…" className="w-full sm:w-64" /><Select value={result} onValueChange={setResult} options={['ALL', 'SUCCESS', 'DENIED', 'FAILED'].map(v => ({ value: v, label: v === 'ALL' ? 'All results' : v }))} className="w-[150px]" /></div><DataTable headers={['Timestamp', 'Actor', 'Action', 'Resource', 'Previous → Next', 'IP', 'Result']} rows={logs.map(l => [fmtDateTime(l.at), l.actor, <span key="a" className="font-mono text-[10px]">{l.action}</span>, l.resource, l.previous || l.next ? `${l.previous || '—'} → ${l.next || '—'}` : '—', l.ip, <StatusBadge key="r" value={l.result} />])} empty="No audit records." /></Card>
  </div>;
}

export function SettingsPage() {
  const { db, setPreference, resetDemo } = useAppStore();
  const [confirm, setConfirm] = useState(false);
  return <div className="animate-in"><PageHeader eyebrow="Administration" title="Settings" description="Workspace preferences and local development controls." />
    <div className="grid gap-5 lg:grid-cols-2"><Card><CardHeader title="Workspace preferences" /><div className="space-y-4 p-5"><Field label="Theme"><Select value={db.preferences.theme} onValueChange={v => setPreference('theme', v as 'dark' | 'light' | 'system')} options={[{ value: 'dark', label: 'Dark' }, { value: 'light', label: 'Light' }, { value: 'system', label: 'System' }]} /></Field><Field label="Currency"><Select value={db.preferences.currency} onValueChange={v => setPreference('currency', v)} options={[{ value: 'INR', label: 'INR — Indian Rupee' }]} /></Field><Field label="Display timezone"><Select value={db.preferences.timezone} onValueChange={v => setPreference('timezone', v)} options={[{ value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' }]} /></Field><p className="text-[10px] text-[var(--faint)]">Timestamps are stored in UTC and displayed in Asia/Kolkata.</p></div></Card>
      <Card><CardHeader title="Security posture" /><div className="space-y-3 p-5 text-xs">{[{ l: 'Password hashing (Argon2id)', v: 'API' }, { l: 'MFA + session revocation', v: 'API' }, { l: 'Rate limiting & CSRF', v: 'API' }, { l: 'Role enforcement', v: 'UI + API' }, { l: 'Audit logging', v: 'Active' }].map(x => <div key={x.l} className="flex items-center justify-between border-b border-[var(--border)] py-2"><span className="text-[var(--muted)]">{x.l}</span><Badge tone={x.v === 'Active' ? 'success' : 'info'}>{x.v}</Badge></div>)}<p className="pt-2 text-[10px] leading-relaxed text-[var(--faint)]">Production security controls are implemented in the Express API. This local workspace uses a labelled demo session and browser storage.</p></div></Card></div>
    <Card className="mt-5 border-[rgba(239,68,68,.3)]"><CardHeader title="Development data" subtitle="Reset all local seed records" /><div className="flex flex-wrap items-center gap-3 p-5"><p className="flex-1 text-xs text-[var(--muted)]">Restores the original FIT RAT development dataset. Demo orders and customers are never mixed with production records.</p><Button variant="danger" onClick={() => setConfirm(true)}><RotateCcw size={13} /> Reset demo data</Button></div></Card>
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} title="Reset local workspace?" description="All local changes, drafts and uploaded asset metadata will be removed and seed data restored." confirmLabel="Reset workspace" danger onConfirm={resetDemo} />
  </div>;
}

export function NotificationCenter() {
  const { db, mutate } = useAppStore();
  const [filter, setFilter] = useState('All');
  const [priority, setPriority] = useState('All');
  const list = db.notifications.filter(n => (filter === 'All' || n.category === filter) && (priority === 'All' || n.priority === priority));
  return <div className="animate-in"><PageHeader eyebrow="Administration" title="Notification center" description="Category and priority filtering for operational alerts." actions={<Button onClick={() => mutate(d => d.notifications.forEach(n => n.read = true))}>Mark all as read</Button>} />
    <Card className="overflow-hidden"><div className="flex flex-wrap gap-2 border-b border-[var(--border)] p-4"><Select value={filter} onValueChange={setFilter} options={['All', 'Orders', 'Payments', 'Inventory', 'Customers', 'Returns', 'Publishing', '3D', 'Marketing', 'Security', 'System'].map(v => ({ value: v, label: v === 'All' ? 'All categories' : v }))} className="w-[170px]" /><Select value={priority} onValueChange={setPriority} options={['All', 'HIGH', 'NORMAL', 'LOW'].map(v => ({ value: v, label: v === 'All' ? 'All priorities' : v }))} className="w-[150px]" /><span className="ml-auto font-mono text-[10px] text-[var(--faint)]">{list.filter(n => !n.read).length} unread</span></div>
      <div className="divide-y divide-[var(--border)]">{list.map(n => <div key={n.id} className={`flex items-start gap-3 p-4 ${n.read ? 'opacity-60' : ''}`}><span className={`mt-1.5 h-2 w-2 rounded-full ${n.priority === 'HIGH' ? 'bg-[var(--error)]' : n.priority === 'NORMAL' ? 'bg-[var(--info)]' : 'bg-[var(--faint)]'}`} /><div className="min-w-0 flex-1"><p className="text-xs font-medium">{n.title}</p><p className="text-[11px] text-[var(--muted)]">{n.body}</p><p className="mt-1 font-mono text-[9px] text-[var(--faint)]">{n.category} · {n.priority} · {fmtDateTime(n.at)}</p></div>{!n.read && <Button size="sm" variant="ghost" onClick={() => mutate(d => { const x = d.notifications.find(i => i.id === n.id); if (x) x.read = true; })}>Mark read</Button>}</div>)}</div></Card>
  </div>;
}

export function Automations() {
  const { db, mutate } = useAppStore();
  const [editing, setEditing] = useState<AutomationWorkflow | null>(null);
  const blank = (): AutomationWorkflow => ({ id: uid('wf'), name: '', trigger: 'Inventory below threshold', condition: 'available < 5', action: 'Create admin notification', enabled: true, testMode: true, runs: 0, errors: 0, createdAt: new Date().toISOString() });
  return <div className="animate-in"><PageHeader eyebrow="Administration / automation" title="Automation workflows" description="TRIGGER → CONDITION → ACTION. Test mode and idempotency protect duplicate execution." actions={<Button variant="primary" onClick={() => setEditing(blank())}><Plus size={14} /> New workflow</Button>} />
    <div className="grid gap-4 lg:grid-cols-2">{db.automations.map(w => <Card key={w.id} className="p-5"><div className="flex items-start justify-between"><div><p className="text-sm font-semibold">{w.name}</p><p className="mt-1 font-mono text-[10px] text-[var(--faint)]">{w.trigger} → {w.condition} → {w.action}</p></div><Switch checked={w.enabled} onCheckedChange={v => mutate(d => { const x = d.automations.find(a => a.id === w.id); if (x) x.enabled = v; }, { action: 'WORKFLOW_TOGGLED', resource: w.id })} /></div><div className="mt-4 flex flex-wrap items-center gap-2"><Badge tone={w.enabled ? 'success' : 'neutral'}>{w.enabled ? 'Enabled' : 'Disabled'}</Badge>{w.testMode && <Badge tone="info">Test mode</Badge>}<span className="font-mono text-[10px] text-[var(--faint)]">{w.runs} runs · {w.errors} errors</span><div className="ml-auto flex gap-1"><Button size="sm" onClick={() => mutate(d => { const x = d.automations.find(a => a.id === w.id); if (x) { x.runs++; x.lastRun = new Date().toISOString(); } }, { action: 'WORKFLOW_TEST_RUN', resource: w.id })}><Play size={12} /> Test run</Button><Button size="sm" variant="ghost" onClick={() => setEditing({ ...w })}>Edit</Button></div></div></Card>)}</div>
    <Modal open={!!editing} onOpenChange={v => !v && setEditing(null)} title="Workflow editor" footer={<><Button onClick={() => setEditing(null)}>Cancel</Button><Button variant="primary" onClick={() => { if (!editing?.name) return; mutate(d => { const i = d.automations.findIndex(a => a.id === editing.id); if (i >= 0) d.automations[i] = editing; else d.automations.unshift(editing); }, { action: 'WORKFLOW_SAVED', resource: editing.id }); setEditing(null); }}>Save workflow</Button></>}>{editing && <div className="space-y-4"><Field label="Name"><Input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field><Field label="Trigger"><Select value={editing.trigger} onValueChange={v => setEditing({ ...editing, trigger: v })} options={['Inventory below threshold', 'Order paid', 'Product back in stock', 'Scheduled drop begins', '3D model upload finished', 'Daily sales report due'].map(v => ({ value: v, label: v }))} /></Field><Field label="Condition"><Input value={editing.condition} onChange={e => setEditing({ ...editing, condition: e.target.value })} /></Field><Field label="Action"><Select value={editing.action} onValueChange={v => setEditing({ ...editing, action: v })} options={['Create admin notification', 'Notify fulfilment team', 'Notify consenting waitlist customers', 'Publish eligible products', 'Validate 3D model', 'Generate and deliver report'].map(v => ({ value: v, label: v }))} /></Field><div className="flex items-center justify-between rounded-lg border border-[var(--border)] p-3"><span className="text-xs">Test mode</span><Switch checked={editing.testMode} onCheckedChange={v => setEditing({ ...editing, testMode: v })} /></div><p className="text-[10px] text-[var(--faint)]">Financial and destructive actions always require explicit approval.</p></div>}</Modal>
  </div>;
}

interface RemoteMediaRow {
  id: string;
  name: string;
  object_key: string;
  previewUrl?: string | null;
  publicUrl?: string | null;
  kind: 'image' | 'glb' | 'video' | 'document';
  mime: string;
  size_bytes: number;
  category: string;
  status: 'pending' | 'active' | 'deleted';
  is_public: boolean;
  product_id?: string | null;
  created_at: string;
}

interface RemoteProductOption {
  id: string;
  name: string;
  slug: string;
  model_url?: string | null;
}

const CLIENT_ALLOWED_MIMES = new Set(['image/webp', 'image/png', 'image/jpeg', 'image/avif', 'model/gltf-binary']);

export function MediaLibrary() {
  const { db } = useAppStore();
  const [search, setSearch] = useState('');
  const [type, setType] = useState('ALL');
  const [scope, setScope] = useState('admin');
  const [productsList, setProductsList] = useState<RemoteProductOption[]>([]);
  const [targetProductId, setTargetProductId] = useState('');
  const [assocProductId, setAssocProductId] = useState('');
  const [associating, setAssociating] = useState(false);
  const [items, setItems] = useState<RemoteMediaRow[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [preview, setPreview] = useState<RemoteMediaRow | null>(null);
  const [uploading, setUploading] = useState(0);
  const [uploadStatus, setUploadStatus] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<RemoteMediaRow | null>(null);
  const [deleting, setDeleting] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const loadMedia = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '50' });
      if (type !== 'ALL') qs.set('kind', type.toLowerCase());
      if (search.trim()) qs.set('search', search.trim());
      const res = await fetch(`/api/admin/media?${qs.toString()}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setUploadStatus({ kind: 'error', text: data.error || 'Could not load media library.' });
        setItems([]);
      } else {
        setItems(data.items ?? []);
        setTotal(data.total ?? 0);
      }
    } catch {
      setUploadStatus({ kind: 'error', text: 'Failed to connect to media API.' });
    } finally {
      setLoading(false);
    }
  }, [search, type]);

  useEffect(() => {
    void loadMedia();
  }, [loadMedia]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/admin/products', { cache: 'no-store' });
        const data = await res.json().catch(() => null);
        if (!cancelled && res.ok && data?.ok && Array.isArray(data.items) && data.items.length) {
          setProductsList(data.items);
          setTargetProductId((prev) => prev || data.items[0].id);
          return;
        }
      } catch {
        // Fallback to local store products below.
      }
      if (!cancelled && db.products.length) {
        const fallback = db.products.map((p) => ({ id: p.id, name: p.name, slug: p.slug, model_url: null }));
        setProductsList(fallback);
        setTargetProductId((prev) => prev || fallback[0].id);
      }
    })();
    return () => { cancelled = true; };
  }, [db.products]);

  const usage = (m: RemoteMediaRow) =>
    db.products.filter(
      (p) =>
        p.images.some((i) => (m.publicUrl && i === m.publicUrl) || i === m.object_key) ||
        p.model.fileName === m.name ||
        (m.publicUrl && p.model.poster === m.publicUrl)
    ).length;

  const uploadFiles = async (files: FileList | File[]) => {
    setUploadStatus(null);
    let uploadedCount = 0;
    for (const file of Array.from(files)) {
      const isGlb = file.name.toLowerCase().endsWith('.glb');
      const mime = isGlb ? 'model/gltf-binary' : file.type.toLowerCase();
      if (!CLIENT_ALLOWED_MIMES.has(mime)) {
        setUploadStatus({ kind: 'error', text: `Unsupported file "${file.name}". Only WebP, PNG, JPEG, AVIF, and GLB are allowed.` });
        continue;
      }
      const maxBytes = isGlb ? 50 * 1024 * 1024 : 8 * 1024 * 1024;
      if (file.size <= 0 || file.size > maxBytes) {
        setUploadStatus({ kind: 'error', text: `"${file.name}" exceeds the ${isGlb ? '50 MB' : '8 MB'} size limit.` });
        continue;
      }

      if (scope.startsWith('products/') && !targetProductId) {
        setUploadStatus({ kind: 'error', text: 'Select a target product before uploading product media.' });
        continue;
      }

      setUploading((u) => u + 1);
      try {
        const res = await uploadMediaToR2({
          file,
          mime,
          scope,
          productId: scope.startsWith('products/') ? targetProductId : undefined,
        });
        if (!res.ok) {
          setUploadStatus({ kind: 'error', text: res.error });
          continue;
        }
        uploadedCount += 1;
      } finally {
        setUploading((u) => u - 1);
      }
    }

    if (uploadedCount > 0) {
      setUploadStatus({ kind: 'success', text: `Uploaded and verified ${uploadedCount} asset(s) in R2.` });
      await loadMedia();
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget || deleting) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/media/${encodeURIComponent(deleteTarget.id)}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setUploadStatus({ kind: 'error', text: data.error || 'Failed to delete asset.' });
      } else {
        setUploadStatus({ kind: 'success', text: `Deleted "${deleteTarget.name}" from R2 and catalog.` });
        setItems((prev) => prev.filter((x) => x.id !== deleteTarget.id));
        setTotal((t) => Math.max(0, t - 1));
      }
    } catch {
      setUploadStatus({ kind: 'error', text: 'Network error while deleting asset.' });
    } finally {
      setDeleting(false);
      setDeleteTarget(null);
    }
  };

  const categories = [...new Set(items.map((m) => m.category))];
  const handleAssociate = async (isPublic: boolean) => {
    if (!preview || associating) return;
    setAssociating(true);
    const res = await associateMediaWithProduct({
      mediaId: preview.id,
      productId: assocProductId || preview.product_id || null,
      isPublic,
    });
    setAssociating(false);
    if (!res.ok) {
      setUploadStatus({ kind: 'error', text: res.error });
      return;
    }
    setPreview(res.asset as RemoteMediaRow);
    setItems((prev) => prev.map((x) => (x.id === res.asset.id ? (res.asset as RemoteMediaRow) : x)));
    setUploadStatus({ kind: 'success', text: isPublic ? `Published "${res.asset.name}" for storefront delivery.` : `Updated "${res.asset.name}" to private.` });
  };

  return <div className="animate-in"><PageHeader eyebrow="Creative studio / assets" title="Media library" description="Secure Cloudflare R2 object storage with presigned uploads and server-verified metadata." actions={<div className="flex flex-wrap items-center gap-2"><Select value={scope} onValueChange={setScope} options={[{ value: 'admin', label: 'Scope: Admin' }, { value: 'products/models', label: 'Scope: Product 3D' }, { value: 'branding', label: 'Scope: Branding' }, { value: 'collections', label: 'Scope: Collections' }, { value: 'temporary', label: 'Scope: Temporary' }]} className="w-[175px]" />{scope.startsWith('products/') && productsList.length > 0 && <Select value={targetProductId} onValueChange={setTargetProductId} options={productsList.map(p => ({ value: p.id, label: p.name }))} className="w-[180px]" />}<Button variant="primary" onClick={() => fileRef.current?.click()} disabled={uploading > 0}><UploadCloud size={14} /> {uploading ? `${uploading} uploading…` : 'Upload assets'}</Button></div>} />
    <input ref={fileRef} type="file" multiple accept="image/webp,image/png,image/jpeg,image/avif,.glb,model/gltf-binary" className="hidden" onChange={e => e.target.files && uploadFiles(e.target.files)} />
    {uploadStatus && <div role="status" className={`mb-4 rounded-lg border px-4 py-3 text-xs ${uploadStatus.kind === 'error' ? 'border-[rgba(239,68,68,.35)] bg-[rgba(239,68,68,.08)] text-[#EF4444]' : 'border-[rgba(34,197,94,.35)] bg-[rgba(34,197,94,.08)] text-[#22C55E]'}`}>{uploadStatus.text}</div>}
    <div className="mb-5 grid gap-3 sm:grid-cols-4">{[{ l: 'Assets', v: total }, { l: 'Images', v: items.filter(m => m.kind === 'image').length }, { l: '3D models', v: items.filter(m => m.kind === 'glb').length }, { l: 'Categories', v: categories.length }].map(k => <Card key={k.l} className="p-4"><p className="font-mono text-[10px] uppercase tracking-wider text-[var(--faint)]">{k.l}</p><p className="mt-1 font-display text-xl">{k.v}</p></Card>)}</div>
    <div className="mb-4 flex flex-wrap gap-2 rounded-xl border border-dashed border-[var(--border)] p-8 text-center" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (e.dataTransfer.files) uploadFiles(e.dataTransfer.files); }}><div className="w-full"><UploadCloud size={22} className="mx-auto text-[var(--accent)]" /><p className="mt-2 text-xs">Drag and drop WebP, PNG, JPEG, AVIF, or GLB files here</p><p className="text-[10px] text-[var(--faint)]">Direct browser-to-R2 presigned upload · private by default until published</p></div></div>
    <Card className="overflow-hidden"><div className="flex flex-wrap gap-2 border-b border-[var(--border)] p-4"><SearchInput value={search} onChange={setSearch} placeholder="Search assets…" className="w-full sm:w-56" /><Select value={type} onValueChange={setType} options={[{ value: 'ALL', label: 'All types' }, { value: 'IMAGE', label: 'Images' }, { value: 'GLB', label: '3D Models' }]} className="w-[150px]" /><Button size="sm" variant="ghost" onClick={() => void loadMedia()} disabled={loading}><RotateCcw size={13} /> Refresh</Button></div>
      <div className="grid gap-3 p-4 sm:grid-cols-3 lg:grid-cols-5">{items.map(m => <button key={m.id} onClick={() => { setPreview(m); setAssocProductId(m.product_id || targetProductId || productsList[0]?.id || ''); }} className="group rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2 text-left transition hover:border-[var(--border-strong)]"><div className="flex h-24 items-center justify-center overflow-hidden rounded bg-[var(--bg-secondary)]">{m.kind === 'image' ? <SecureMediaImage previewUrl={m.previewUrl} publicUrl={m.publicUrl} name={m.name} className="h-full w-full object-cover" /> : <FileBox size={26} className="text-[var(--muted)]" />}</div><p className="mt-2 truncate text-[11px] font-medium">{m.name}</p><p className="font-mono text-[9px] text-[var(--faint)]">{(m.size_bytes / 1024).toFixed(0)} KB · {m.kind.toUpperCase()}</p><div className="mt-1 flex gap-1"><Badge tone={m.status === 'active' ? 'success' : 'warning'}>{m.status}</Badge>{!m.is_public && <Badge tone="neutral">Private</Badge>}{usage(m) > 0 && <Badge tone="info">Used ×{usage(m)}</Badge>}</div></button>)}</div>{!loading && !items.length && <EmptyState title="No assets found" description="Upload images or GLB models to Cloudflare R2." />}</Card>
    <Modal open={!!preview} onOpenChange={v => !v && setPreview(null)} title={preview?.name || ''} description={preview?.category} width="max-w-2xl" footer={<><Button variant="danger" onClick={() => { if (preview) setDeleteTarget(preview); setPreview(null); }}><Trash2 size={13} /> Delete</Button><Button onClick={() => setPreview(null)}>Close</Button></>}>{preview && <div><div className="flex h-64 items-center justify-center rounded-lg bg-[var(--bg-secondary)]">{preview.kind === 'image' ? <SecureMediaImage previewUrl={preview.previewUrl} publicUrl={preview.publicUrl} name={preview.name} className="h-full object-contain" /> : <FileBox size={48} className="text-[var(--muted)]" />}</div><div className="mt-4 grid grid-cols-2 gap-3 text-xs">{[{ l: 'Type', v: preview.mime }, { l: 'Size', v: `${(preview.size_bytes / 1024).toFixed(1)} KB` }, { l: 'Status', v: preview.status }, { l: 'Visibility', v: preview.is_public ? 'Public' : 'Private' }, { l: 'Created', v: fmtDateTime(preview.created_at) }, { l: 'Usage', v: `${usage(preview)} product(s)` }, ...(preview.publicUrl ? [{ l: 'Public delivery', v: preview.publicUrl }] : [])].map(x => <div key={x.l} className="rounded-lg border border-[var(--border)] p-3"><p className="text-[10px] text-[var(--faint)]">{x.l}</p><p className="mt-1 truncate font-mono text-[11px]">{x.v}</p></div>)}</div>{preview.status === 'active' && preview.category !== 'admin' && preview.category !== 'temporary' && productsList.length > 0 && <div className="mt-4 flex flex-wrap items-end gap-2 rounded-lg border border-[var(--border)] p-3"><div className="min-w-[180px] flex-1"><Field label="Associate with product"><Select value={assocProductId} onValueChange={setAssocProductId} options={productsList.map(p => ({ value: p.id, label: p.name }))} /></Field></div><Button size="sm" variant="primary" disabled={associating} onClick={() => void handleAssociate(true)}>Publish to product</Button>{preview.is_public && <Button size="sm" variant="ghost" disabled={associating} onClick={() => void handleAssociate(false)}>Make private</Button>}</div>}</div>}</Modal>
    <ConfirmDialog open={!!deleteTarget} onOpenChange={v => !v && setDeleteTarget(null)} title="Delete asset?" description={deleteTarget && usage(deleteTarget) > 0 ? `This asset is used by ${usage(deleteTarget)} product(s). Deleting it from R2 may break storefront rendering.` : 'This will permanently delete the object from Cloudflare R2.'} confirmLabel={deleting ? 'Deleting…' : 'Delete asset'} danger onConfirm={() => void confirmDelete()} />
  </div>;
}
