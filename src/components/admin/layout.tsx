"use client";
import { useEffect, useMemo, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate } from '@/components/admin/router';
import {
  LayoutDashboard, Radio, Package, Layers3, Boxes, ShoppingCart, RotateCcw, Users, Box, Palette,
  Images, PanelsTopLeft, Rocket, Megaphone, TicketPercent, Mail, Star, UserRoundCheck, BarChart3,
  FileBarChart, Sparkles, UserCog, ShieldCheck, PlugZap, ScrollText, Settings as SettingsIcon,
  Search, Bell, Plus, ExternalLink, Sun, Moon, Monitor, ChevronDown, LogOut, Menu,
  PanelLeftClose, PanelLeftOpen, CheckCheck, CircleAlert,
} from 'lucide-react';
import { useAuth } from '@/stores/auth-store';
import { can, useAppStore } from '@/stores/admin-store';
import { Badge, Breadcrumb, Button, Dropdown, Select, Tip, inputClass } from '@/components/admin/ui';
import { fmtDateTime } from '@/lib/admin/data';

const navGroups = [
  { label: 'OVERVIEW', items: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, perm: 'analytics.read' },
    { to: '/live', label: 'Live activity', icon: Radio, perm: 'analytics.read' },
  ]},
  { label: 'COMMERCE', items: [
    { to: '/products', label: 'Products', icon: Package, perm: 'products.read' },
    { to: '/collections', label: 'Collections', icon: Layers3, perm: 'collections.read' },
    { to: '/inventory', label: 'Inventory', icon: Boxes, perm: 'inventory.read' },
    { to: '/orders', label: 'Orders', icon: ShoppingCart, perm: 'orders.read' },
    { to: '/returns', label: 'Returns & refunds', icon: RotateCcw, perm: 'returns.read' },
    { to: '/customers', label: 'Customers', icon: Users, perm: 'customers.read' },
  ]},
  { label: 'CREATIVE STUDIO', items: [
    { to: '/studio/3d', label: '3D Studio', icon: Box, perm: 'products.read' },
    { to: '/studio/layers', label: 'Layer Editor', icon: Layers3, perm: 'products.read' },
    { to: '/studio/gallery', label: 'Gallery Manager', icon: Images, perm: 'products.read' },
    { to: '/studio/themes', label: 'Theme Studio', icon: Palette, perm: 'products.read' },
    { to: '/media', label: 'Media Library', icon: Images, perm: 'media.read' },
    { to: '/website', label: 'Website Builder', icon: PanelsTopLeft, perm: 'website.read' },
    { to: '/drops', label: 'Drop Manager', icon: Rocket, perm: 'drops.read' },
  ]},
  { label: 'GROWTH', items: [
    { to: '/marketing', label: 'Marketing', icon: Megaphone, perm: 'campaigns.read' },
    { to: '/discounts', label: 'Discounts', icon: TicketPercent, perm: 'discounts.read' },
    { to: '/campaigns', label: 'Campaigns', icon: Mail, perm: 'campaigns.read' },
    { to: '/reviews', label: 'Reviews', icon: Star, perm: 'reviews.read' },
    { to: '/segments', label: 'Customer segments', icon: UserRoundCheck, perm: 'customers.read' },
  ]},
  { label: 'INTELLIGENCE', items: [
    { to: '/analytics', label: 'Analytics', icon: BarChart3, perm: 'analytics.read' },
    { to: '/reports', label: 'Reports', icon: FileBarChart, perm: 'reports.read' },
    { to: '/assistant', label: 'AI Assistant', icon: Sparkles, perm: 'analytics.read' },
  ]},
  { label: 'ADMINISTRATION', items: [
    { to: '/team', label: 'Team members', icon: UserCog, perm: 'users.manage' },
    { to: '/roles', label: 'Roles & permissions', icon: ShieldCheck, perm: 'users.manage' },
    { to: '/integrations', label: 'Integrations', icon: PlugZap, perm: 'integrations.read' },
    { to: '/automations', label: 'Automations', icon: Sparkles, perm: 'automations.read' },
    { to: '/audit', label: 'Activity logs', icon: ScrollText, perm: 'audit.read' },
    { to: '/settings', label: 'Settings', icon: SettingsIcon, perm: 'settings.read' },
  ]},
];

