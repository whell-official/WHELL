"use client";
import { useMemo, useState } from 'react';
import { useNavigate, useSearchParams, Link } from '@/components/admin/router';
import { Area, AreaChart, Bar, BarChart, CartesianGrid, Cell, Funnel, FunnelChart, LabelList, Pie, PieChart, ResponsiveContainer, Tooltip as ChartTip, XAxis, YAxis } from 'recharts';
import { ArrowUpRight, Download, GripVertical, EyeOff, Plus, ChevronUp, ChevronDown } from 'lucide-react';
import { useAppStore } from '@/stores/admin-store';
import { computeKPIs, funnel, groupSales, revenueByDay, type RangeKey } from '@/lib/admin/analytics';
import { downloadText, fmtDateTime, inr } from '@/lib/admin/data';
import { Badge, Button, Card, CardHeader, Dropdown, Modal, PageHeader, Select, StatDelta, StatusBadge } from '@/components/admin/ui';

const WIDGETS = [
  { id: 'kpis', name: 'KPI overview' }, { id: 'revenue', name: 'Revenue over time' }, { id: 'orders', name: 'Orders over time' },
  { id: 'products', name: 'Sales by product' }, { id: 'collections', name: 'Sales by collection' },
  { id: 'channels', name: 'Sales channel & payment' }, { id: 'funnel', name: 'Website conversion funnel' },
  { id: 'inventory', name: 'Inventory movement' }, { id: 'activity', name: 'Live activity feed' },
];
const RANGES = [{ value: 'today', label: 'Today' }, { value: 'yesterday', label: 'Yesterday' }, { value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: 'month', label: 'This month' }, { value: 'year', label: 'This year' }, { value: 'all', label: 'All time' }];

