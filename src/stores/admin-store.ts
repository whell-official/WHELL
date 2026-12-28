import { create } from 'zustand';
import type { DBState, Session, Product, ThemeTokens, AuditLog, MediaAsset, WebsiteSettings } from '@/types/admin';
import { loadDB, STORAGE_KEY, uid } from '@/lib/admin/data';

export const ROLE_PERMISSIONS: Record<string, string[]> = {
  SUPER_ADMIN: ['*'],
  STORE_MANAGER: ['products.*', 'collections.*', 'inventory.*', 'orders.read', 'orders.update', 'customers.read', 'media.read'],
  CREATIVE_DIRECTOR: ['products.read', 'themes.*', 'media.*', 'website.*', 'drops.*', 'collections.read'],
  INVENTORY_MANAGER: ['products.read', 'inventory.*', 'suppliers.*', 'orders.read'],
  ORDER_MANAGER: ['orders.*', 'returns.*', 'customers.read', 'inventory.read', 'products.read'],
  MARKETING_MANAGER: ['discounts.*', 'campaigns.*', 'reviews.*', 'customers.read', 'analytics.read', 'reports.*'],
  CUSTOMER_SUPPORT: ['customers.*', 'orders.read', 'orders.update', 'returns.read', 'reviews.read'],
  ANALYST: ['analytics.read', 'reports.read', 'products.read', 'orders.read', 'customers.read'],
};

export function can(session: Session | null, permission: string) {
  if (!session) return false;
  const perms = session.permissions;
  if (perms.includes('*')) return true;
  const [resource, action] = permission.split('.');
  return perms.includes(permission) || perms.includes(`${resource}.*`) || (action === 'read' && perms.includes(`${resource}.read`));
}

interface AppState {
  db: DBState;
  session: Session | null;
  hydrated: boolean;
  login: (name: string, email: string, role: string) => void;
  logout: () => void;
  logAudit: (action: string, resource: string, previous?: string, next?: string, result?: AuditLog['result']) => void;
  mutate: (recipe: (draft: DBState) => void, audit?: { action: string; resource: string; previous?: string; next?: string }) => void;
  saveProduct: (product: Product, label?: string) => void;
  deleteProducts: (ids: string[]) => void;
  bulkProducts: (ids: string[], patch: Partial<Product>) => void;
  saveTheme: (productId: string, tokens: ThemeTokens, publish: boolean, label?: string) => void;
  restoreThemeVersion: (productId: string, versionId: string) => void;
  adjustStock: (productId: string, variantId: string, delta: number, reason: string) => void;
  updateOrder: (id: string, patch: Partial<DBState['orders'][number]>, label: string) => void;
  addOrderNote: (id: string, text: string) => void;
  addActivity: (type: string, label: string, detail: string, href?: string) => void;
  setPreference: <K extends keyof DBState['preferences']>(key: K, value: DBState['preferences'][K]) => void;
  publishWebsite: () => void;
  saveWebsite: (patch: Partial<WebsiteSettings>) => void;
  addMedia: (asset: MediaAsset) => void;
  resetDemo: () => void;
}

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const readSession = (): Session | null => {
  if (typeof window === 'undefined') return null;
  try { const raw = window.localStorage.getItem('whell-session'); return raw ? JSON.parse(raw) : null; } catch { return null; }
};