const pageNames: Record<string, string[]> = {
  '/': ['Overview', 'Dashboard'], '/live': ['Overview', 'Live activity'], '/products': ['Commerce', 'Products'],
  '/collections': ['Commerce', 'Collections'], '/inventory': ['Commerce', 'Inventory'], '/orders': ['Commerce', 'Orders'],
  '/returns': ['Commerce', 'Returns & refunds'], '/customers': ['Commerce', 'Customers'],
  '/studio/3d': ['Creative studio', '3D Studio'], '/studio/layers': ['Creative studio', 'Layer editor'],
  '/studio/gallery': ['Creative studio', 'Gallery manager'], '/studio/themes': ['Creative studio', 'Theme studio'],
  '/media': ['Creative studio', 'Media library'], '/website': ['Creative studio', 'Website builder'],
  '/drops': ['Creative studio', 'Drop manager'], '/analytics': ['Intelligence', 'Analytics'],
  '/reports': ['Intelligence', 'Reports'], '/assistant': ['Intelligence', 'WHELL Intelligence'],
  '/team': ['Administration', 'Team members'], '/roles': ['Administration', 'Roles & permissions'],
  '/integrations': ['Administration', 'Integrations'], '/audit': ['Administration', 'Activity logs'],
  '/settings': ['Administration', 'Settings'], '/automations': ['Administration', 'Automations'],
};

export function ThemeController() {
  const pref = useAppStore(s => s.db.preferences.theme);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => document.documentElement.dataset.adminTheme = pref === 'system' ? (mq.matches ? 'dark' : 'light') : pref;
    apply(); mq.addEventListener('change', apply); return () => mq.removeEventListener('change', apply);
  }, [pref]);
  return null;
}