function Sparkline({ data }: { data: number[] }) {
  return <ResponsiveContainer width="100%" height={36}><AreaChart data={data.map((v, i) => ({ i, v }))}><defs><linearGradient id={`sg-${data.length}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#C8F45A" stopOpacity={.28} /><stop offset="100%" stopColor="#C8F45A" stopOpacity={0} /></linearGradient></defs><Area type="monotone" dataKey="v" stroke="#C8F45A" strokeWidth={1.5} fill={`url(#sg-${data.length})`} dot={false} /></AreaChart></ResponsiveContainer>;
}
const tooltipStyle = { background: 'var(--surface-2)', border: '1px solid var(--border)', borderRadius: 8, fontSize: 11, color: 'var(--text)' };

export default function Dashboard() {
  const { db, setPreference } = useAppStore();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const range = (params.get('range') || '30d') as RangeKey;
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [addOpen, setAddOpen] = useState(false);
  const widgets = db.preferences.dashboardWidgets;
  const kpis = useMemo(() => computeKPIs(db, range, customFrom, customTo), [db, range, customFrom, customTo]);
  const revenue = useMemo(() => revenueByDay(db, range, customFrom, customTo), [db, range, customFrom, customTo]);
  const byProduct = groupSales(db, db.orders.filter(o => o.createdAt.slice(0, 10) >= new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)), 'product');
  const byCollection = groupSales(db, db.orders, 'collection');
  const channels = groupSales(db, db.orders, 'channel');
  const payments = groupSales(db, db.orders, 'payment');
  const funnelData = funnel(db, range, customFrom, customTo);
  const activeOrders = db.orders.filter(o => ['PENDING', 'PROCESSING', 'PACKED', 'SHIPPED', 'OUT_FOR_DELIVERY'].includes(o.fulfillmentStatus)).slice(0, 5);

  const move = (id: string, direction: -1 | 1) => {
    const idx = widgets.indexOf(id); const next = [...widgets];
    const target = idx + direction; if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]]; setPreference('dashboardWidgets', next);
  };
  const hide = (id: string) => setPreference('dashboardWidgets', widgets.filter(w => w !== id));
  const exportReport = () => {
    const rows = [['Metric', 'Value', 'Change %', 'Range'], ...kpis.map(k => [k.label, k.value, k.change.toFixed(1), range])];
    downloadText(`whell-dashboard-${range}.csv`, rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n'));
  };
  const widgetFrame = (id: string, title: string, subtitle: string, children: React.ReactNode, span = '') => (
    <Card className={`overflow-hidden ${span}`}>
      <CardHeader title={title} subtitle={subtitle} action={<div className="flex items-center gap-0.5"><Dropdown trigger={<button className="rounded p-1 text-[var(--faint)] hover:text-[var(--text)]"><GripVertical size={14} /></button>} items={[{ label: 'Move up', icon: <ChevronUp size={13} />, onSelect: () => move(id, -1) }, { label: 'Move down', icon: <ChevronDown size={13} />, onSelect: () => move(id, 1) }, { label: 'Hide widget', icon: <EyeOff size={13} />, onSelect: () => hide(id) }]} /></div>} />
      <div className="p-5">{children}</div>
    </Card>
  );

  return <div className="animate-in">
    <PageHeader eyebrow="Executive overview" title="Command dashboard" description="A real-time view of commerce, creative readiness, and operations. All metrics are derived from stored records in this workspace." actions={<>
      <Select value={range} onValueChange={v => navigate(`/?range=${v}`)} options={RANGES} className="w-[150px]" />
      {range === 'custom' && <><input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)} className="w-[140px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-2 text-xs" /><input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)} className="w-[140px] rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-2 py-2 text-xs" /></>}
      <Button onClick={() => setAddOpen(true)}><Plus size={14} /> Widgets</Button>
      <Button variant="primary" onClick={exportReport}><Download size={14} /> Export</Button>
    </>} />
    <div className="flex items-center gap-2 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2 text-[11px] text-[var(--muted)]"><span className="font-mono text-[9px] uppercase tracking-widest text-[var(--accent)]">Demo data</span><span>Figures below are generated from clearly labelled development seed records, not production sales.</span></div>

    <div className="mt-5 grid gap-5 xl:grid-cols-2">
      {widgets.map(id => {
        if (id === 'kpis') return <div key={id} className="xl:col-span-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">{kpis.map(k => <Card key={k.key} className="group p-4 transition hover:border-[var(--border-strong)]"><div className="flex items-start justify-between"><span className="text-[11px] font-medium text-[var(--muted)]">{k.label}</span><Link to={k.href} className="text-[var(--faint)] opacity-0 transition group-hover:opacity-100"><ArrowUpRight size={13} /></Link></div><p className="mt-2 font-display text-xl font-semibold tabular">{k.value}</p><div className="mt-1 flex items-center gap-2">{k.change !== 0 ? <StatDelta value={k.change} /> : <span className="font-mono text-[10px] text-[var(--faint)]">vs. prior period</span>}<span className="truncate text-[10px] text-[var(--faint)]">{k.hint}</span></div><div className="mt-2"><Sparkline data={k.trend.length > 1 ? k.trend : [0, 1]} /></div></Card>)}</div>;
        if (id === 'revenue') return <div key={id}>{widgetFrame(id, 'Revenue over time', `${range} · gross order value`, <ResponsiveContainer width="100%" height={250}><AreaChart data={revenue}><defs><linearGradient id="revGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#E8FF65" stopOpacity={.22} /><stop offset="100%" stopColor="#E8FF65" stopOpacity={0} /></linearGradient></defs><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis tickFormatter={v => `₹${v >= 1000 ? Math.round(v / 1000) + 'k' : v}`} tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} width={48} /><ChartTip contentStyle={tooltipStyle} formatter={(v: unknown) => inr(Number(v))} /><Area type="monotone" dataKey="revenue" stroke="#E8FF65" strokeWidth={2} fill="url(#revGrad)" /></AreaChart></ResponsiveContainer>, 'xl:col-span-1')}</div>;
        if (id === 'orders') return <div key={id}>{widgetFrame(id, 'Orders over time', 'Order volume across the selected period', <ResponsiveContainer width="100%" height={250}><BarChart data={revenue}><CartesianGrid stroke="var(--border)" vertical={false} strokeDasharray="3 3" /><XAxis dataKey="label" tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} /><YAxis tick={{ fill: 'var(--faint)', fontSize: 10 }} axisLine={false} tickLine={false} width={30} allowDecimals={false} /><ChartTip contentStyle={tooltipStyle} /><Bar dataKey="orders" fill="#60A5FA" radius={[3, 3, 0, 0]} /></BarChart></ResponsiveContainer>)}</div>;
        if (id === 'products') return <div key={id}>{widgetFrame(id, 'Sales by product', 'Last 30 days · units and value', <div className="space-y-3">{byProduct.slice(0, 5).map((p, i) => <div key={p.label}><div className="mb-1 flex justify-between gap-3 text-xs"><span className="truncate">{p.label}</span><span className="font-mono text-[var(--muted)]">{inr(p.value)}</span></div><div className="h-1.5 overflow-hidden rounded-full bg-[var(--surface-3)]"><div className="h-full rounded-full" style={{ width: `${(p.value / (byProduct[0]?.value || 1)) * 100}%`, background: ['#E8FF65', '#60A5FA', '#8FD8A4', '#E9A47C', '#A78BFA'][i] }} /></div></div>)}</div>)}</div>;
        if (id === 'collections') return <div key={id}>{widgetFrame(id, 'Collection performance', 'All recorded orders', byCollection.length ? <ResponsiveContainer width="100%" height={230}><PieChart><Pie data={byCollection} dataKey="value" nameKey="label" innerRadius={55} outerRadius={85} paddingAngle={3} stroke="none">{byCollection.map((_, i) => <Cell key={i} fill={['#E8FF65', '#60A5FA', '#E9A47C', '#A78BFA'][i % 4]} />)}</Pie><ChartTip contentStyle={tooltipStyle} formatter={(v: unknown) => inr(Number(v))} /></PieChart></ResponsiveContainer> : <p className="py-16 text-center text-xs text-[var(--muted)]">No collection data.</p>)}</div>;
        if (id === 'channels') return <div key={id}>{widgetFrame(id, 'Channels & payment methods', 'Order distribution', <div className="grid gap-5 sm:grid-cols-2"><div><p className="mb-3 text-[10px] uppercase tracking-wider text-[var(--faint)]">Sales channel</p>{channels.map(c => <div key={c.label} className="mb-2 flex items-center justify-between text-xs"><span>{c.label}</span><span className="font-mono text-[var(--muted)]">{c.count} · {inr(c.value)}</span></div>)}</div><div><p className="mb-3 text-[10px] uppercase tracking-wider text-[var(--faint)]">Payment mix</p><ResponsiveContainer width="100%" height={150}><PieChart><Pie data={payments} dataKey="count" nameKey="label" outerRadius={65} stroke="none">{payments.map((_, i) => <Cell key={i} fill={['#22C55E', '#60A5FA', '#F59E0B', '#A78BFA'][i]} />)}</Pie><ChartTip contentStyle={tooltipStyle} /></PieChart></ResponsiveContainer></div></div>)}</div>;
        if (id === 'funnel') return <div key={id}>{widgetFrame(id, 'Website conversion funnel', 'Consent-appropriate tracked events', <ResponsiveContainer width="100%" height={270}><FunnelChart><ChartTip contentStyle={tooltipStyle} /><Funnel data={funnelData} dataKey="value" nameKey="label" stroke="var(--surface)" fill="#60A5FA">{funnelData.map((_, i) => <Cell key={i} fill={['#60A5FA', '#7AAFFA', '#8FB7FF', '#A9C7FA', '#C7D9F8', '#E8FF65'][i]} />)}<LabelList dataKey="label" position="right" fill="var(--muted)" fontSize={10} /><LabelList dataKey="value" position="center" fill="#101113" fontSize={11} fontWeight={600} /></Funnel></FunnelChart></ResponsiveContainer>)}</div>;
        if (id === 'inventory') return <div key={id}>{widgetFrame(id, 'Inventory readiness', 'Variant-level stock position', <div className="space-y-3">{db.products.map(p => { const stock = p.variants.reduce((s, v) => s + v.stock, 0); const low = p.variants.filter(v => v.stock < 5).length; return <div key={p.id} className="flex items-center gap-3 rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3"><img src={p.images[0]} alt="" className="h-9 w-9 rounded-md object-cover" /><div className="min-w-0 flex-1"><p className="truncate text-xs font-medium">{p.name}</p><p className="font-mono text-[10px] text-[var(--muted)]">{stock} available · {p.variants.length} variants</p></div>{low > 0 ? <Badge tone="warning">{low} low</Badge> : <Badge tone="success">Healthy</Badge>}</div>; })}</div>)}</div>;
        if (id === 'activity') return <div key={id}>{widgetFrame(id, 'Live activity', 'Authorized business events', <div className="space-y-3">{db.activity.slice(0, 6).map(a => <Link key={a.id} to={a.href || '/'} className="flex items-start gap-3 rounded-lg p-2 transition hover:bg-[var(--surface-2)]"><span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent)]" /><span className="min-w-0 flex-1"><span className="block text-xs font-medium">{a.label}</span><span className="block truncate text-[11px] text-[var(--muted)]">{a.detail}</span></span><span className="font-mono text-[9px] text-[var(--faint)]">{fmtDateTime(a.at).split(',')[0]}</span></Link>)}</div>)}</div>;
        return null;
      })}
    </div>

    <Card className="mt-5"><CardHeader title="Operations queue" subtitle="Orders requiring attention" action={<Button size="sm" variant="ghost" onClick={() => navigate('/orders')}>View all</Button>} /><div className="divide-y divide-[var(--border)]">{activeOrders.length ? activeOrders.map(o => <div key={o.id} className="flex flex-wrap items-center gap-3 px-5 py-3 text-xs"><span className="font-mono text-[var(--muted)]">{o.number}</span><span className="min-w-0 flex-1 truncate font-medium">{o.customerName}</span><span className="hidden sm:block">{o.items[0].name}</span><span className="font-mono">{inr(o.total)}</span><StatusBadge value={o.fulfillmentStatus} /><Link to={`/orders?open=${o.id}`} className="text-[var(--accent)]">Open</Link></div>) : <p className="px-5 py-8 text-center text-xs text-[var(--muted)]">No active orders.</p>}</div></Card>

    <Modal open={addOpen} onOpenChange={setAddOpen} title="Customize dashboard" description="Widgets are saved to your personal workspace layout." footer={<Button variant="primary" onClick={() => setAddOpen(false)}>Done</Button>}>
      <div className="space-y-2">{WIDGETS.map(w => <div key={w.id} className="flex items-center justify-between rounded-lg border border-[var(--border)] bg-[var(--surface-2)] px-3 py-2"><span className="text-xs">{w.name}</span>{widgets.includes(w.id) ? <Button size="sm" variant="ghost" onClick={() => hide(w.id)}><EyeOff size={13} /> Hide</Button> : <Button size="sm" variant="lime" onClick={() => setPreference('dashboardWidgets', [...widgets, w.id])}><Plus size={13} /> Add</Button>}</div>)}</div>
    </Modal>
  </div>;
}
