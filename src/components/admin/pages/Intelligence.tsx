"use client";
import { useMemo, useState } from 'react';
import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip as ChartTip, XAxis, YAxis, PieChart, Pie, Cell } from 'recharts';
import { Bot, Send, Download, Plus, ShieldCheck, Sparkles, FileText } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { computeKPIs, funnel, groupSales, inRange, revenueByDay, type RangeKey } from '@/lib/admin/analytics';
import { downloadText, fmtDate, inr, uid } from '@/lib/admin/data';
import { Badge, Button, Card, CardHeader, DataTable, Field, Input, Modal, PageHeader, Select } from '@/components/admin/ui';
import type { ReportConfig } from '@/types/admin';

const tipStyle = { background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 11, color: 'var(--text)' };
const ranges = [{ value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: 'year', label: 'This year' }, { value: 'all', label: 'All time' }];

export function Analytics() {
  const { db } = useAppStore();
  const [range, setRange] = useState<RangeKey>('30d');
  const kpis = useMemo(() => computeKPIs(db, range), [db, range]);
  const revenue = revenueByDay(db, range);
  const productSales = groupSales(db, db.orders, 'product');
  const collectionSales = groupSales(db, db.orders, 'collection');
  const events = db.analytics.filter(e => inRange(e.at, range));
  const byType = Object.entries(events.reduce<Record<string, number>>((a, e) => ({ ...a, [e.type]: (a[e.type] || 0) + 1 }), {})).map(([name, value]) => ({ name, value }));
  const viewerLoads = events.filter(e => e.type === 'viewer_load').length;
  const viewerInteractions = events.filter(e => e.type === 'viewer_interact').length;
  const layerEngage = events.filter(e => e.type === 'layer_explore').length;
  const featureViews = events.filter(e => e.type === 'feature_slide').length;
  const sessionPurchases = new Set(events.filter(e => e.type === 'purchase' && db.analytics.some(v => v.session === e.session && v.type === 'viewer_interact')).map(e => e.session)).size;
  const totalSessions = new Set(events.map(e => e.session)).size || 1;
  return <div className="animate-in"><PageHeader eyebrow="Intelligence / analytics" title="Business analytics" description="Sales, customer, inventory and WHELL-specific 3D engagement metrics. Correlation is not presented as causation." actions={<Select value={range} onValueChange={v => setRange(v as RangeKey)} options={ranges} className="w-[160px]" />} />
    <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">{kpis.slice(0, 8).map(k => <Card key={k.key} className="p-4"><p className="text-[11px] text-[var(--muted)]">{k.label}</p><p className="mt-1 font-display text-xl">{k.value}</p><p className="mt-1 text-[10px] text-[var(--faint)]">{k.hint}</p></Card>)}</div>
    <div className="grid gap-5 lg:grid-cols-2">
      <Card><CardHeader title="Revenue & orders" subtitle={range} /><div className="p-5"><ResponsiveContainer width="100%" height={250}><LineChart data={revenue}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} width={50} /><ChartTip contentStyle={tipStyle} /><Line type="monotone" dataKey="revenue" stroke="#C8F45A" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></div></Card>
      <Card><CardHeader title="Product performance" subtitle="Units and value" /><div className="p-5"><ResponsiveContainer width="100%" height={250}><BarChart data={productSales} layout="vertical"><CartesianGrid stroke="var(--border)" horizontal={false} strokeDasharray="3 3" /><XAxis type="number" tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis type="category" dataKey="label" width={120} tick={{ fill: 'var(--muted)', fontSize: 9 }} axisLine={false} tickLine={false} /><ChartTip contentStyle={tipStyle} formatter={(v: unknown) => inr(Number(v))} /><Bar dataKey="value" fill="#60A5FA" radius={[0, 4, 4, 0]} /></BarChart></ResponsiveContainer></div></Card>
      <Card><CardHeader title="Collection performance" /><div className="p-5"><ResponsiveContainer width="100%" height={220}><PieChart><Pie data={collectionSales} dataKey="value" nameKey="label" outerRadius={80} stroke="none">{collectionSales.map((_, i) => <Cell key={i} fill={['#C8F45A', '#60A5FA', '#E9A47C'][i % 3]} />)}</Pie><ChartTip contentStyle={tipStyle} formatter={(v: unknown) => inr(Number(v))} /></PieChart></ResponsiveContainer></div></Card>
      <Card><CardHeader title="Website event mix" subtitle="Consent-appropriate events" /><div className="p-5"><ResponsiveContainer width="100%" height={220}><BarChart data={byType}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" /><XAxis dataKey="name" tick={{ fill: 'var(--faint)', fontSize: 8 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} width={30} /><ChartTip contentStyle={tipStyle} /><Bar dataKey="value" fill="#A78BFA" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer></div></Card>
    </div>
    <Card className="mt-5"><CardHeader title="WHELL-specific 3D analytics" subtitle="How interactive experiences are used — correlation does not prove causation" /><div className="grid gap-4 p-5 sm:grid-cols-3 lg:grid-cols-6">{[{ l: 'Viewer loads', v: viewerLoads }, { l: 'Interaction rate', v: `${viewerLoads ? Math.round(viewerInteractions / viewerLoads * 100) : 0}%` }, { l: 'Layer engagement', v: layerEngage }, { l: 'Feature slide views', v: featureViews }, { l: 'Gallery completion', v: `${Math.round((featureViews / Math.max(1, viewerLoads)) * 100)}%` }, { l: 'Purchase after 3D', v: `${Math.round((sessionPurchases / totalSessions) * 100)}%` }].map(k => <div key={k.l} className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4"><p className="font-mono text-[9px] uppercase tracking-wider text-[var(--faint)]">{k.l}</p><p className="mt-2 font-display text-xl">{k.v}</p></div>)}</div></Card>
    <Card className="mt-5"><CardHeader title="Conversion funnel" /><div className="flex flex-wrap items-center gap-2 p-5">{funnel(db, range).map((f, i, arr) => <div key={f.label} className="flex items-center gap-2"><div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-4 py-3"><p className="font-mono text-[10px] text-[var(--faint)]">{f.label}</p><p className="font-display text-lg">{f.value}</p></div>{i < arr.length - 1 && <span className="text-[var(--faint)]">→</span>}</div>)}</div></Card>
  </div>;
}

export function Reports() {
  const { db, mutate } = useAppStore();
  const [editing, setEditing] = useState<ReportConfig | null>(null);
  const [range, setRange] = useState<RangeKey>('30d');
  const blank = (): ReportConfig => ({ id: uid('rep'), name: '', type: 'Sales', range: 'Last 30 days', format: 'CSV', schedule: 'Manual', createdAt: new Date().toISOString() });
  const buildRows = () => { const kpis = computeKPIs(db, range); return [['Metric', 'Value'], ...kpis.map(k => [k.label, k.value])]; };
  const exportNow = (format: ReportConfig['format']) => {
    const rows = buildRows();
    if (format === 'CSV') downloadText('whell-report.csv', rows.map(r => r.join(',')).join('\n'));
    else if (format === 'XLSX') downloadText('whell-report.xls', `<table>${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`, 'application/vnd.ms-excel');
    else { const w = window.open('', '_blank'); if (w) { w.document.write(`<title>WHELL Report</title><h1>WHELL COMMAND CENTER</h1><p>${fmtDate(new Date().toISOString())} · ${range}</p><table border="1" cellpadding="8">${rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')}</table>`); w.document.close(); w.print(); } }
  };
  return <div className="animate-in"><PageHeader eyebrow="Intelligence / reports" title="Reports" description="Export generated reports from stored data. Saved configurations can be scheduled in the production worker." actions={<><Select value={range} onValueChange={v => setRange(v as RangeKey)} options={ranges} className="w-[150px]" /><Button variant="primary" onClick={() => setEditing(blank())}><Plus size={14} /> New report</Button></>} />
    <Card className="mb-5 p-5"><div className="flex flex-wrap items-center gap-2"><p className="mr-auto text-xs text-[var(--muted)]">Manual export using the selected date range</p><Button size="sm" onClick={() => exportNow('CSV')}><Download size={13} /> CSV</Button><Button size="sm" onClick={() => exportNow('XLSX')}><Download size={13} /> Excel</Button><Button size="sm" onClick={() => exportNow('PDF')}><FileText size={13} /> PDF / print</Button></div></Card>
    <Card><DataTable headers={['Report', 'Type', 'Range', 'Format', 'Schedule', 'Last run', '']} rows={db.reports.map(r => [r.name, r.type, r.range, r.format, r.schedule, fmtDate(r.lastRun), <Button key="a" size="sm" variant="ghost" onClick={() => setEditing({ ...r })}>Edit</Button>])} empty="No saved reports." /></Card>
    <Modal open={!!editing} onOpenChange={v => !v && setEditing(null)} title="Saved report configuration" footer={<><Button onClick={() => setEditing(null)}>Cancel</Button><Button variant="primary" onClick={() => { if (!editing?.name) return; mutate(d => { const i = d.reports.findIndex(r => r.id === editing.id); if (i >= 0) d.reports[i] = editing; else d.reports.unshift(editing); }, { action: 'REPORT_SAVED', resource: editing.id }); setEditing(null); }}>Save</Button></>}>{editing && <div className="grid gap-4 md:grid-cols-2"><Field label="Report name"><Input value={editing.name} onChange={e => setEditing({ ...editing, name: e.target.value })} /></Field><Field label="Type"><Select value={editing.type} onValueChange={v => setEditing({ ...editing, type: v })} options={['Sales', 'Customers', 'Inventory', '3D engagement'].map(v => ({ value: v, label: v }))} /></Field><Field label="Range"><Input value={editing.range} onChange={e => setEditing({ ...editing, range: e.target.value })} /></Field><Field label="Format"><Select value={editing.format} onValueChange={v => setEditing({ ...editing, format: v as ReportConfig['format'] })} options={['CSV', 'XLSX', 'PDF'].map(v => ({ value: v, label: v }))} /></Field><Field label="Schedule" className="md:col-span-2"><Input value={editing.schedule} onChange={e => setEditing({ ...editing, schedule: e.target.value })} placeholder="Manual / Mondays 09:00" /></Field></div>}</Modal>
  </div>;
}

interface ChatMessage { role: 'user' | 'assistant'; text: string; sources?: string; at: string }

export function Assistant() {
  const { db, session } = useAppStore();
  const [messages, setMessages] = useState<ChatMessage[]>([{ role: 'assistant', text: 'WHELL Intelligence is ready. I answer from stored workspace data only. Ask about sales, inventory, reviews, 3D readiness or launch campaigns.', sources: `Dataset: ${db.products.length} products · ${db.orders.length} demo orders · last 30 days`, at: new Date().toISOString() }]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const ask = (q: string) => {
    if (!q.trim()) return;
    setThinking(true); setMessages(m => [...m, { role: 'user', text: q, at: new Date().toISOString() }]); setInput('');
    setTimeout(() => { const { text, sources } = answer(q, db); setMessages(m => [...m, { role: 'assistant', text, sources, at: new Date().toISOString() }]); setThinking(false); }, 420);
  };
  return <div className="animate-in"><PageHeader eyebrow="Intelligence / AI" title="WHELL Intelligence" description="Optional, permission-aware assistant. Responses are grounded in local business data; no API key is exposed to this browser." actions={<Badge tone="info">Local grounded mode</Badge>} />
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]"><Card className="flex h-[640px] flex-col overflow-hidden"><div className="flex items-center gap-3 border-b border-[var(--border)] px-5 py-3"><span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent)] text-[#101113]"><Bot size={16} /></span><div><p className="text-xs font-semibold">WHELL Intelligence</p><p className="text-[10px] text-[var(--faint)]">Role: {session?.role} · drafts only</p></div><Badge tone="success" className="ml-auto">Grounded</Badge></div>
      <div className="flex-1 space-y-4 overflow-y-auto p-5">{messages.map((m, i) => <div key={i} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}><div className={`max-w-[85%] rounded-xl border px-4 py-3 text-xs leading-relaxed ${m.role === 'user' ? 'border-[var(--accent)]/30 bg-[rgba(232,255,101,.07)]' : 'border-[var(--border)] bg-[var(--surface-2)]'}`}><p className="whitespace-pre-wrap">{m.text}</p>{m.sources && <p className="mt-3 border-t border-[var(--border)] pt-2 font-mono text-[9px] text-[var(--faint)]">Source: {m.sources}</p>}</div></div>)}{thinking && <p className="text-xs text-[var(--muted)]">Analysing stored records…</p>}</div>
      <div className="border-t border-[var(--border)] p-4"><div className="flex gap-2"><Input value={input} onChange={e => setInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && ask(input)} placeholder="Ask about sales, stock, 3D assets…" /><Button variant="primary" onClick={() => ask(input)}><Send size={14} /></Button></div><p className="mt-2 text-[9px] text-[var(--faint)]">AI cannot change prices, refunds, stock, publishing or campaigns. Output is draft until reviewed.</p></div></Card>
      <div className="space-y-4"><Card><CardHeader title="Suggested questions" /><div className="space-y-2 p-3">{['Which sneaker sold the most?', 'Which shoe sizes are running out?', 'Which products are missing 3D assets?', 'Summarize review feedback', 'Suggest a launch campaign', 'Draft a product description'].map(q => <button key={q} onClick={() => ask(q)} className="block w-full rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-2.5 text-left text-[11px] hover:border-[var(--border-strong)]">{q}</button>)}</div></Card>
      <Card><CardHeader title="Safeguards" /><div className="space-y-2 p-4 text-[10px] leading-relaxed text-[var(--muted)]"><p className="flex gap-2"><ShieldCheck size={13} className="shrink-0 text-[#22C55E]" />No API keys in frontend</p><p className="flex gap-2"><ShieldCheck size={13} className="shrink-0 text-[#22C55E]" />Approved data tools only</p><p className="flex gap-2"><ShieldCheck size={13} className="shrink-0 text-[#22C55E]" />Sources and range shown</p><p className="flex gap-2"><Sparkles size={13} className="shrink-0 text-[var(--accent)]" />Generated copy stays in draft</p></div></Card></div></div>
  </div>;
}

function answer(q: string, db: ReturnType<typeof useAppStore.getState>['db']): { text: string; sources: string } {
  const query = q.toLowerCase();
  const source = `Local development dataset · ${db.orders.length} orders · ${db.products.length} products · ${fmtDate(new Date().toISOString())}`;
  if (query.includes('sold') || query.includes('best')) {
    const sales = groupSales(db, db.orders, 'product').slice(0, 3);
    return { text: `Based on recorded order items:\n${sales.map((s, i) => `${i + 1}. ${s.label} — ${s.count} units, ${inr(s.value)}`).join('\n')}\n\nThis reflects stored orders only; no live sales are fabricated.`, sources: source };
  }
  if (query.includes('running out') || query.includes('restock')) {
    const low = db.products.flatMap(p => p.variants.filter(v => v.stock < 5).map(v => `${p.name} · ${v.size}: ${v.stock} available (${v.incoming} incoming)`));
    return { text: low.length ? `Confirmed low-stock variants (available stock, not a forecast):\n${low.slice(0, 8).join('\n')}` : 'No variants are currently below the low-stock threshold.', sources: source };
  }
  if (query.includes('3d') || query.includes('missing')) {
    const missing = db.products.filter(p => p.model.status === 'NONE').map(p => p.name);
    return { text: missing.length ? `${missing.length} product(s) have no validated GLB model:\n${missing.join('\n')}\n\nThe 3D Studio validates GLB format, mesh count and triangles before assigning an asset.` : 'All products have a validated 3D model.', sources: source };
  }
  if (query.includes('review') || query.includes('feedback')) {
    const approved = db.reviews.filter(r => r.status === 'APPROVED');
    const avg = approved.length ? (approved.reduce((s, r) => s + r.rating, 0) / approved.length).toFixed(1) : 'n/a';
    const themes = approved.slice(0, 3).map(r => `“${r.title}” (${r.rating}★): ${r.body}`).join('\n');
    return { text: `Average rating from ${approved.length} approved reviews: ${avg}★.\n\nRepresentative feedback:\n${themes || 'No approved reviews recorded.'}\n\nNegative reviews remain visible if genuine.`, sources: source };
  }
  if (query.includes('campaign') || query.includes('launch')) {
    const drop = db.drops[0];
    return { text: `Draft campaign idea for ${drop?.name || 'the next drop'}:\n\nSubject: ${drop?.name || 'DROP'} — the next chapter is here\nBody: FIT RAT returns with story-led design and collector details. Explore the collection, choose your size and leave a legacy.\nAudience: consenting early-access and waitlist members only.\n\nDraft only — requires authorized review before scheduling or sending.`, sources: source };
  }
  if (query.includes('description')) {
    return { text: 'Draft product description (review before use):\n\nA story-driven collectible from WHELL’s FIT RAT collection. Built with an engineered mesh upper, considered cushioning and a stable rubber outsole, it turns everyday movement into something worth remembering. Inspired by Indian heritage and global craftsmanship.', sources: 'Product field patterns from the local catalog · draft copy only' };
  }
  if (query.includes('revenue') || query.includes('decrease')) {
    const kpis = computeKPIs(db, '30d');
    return { text: `Recorded 30-day gross sales: ${kpis[0].value}; net revenue: ${kpis[1].value}; orders: ${kpis[2].value}.\n\nThe assistant cannot infer external causes without additional data. Check channel mix, discounts, refund rate and inventory availability for context. Correlation in analytics is not proof of causation.`, sources: `${source} · last 30 days` };
  }
  return { text: 'I can answer from stored products, orders, inventory, reviews, 3D readiness and campaigns. Try asking which sneaker sold most, which sizes are running out, which products miss 3D assets, or for a draft campaign.', sources: source };
}