function CommandPalette({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState('');
  const navigate = useNavigate();
  const { db, session } = useAppStore();
  useEffect(() => { if (open) setQ(''); }, [open]);
  const results = useMemo(() => {
    const term = q.toLowerCase().trim();
    const pages = navGroups.flatMap(g => g.items.map(i => ({ label: i.label, sub: g.label, href: i.to, perm: i.perm, icon: i.icon })))
      .filter(i => can(session, i.perm) && (!term || `${i.label} ${i.sub}`.toLowerCase().includes(term)))
      .map(i => ({ ...i, type: 'Page' }));
    const products = db.products.filter(p => !term || `${p.name} ${p.sku}`.toLowerCase().includes(term)).filter(() => can(session, 'products.read')).map(p => ({ label: p.name, sub: p.sku, href: `/products?open=${p.id}`, perm: 'products.read', icon: Package, type: 'Product' }));
    const orders = db.orders.filter(o => !term || `${o.number} ${o.customerName}`.toLowerCase().includes(term)).filter(() => can(session, 'orders.read')).map(o => ({ label: o.number, sub: o.customerName, href: `/orders?open=${o.id}`, perm: 'orders.read', icon: ShoppingCart, type: 'Order' }));
    const customers = db.customers.filter(c => !term || `${c.name} ${c.email}`.toLowerCase().includes(term)).filter(() => can(session, 'customers.read')).map(c => ({ label: c.name, sub: c.email, href: '/customers', perm: 'customers.read', icon: Users, type: 'Customer' }));
    const collections = db.collections.filter(c => !term || c.name.toLowerCase().includes(term)).filter(() => can(session, 'collections.read')).map(c => ({ label: c.name, sub: 'Collection', href: '/collections', perm: 'collections.read', icon: Layers3, type: 'Collection' }));
    const commands = [
      { label: 'Create product', sub: 'Command', href: '/products?new=1', perm: 'products.create', icon: Plus, type: 'Command' },
      { label: 'Create discount', sub: 'Command', href: '/discounts?new=1', perm: 'discounts.create', icon: TicketPercent, type: 'Command' },
      { label: 'Create campaign', sub: 'Command', href: '/campaigns?new=1', perm: 'campaigns.create', icon: Mail, type: 'Command' },
      { label: 'Open notification center', sub: 'Command', href: '/notifications', perm: 'analytics.read', icon: Bell, type: 'Command' },
    ].filter(c => can(session, c.perm) && (!term || c.label.toLowerCase().includes(term)));
    return [...commands, ...pages, ...products, ...orders, ...customers, ...collections].slice(0, 24);
  }, [q, db, session]);
  if (!open) return null;
  return <div className="fixed inset-0 z-[120] flex items-start justify-center bg-black/60 px-4 pt-[12vh] backdrop-blur-[2px]" onMouseDown={onClose}>
    <div className="w-full max-w-xl overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface)] shadow-2xl" onMouseDown={e => e.stopPropagation()}>
      <div className="flex items-center gap-3 border-b border-[var(--border)] px-4 py-3"><Search size={17} className="text-[var(--muted)]" /><input autoFocus value={q} onChange={e => setQ(e.target.value)} placeholder="Search products, orders, pages, commands…" className="flex-1 bg-transparent text-sm outline-none placeholder:text-[var(--faint)]" /><kbd className="kbd">ESC</kbd></div>
      <div className="max-h-[52vh] overflow-y-auto p-2">
        {results.length === 0 && <div className="px-4 py-10 text-center text-sm text-[var(--muted)]">No authorized results for “{q}”.</div>}
        {results.map((r, i) => { const Icon = r.icon; return <button key={i} onClick={() => { navigate(r.href); onClose(); }} className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left transition hover:bg-[var(--surface-2)]">
          <span className="flex h-8 w-8 items-center justify-center rounded-md border border-[var(--border)] bg-[var(--surface-2)] text-[var(--muted)]"><Icon size={15} /></span>
          <span className="min-w-0 flex-1"><span className="block truncate text-sm text-[var(--text)]">{r.label}</span><span className="block truncate text-[11px] text-[var(--faint)]">{r.sub}</span></span>
          <Badge>{r.type}</Badge>
        </button>; })}
      </div>
      <div className="flex items-center gap-3 border-t border-[var(--border)] px-4 py-2 text-[10px] text-[var(--faint)]"><span><kbd className="kbd">↵</kbd> open</span><span><kbd className="kbd">ESC</kbd> close</span><span className="ml-auto">Only authorized results shown</span></div>
    </div>
  </div>;
}

export function AppShell({ children }: { children?: React.ReactNode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { db, session, logout, setPreference, mutate } = useAppStore();
  const unifiedLogout = useAuth(s => s.logout);
  const handleLogout = async () => {
    logout();
    await unifiedLogout();
    window.location.replace('/login');
  };
  const [collapsed, setCollapsed] = useState(() => (typeof window !== 'undefined' ? window.localStorage.getItem('whell-sidebar') : null) === 'collapsed');
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifFilter, setNotifFilter] = useState('All');
  const unread = db.notifications.filter(n => !n.read).length;

  useEffect(() => { localStorage.setItem('whell-sidebar', collapsed ? 'collapsed' : 'expanded'); }, [collapsed]);
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(true); }
      if (e.key === 'Escape') { setPaletteOpen(false); setNotifOpen(false); }
    };
    window.addEventListener('keydown', handler); return () => window.removeEventListener('keydown', handler);
  }, []);
  useEffect(() => { setMobileOpen(false); }, [location.pathname]);
  useEffect(() => {
    const sync = (e: StorageEvent) => { if (e.key === 'whell-command-center-v1' && e.newValue) window.location.reload(); };
    window.addEventListener('storage', sync); return () => window.removeEventListener('storage', sync);
  }, []);

  const crumbs = pageNames[location.pathname] || (location.pathname.startsWith('/products/') ? ['Commerce', 'Products', 'Product editor'] : ['Workspace', 'Page']);
  const lowStock = db.products.flatMap(p => p.variants.filter(v => v.stock < 5)).length;

  return <div className="flex h-screen overflow-hidden bg-[var(--bg)] text-[var(--text)]">
    {mobileOpen && <div className="fixed inset-0 z-40 bg-black/60 lg:hidden" onClick={() => setMobileOpen(false)} />}
    <aside className={`${collapsed ? 'sidebar-collapsed w-[64px]' : 'w-[236px]'} ${mobileOpen ? 'fixed inset-y-0 left-0 z-50 flex' : 'hidden'} shrink-0 flex-col border-r border-[var(--border)] bg-[var(--sidebar)] transition-[width] duration-200 lg:sticky lg:top-0 lg:flex lg:h-screen`}>
      <div className={`flex h-[62px] items-center border-b border-[var(--border)] ${collapsed ? 'justify-center px-2' : 'justify-between px-4'}`}>
        <Link to="/" className="flex items-center gap-2.5 overflow-hidden">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] bg-[var(--accent)] font-display text-sm font-bold text-[var(--accent-text)]">W</span>
          {!collapsed && <span className="min-w-0"><span className="block font-display text-[15px] font-bold tracking-tight text-[var(--text)]">WHELL</span><span className="block text-[11px] font-medium text-[var(--faint)]">Command Center</span></span>}
        </Link>
        {!collapsed && <Button size="icon" variant="ghost" aria-label="Collapse sidebar" onClick={() => setCollapsed(true)} className="h-8 w-8"><PanelLeftClose size={15} /></Button>}
      </div>
      <div className="flex-1 overflow-y-auto px-2.5 py-3">
        {navGroups.map(group => {
          const items = group.items.filter(i => can(session, i.perm));
          if (!items.length) return null;
          return <div key={group.label} className="mb-4">
            <p className="nav-group-label mb-1.5 px-2.5 text-[11px] font-semibold tracking-[0.06em] text-[var(--faint)]">{group.label}</p>
            <div className="space-y-0.5">{items.map(item => <NavLink key={item.to} to={item.to} end={item.to === '/'} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`} title={collapsed ? item.label : undefined}>
              <item.icon size={15} className="shrink-0" /><span className="nav-label truncate">{item.label}</span>{item.to === '/orders' && db.orders.filter(o => ['PENDING', 'PROCESSING'].includes(o.fulfillmentStatus)).length > 0 && <span className="nav-label ml-auto h-1.5 w-1.5 rounded-full bg-[var(--warning)]" />}
            </NavLink>)}</div>
          </div>;
        })}
      </div>
      {!collapsed && <div className="border-t border-[var(--border-subtle)] p-3">
        <div className="rounded-[10px] border border-[var(--border-subtle)] bg-[var(--bg-secondary)] p-3">
          <p className="text-[11px] font-medium text-[var(--faint)]">Workspace mode</p>
          <p className="mt-0.5 text-[13px] font-medium text-[var(--text)]">Local development seed</p>
          <p className="mt-1 text-[11px] leading-relaxed text-[var(--muted)]">Demo records only. Connect the API for production data.</p>
        </div>
      </div>}
      <button onClick={() => setCollapsed(!collapsed)} aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'} className="hidden h-10 items-center justify-center border-t border-[var(--border-subtle)] text-[var(--faint)] transition hover:bg-[var(--surface-hover)] hover:text-[var(--text)] lg:flex">{collapsed ? <PanelLeftOpen size={16} /> : <span className="text-[12px] font-medium">Collapse sidebar</span>}</button>
    </aside>

    <div className="flex min-w-0 flex-1 flex-col">
      <header className="sticky top-0 z-30 flex h-[62px] shrink-0 items-center gap-3 border-b border-[var(--border-subtle)] bg-[var(--bg)]/95 px-4 backdrop-blur-sm md:px-6">
        <Button size="icon" variant="ghost" aria-label="Open navigation menu" className="lg:hidden" onClick={() => setMobileOpen(true)}><Menu size={19} /></Button>
        <div className="hidden min-w-0 md:block"><Breadcrumb items={['WHELL', ...crumbs]} /></div>
        <Button size="icon" variant="secondary" aria-label="Search" onClick={() => setPaletteOpen(true)} className="ml-auto md:hidden"><Search size={16} /></Button>
        <button onClick={() => setPaletteOpen(true)} className="ml-auto hidden h-[36px] w-64 items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--bg-secondary)] px-3 text-[13px] text-[var(--faint)] transition hover:border-[var(--border-strong)] hover:text-[var(--muted)] md:flex xl:w-80"><Search size={14} /><span className="flex-1 text-left">Search anything…</span><kbd className="kbd">⌘ K</kbd></button>
        <Select value="" onValueChange={v => v && navigate(`/?range=${v}`)} options={[{ value: '7d', label: 'Last 7 days' }, { value: '30d', label: 'Last 30 days' }, { value: '90d', label: 'Last 90 days' }, { value: '365d', label: 'This year' }]} placeholder="Date range" className="hidden h-[36px] w-[136px] py-1.5 text-[12px] xl:flex" />
        <Tip label="Notifications"><Button size="icon" variant="secondary" aria-label="Notifications" onClick={() => setNotifOpen(!notifOpen)} className="relative"><Bell size={16} />{unread > 0 && <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--error)] px-1 font-mono text-[10px] font-semibold text-[#101110]">{unread}</span>}</Button></Tip>
        {notifOpen && <div className="absolute right-4 top-[56px] z-[130] w-[360px] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[12px] border border-[var(--border)] bg-[var(--surface-elevated)] shadow-2xl">
          <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3"><h3 className="font-display text-[14px] font-semibold">Notifications</h3><button onClick={() => mutate(d => d.notifications.forEach(n => n.read = true))} className="flex items-center gap-1 text-[12px] font-medium text-[var(--accent)] hover:underline"><CheckCheck size={13} /> Mark all read</button></div>
          <div className="flex gap-1 border-b border-[var(--border-subtle)] px-3 py-2">{['All', 'Unread', 'Orders', 'Inventory'].map(f => <button key={f} onClick={() => setNotifFilter(f)} className={`rounded-[6px] px-2.5 py-1 text-[11px] font-medium transition ${notifFilter === f ? 'bg-[var(--surface-hover)] text-[var(--accent)]' : 'text-[var(--muted)] hover:text-[var(--text)]'}`}>{f}</button>)}</div>
          <div className="max-h-[330px] overflow-y-auto">{db.notifications.filter(n => notifFilter === 'All' || (notifFilter === 'Unread' ? !n.read : n.category === notifFilter)).slice(0, 12).map(n => <button key={n.id} onClick={() => { mutate(d => { const item = d.notifications.find(x => x.id === n.id); if (item) item.read = true; }); if (n.href) navigate(n.href); setNotifOpen(false); }} className={`flex w-full gap-3 border-b border-[var(--border-subtle)] px-4 py-3 text-left transition hover:bg-[var(--surface-hover)] ${n.read ? 'opacity-60' : ''}`}>
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.priority === 'HIGH' ? 'bg-[var(--error)]' : n.priority === 'NORMAL' ? 'bg-[var(--info)]' : 'bg-[var(--faint)]'}`} />
            <span className="min-w-0"><span className="block text-[13px] font-medium text-[var(--text)]">{n.title}</span><span className="block truncate text-[12px] text-[var(--muted)]">{n.body}</span><span className="mt-1 block text-[11px] text-[var(--faint)]">{n.category} · {fmtDateTime(n.at)}</span></span>
          </button>)}</div>
          <button onClick={() => { navigate('/notifications'); setNotifOpen(false); }} className="w-full py-2.5 text-center text-[12px] font-medium text-[var(--accent)] transition hover:bg-[var(--surface-hover)]">Open notification center</button>
        </div>}
        <Dropdown trigger={<Button size="sm" variant="primary"><Plus size={14} /><span className="hidden sm:inline">Quick create</span></Button>} items={[
          { label: 'New product', icon: <Package size={13} />, onSelect: () => navigate('/products?new=1'), disabled: !can(session, 'products.create') },
          { label: 'New collection', icon: <Layers3 size={13} />, onSelect: () => navigate('/collections?new=1'), disabled: !can(session, 'collections.create') },
          { label: 'New discount', icon: <TicketPercent size={13} />, onSelect: () => navigate('/discounts?new=1'), disabled: !can(session, 'discounts.create') },
          { label: 'New campaign', icon: <Mail size={13} />, onSelect: () => navigate('/campaigns?new=1'), disabled: !can(session, 'campaigns.create') },
          { label: 'New workflow', icon: <Sparkles size={13} />, onSelect: () => navigate('/automations?new=1'), disabled: !can(session, 'automations.create') },
        ]} />
        <Tip label="View live website"><a href="/" target="_blank" rel="noreferrer" aria-label="View live website" className="btn btn-secondary btn-icon hidden sm:inline-flex"><ExternalLink size={15} /></a></Tip>
        <Dropdown trigger={<Button size="icon" variant="secondary" aria-label="Switch theme">{db.preferences.theme === 'light' ? <Sun size={16} /> : db.preferences.theme === 'system' ? <Monitor size={16} /> : <Moon size={16} />}</Button>} items={[
          { label: 'Dark', icon: <Moon size={13} />, onSelect: () => setPreference('theme', 'dark') },
          { label: 'Light', icon: <Sun size={13} />, onSelect: () => setPreference('theme', 'light') },
          { label: 'System', icon: <Monitor size={13} />, onSelect: () => setPreference('theme', 'system') },
        ]} />
        <Dropdown trigger={<button aria-label="Account menu" className="flex h-[36px] items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface-elevated)] py-1 pl-1 pr-2 transition hover:border-[var(--border-strong)] hover:bg-[var(--surface-hover)]"><span className="flex h-6 w-6 items-center justify-center rounded-[6px] bg-[var(--accent)] font-display text-[11px] font-bold text-[var(--accent-text)]">{(session?.name || 'A').slice(0, 1)}</span><ChevronDown size={13} className="text-[var(--muted)]" /></button>} items={[
          { label: session?.name || 'Admin', disabled: true },
          { label: (session?.role || 'Role').replace(/_/g, ' '), disabled: true },
          { label: 'Notification preferences', icon: <Bell size={13} />, onSelect: () => navigate('/settings') },
          { label: 'Account settings', icon: <SettingsIcon size={13} />, onSelect: () => navigate('/settings') },
          { label: 'Secure logout', icon: <LogOut size={13} />, danger: true, onSelect: handleLogout },
        ]} />
      </header>
      <main className="flex-1 overflow-y-auto"><div className="mx-auto max-w-[1600px] px-4 py-6 md:px-7 md:py-8">
        {lowStock > 0 && location.pathname === '/' && <div className="mb-5 flex items-center gap-2 rounded-lg border border-[rgba(245,158,11,.25)] bg-[rgba(245,158,11,.07)] px-4 py-2.5 text-xs text-[#F59E0B]"><CircleAlert size={14} /> {lowStock} variant{lowStock > 1 ? 's' : ''} below the low-stock threshold.</div>}
        {children}
      </div></main>
    </div>
    <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} />
  </div>;
}