export const useAppStore = create<AppState>((set, get) => ({
  db: loadDB(), session: readSession(), hydrated: true,

  login: (name, email, role) => {
    const session: Session = { name, email, role, permissions: ROLE_PERMISSIONS[role] || ['analytics.read'], at: new Date().toISOString(), mode: 'LOCAL_DEMO' };
    if (typeof window !== 'undefined') window.localStorage.setItem('whell-session', JSON.stringify(session));
    get().logAudit('LOGIN', 'admin session', undefined, role, 'SUCCESS');
    set({ session });
  },
  logout: () => {
    get().logAudit('LOGOUT', 'admin session');
    if (typeof window !== 'undefined') window.localStorage.removeItem('whell-session');
    set({ session: null });
  },
  logAudit: (action, resource, previous, next, result = 'SUCCESS') => {
    const actor = get().session?.name || 'System';
    const log: AuditLog = { id: uid('au'), at: new Date().toISOString(), actor, action, resource, previous, next, ip: 'local', result };
    set(s => {
      const db = { ...s.db, auditLogs: [log, ...s.db.auditLogs].slice(0, 500) };
      if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
      return { db };
    });
  },
  mutate: (recipe, audit) => {
    const draft = clone(get().db);
    recipe(draft);
    if (audit) {
      draft.auditLogs.unshift({ id: uid('au'), at: new Date().toISOString(), actor: get().session?.name || 'System', action: audit.action, resource: audit.resource, previous: audit.previous, next: audit.next, ip: 'local', result: 'SUCCESS' });
    }
    if (typeof window !== 'undefined') window.localStorage.setItem(STORAGE_KEY, JSON.stringify(draft));
    set({ db: draft });
  },
  saveProduct: (product, label = 'Product updated') => get().mutate(d => {
    const idx = d.products.findIndex(p => p.id === product.id);
    const next = { ...product, updatedAt: new Date().toISOString(),
      versions: [{ id: uid('ver'), at: new Date().toISOString(), label, snapshot: { price: product.price, status: product.status, name: product.name, description: product.description } }, ...product.versions].slice(0, 30) };
    if (idx >= 0) d.products[idx] = next; else d.products.unshift(next);
    d.activity.unshift({ id: uid('ac'), at: next.updatedAt, type: 'product', label, detail: product.name, href: '/products' });
    d.notifications.unshift({ id: uid('nt'), title: label, body: product.name, category: 'Publishing', priority: 'NORMAL', read: false, at: next.updatedAt, href: '/products' });
  }, { action: 'PRODUCT_SAVED', resource: product.id, next: label }),
  deleteProducts: ids => get().mutate(d => { d.products = d.products.filter(p => !ids.includes(p.id)); }, { action: 'PRODUCT_DELETED', resource: ids.join(', ') }),
  bulkProducts: (ids, patch) => get().mutate(d => {
    d.products = d.products.map(p => ids.includes(p.id) ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p);
  }, { action: 'BULK_PRODUCT_UPDATE', resource: `${ids.length} products`, next: JSON.stringify(patch) }),
  saveTheme: (productId, tokens, publish, label = 'Theme saved') => get().mutate(d => {
    const existing = d.themes.find(t => t.productId === productId);
    const tokensCopy = clone(tokens);
    const version = { id: uid('thv'), tokens: tokensCopy, at: new Date().toISOString(), label };
    if (existing) {
      existing.tokens = tokensCopy; existing.updatedAt = version.at;
      existing.status = publish ? 'PUBLISHED' : 'DRAFT';
      existing.versions = [version, ...existing.versions].slice(0, 30);
    } else d.themes.push({ productId, status: publish ? 'PUBLISHED' : 'DRAFT', tokens: tokensCopy, versions: [version], updatedAt: version.at });
    d.activity.unshift({ id: uid('ac'), at: version.at, type: 'theme', label: publish ? 'Theme published' : 'Theme draft saved', detail: d.products.find(p => p.id === productId)?.name || productId, href: '/studio/themes' });
  }, { action: publish ? 'THEME_PUBLISHED' : 'THEME_DRAFT_SAVED', resource: productId, next: label }),
  restoreThemeVersion: (productId, versionId) => get().mutate(d => {
    const theme = d.themes.find(t => t.productId === productId); const version = theme?.versions.find(v => v.id === versionId);
    if (theme && version) { theme.tokens = clone(version.tokens); theme.updatedAt = new Date().toISOString(); theme.status = 'DRAFT'; }
  }, { action: 'THEME_VERSION_RESTORED', resource: productId, next: versionId }),
  adjustStock: (productId, variantId, delta, reason) => {
    const current = get().db.products.find(p => p.id === productId)?.variants.find(v => v.id === variantId);
    const before = current?.stock ?? 0;
    const after = Math.max(0, before + delta);
    get().mutate(d => {
      const product = d.products.find(p => p.id === productId); const variant = product?.variants.find(v => v.id === variantId);
      if (!variant) return;
      variant.stock = after;
      d.inventoryMovements.unshift({ id: uid('mov'), at: new Date().toISOString(), productId, variantId, delta, reason, actor: get().session?.name || 'System', stockAfter: after });
      d.activity.unshift({ id: uid('ac'), at: new Date().toISOString(), type: 'inventory', label: 'Stock adjusted', detail: `${product!.name} · ${variant.size} (${delta > 0 ? '+' : ''}${delta})`, href: '/inventory' });
      if (after < 5) d.notifications.unshift({ id: uid('nt'), title: 'Low stock alert', body: `${product!.name} · ${variant.size}: ${after} left`, category: 'Inventory', priority: 'HIGH', read: false, at: new Date().toISOString(), href: '/inventory' });
    }, { action: 'STOCK_ADJUSTED', resource: `${productId}/${variantId}`, previous: String(before), next: String(after) });
  },
  updateOrder: (id, patch, label) => get().mutate(d => {
    const order = d.orders.find(o => o.id === id); if (!order) return;
    Object.assign(order, patch);
    order.timeline.unshift({ id: uid('tl'), at: new Date().toISOString(), label });
    d.activity.unshift({ id: uid('ac'), at: new Date().toISOString(), type: 'order', label, detail: order.number, href: '/orders' });
  }, { action: 'ORDER_UPDATED', resource: id, next: label }),
  addOrderNote: (id, text) => get().mutate(d => {
    const order = d.orders.find(o => o.id === id); if (!order) return;
    order.notes.unshift({ id: uid('note'), at: new Date().toISOString(), author: get().session?.name || 'Admin', text });
  }, { action: 'ORDER_NOTE_ADDED', resource: id }),
  addActivity: (type, label, detail, href) => get().mutate(d => {
    d.activity.unshift({ id: uid('ac'), at: new Date().toISOString(), type, label, detail, href });
  }),
  setPreference: (key, value) => get().mutate(d => { d.preferences = { ...d.preferences, [key]: value }; }),
  publishWebsite: () => get().mutate(d => {
    const version = { id: uid('wbv'), at: new Date().toISOString(), label: `Published by ${get().session?.name || 'Admin'}`, data: clone({ ...d.website, versions: [] }) };
    d.website.versions = [version, ...d.website.versions].slice(0, 30);
    d.website.status = 'PUBLISHED'; d.website.publishedAt = version.at;
    d.activity.unshift({ id: uid('ac'), at: version.at, type: 'website', label: 'Website published', detail: 'Storefront cache invalidated', href: '/website' });
  }, { action: 'WEBSITE_PUBLISHED', resource: 'homepage', next: new Date().toISOString() }),
  saveWebsite: patch => get().mutate(d => { d.website = { ...d.website, ...patch, status: 'DRAFT', updatedAt: new Date().toISOString() }; }, { action: 'WEBSITE_DRAFT_SAVED', resource: 'homepage' }),
  addMedia: asset => get().mutate(d => { d.media.unshift(asset); }, { action: 'MEDIA_UPLOADED', resource: asset.name }),
  resetDemo: () => {
    if (typeof window !== 'undefined') window.localStorage.removeItem(STORAGE_KEY);
    location.reload();
  },
}));