export function LoginGate() {
  const { session, login, db } = useAppStore();
  const [name, setName] = useState('Aanya Kapoor');
  const [email, setEmail] = useState('aanya@whell.test');
  const [role, setRole] = useState('SUPER_ADMIN');
  const [error, setError] = useState('');
  if (session) return <ThemeController />;
  return <div className="flex min-h-screen items-center justify-center bg-[var(--bg)] p-5">
    <div className="w-full max-w-md"><div className="mb-8 text-center"><div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-[var(--accent)] font-display text-xl font-bold text-[#101113]">W</div><h1 className="font-display text-2xl font-semibold">WHELL Command Center</h1><p className="mt-1 text-sm text-[var(--muted)]">Complete control. One command center.</p></div>
      <form onSubmit={e => { e.preventDefault(); if (!name.trim() || !email.includes('@')) { setError('Enter a valid name and email.'); return; } login(name.trim(), email.trim(), role); }} className="card space-y-4 p-6">
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3 text-[11px] leading-relaxed text-[var(--muted)]"><strong className="text-[var(--text)]">Local workspace.</strong> This build runs against an explicitly labelled development seed dataset in your browser. Production login, MFA, rate limiting and HTTP-only sessions are provided by the Express API described in the README.</div>
        <label className="block space-y-1.5"><span className="text-xs text-[var(--muted)]">Display name</span><input className={inputClass} value={name} onChange={e => setName(e.target.value)} /></label>
        <label className="block space-y-1.5"><span className="text-xs text-[var(--muted)]">Email</span><input className={inputClass} type="email" value={email} onChange={e => setEmail(e.target.value)} /></label>
        <label className="block space-y-1.5"><span className="text-xs text-[var(--muted)]">Local demo role</span><select className={inputClass} value={role} onChange={e => setRole(e.target.value)}>{Object.keys(useAppStore.getState().db.team.length ? { SUPER_ADMIN: 1, STORE_MANAGER: 1, CREATIVE_DIRECTOR: 1, INVENTORY_MANAGER: 1, ORDER_MANAGER: 1, MARKETING_MANAGER: 1, CUSTOMER_SUPPORT: 1, ANALYST: 1 } : {}).map(r => <option key={r}>{r}</option>)}</select></label>
        {error && <p className="text-xs text-[var(--error)]">{error}</p>}
        <Button type="submit" variant="primary" className="w-full">Enter workspace</Button>
        <p className="text-center font-mono text-[9px] text-[var(--faint)]">{db.products.length} products · {db.orders.length} demo orders · no production records</p>
      </form>
    </div>
  </div>;
}
