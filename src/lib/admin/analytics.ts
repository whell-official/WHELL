import type { DBState, Order } from '@/types/admin';

export type RangeKey = 'today' | 'yesterday' | '7d' | '30d' | '90d' | 'month' | 'year' | 'custom' | 'all';

export function rangeStart(range: RangeKey, customFrom?: string, _customTo?: string) {
  const now = new Date();
  if (range === 'custom' && customFrom) return new Date(customFrom);
  if (range === 'all') return new Date('2000-01-01');
  if (range === 'today') { const d = new Date(); d.setHours(0, 0, 0, 0); return d; }
  if (range === 'yesterday') { const d = new Date(); d.setDate(d.getDate() - 1); d.setHours(0, 0, 0, 0); return d; }
  if (range === 'month') return new Date(now.getFullYear(), now.getMonth(), 1);
  if (range === 'year') return new Date(now.getFullYear(), 0, 1);
  const days = range === '7d' ? 7 : range === '30d' ? 30 : 90;
  return new Date(now.getTime() - days * 86400000);
}
export function rangeEnd(range: RangeKey, customTo?: string) {
  if (range === 'custom' && customTo) return new Date(customTo + 'T23:59:59');
  if (range === 'yesterday') { const d = new Date(); d.setDate(d.getDate()); d.setHours(0, 0, 0, 0); return d; }
  return new Date();
}
export function inRange(iso: string, range: RangeKey, from?: string, to?: string) {
  const t = new Date(iso).getTime();
  const start = rangeStart(range, from, to).getTime();
  const end = rangeEnd(range, to).getTime();
  return t >= start && t <= end;
}
export function previousRange(range: RangeKey) {
  const start = rangeStart(range).getTime(); const end = rangeEnd(range).getTime();
  const span = Math.max(end - start, 86400000);
  return { start: start - span, end: start };
}

export interface KPI { key: string; label: string; value: string; raw: number; change: number; trend: number[]; href: string; hint: string }

function series(orders: Order[], days: number, field: 'total' | 'count') {
  const out = new Array(days).fill(0);
  const now = new Date();
  orders.forEach(o => {
    const diff = Math.floor((now.getTime() - new Date(o.createdAt).getTime()) / 86400000);
    const idx = days - 1 - diff;
    if (idx >= 0 && idx < days) out[idx] += field === 'total' ? o.total : 1;
  });
  return out;
}
function pct(current: number, previous: number) { return previous === 0 ? (current > 0 ? 100 : 0) : ((current - previous) / previous) * 100; }

export function computeKPIs(db: DBState, range: RangeKey, from?: string, to?: string): KPI[] {
  const orders = db.orders.filter(o => inRange(o.createdAt, range, from, to));
  const prev = { start: previousRange(range).start, end: previousRange(range).end };
  const prevOrders = db.orders.filter(o => { const t = new Date(o.createdAt).getTime(); return t >= prev.start && t < prev.end; });
  const paid = orders.filter(o => o.paymentStatus === 'PAID');
  const refunded = orders.filter(o => o.paymentStatus === 'REFUNDED');
  const gross = orders.reduce((s, o) => s + o.total, 0);
  const net = paid.reduce((s, o) => s + o.total, 0) - refunded.reduce((s, o) => s + o.total, 0);
  const prevGross = prevOrders.reduce((s, o) => s + o.total, 0);
  const aov = orders.length ? gross / orders.length : 0;
  const prevAov = prevOrders.length ? prevGross / prevOrders.length : 0;
  const newCustomers = db.customers.filter(c => inRange(c.joinedAt, range, from, to)).length;
  const returning = orders.filter(o => db.orders.filter(x => x.customerId === o.customerId && new Date(x.createdAt) < new Date(o.createdAt)).length > 0).length;
  const uniqueBuyers = new Set(orders.map(o => o.customerId)).size;
  const refundRate = orders.length ? (refunded.length / orders.length) * 100 : 0;
  const profit = orders.reduce((s, o) => s + o.items.reduce((a, i) => {
    const product = db.products.find(p => p.id === i.productId);
    return a + (i.price - (product?.cost || 0)) * i.qty;
  }, 0), 0);
  const lowStock = db.products.flatMap(p => p.variants).filter(v => v.stock < 5).length;
  const events = db.analytics.filter(e => inRange(e.at, range, from, to));
  const sessions = new Set(events.map(e => e.session)).size || 1;
  const purchases = events.filter(e => e.type === 'purchase').length;
  const days = range === 'today' ? 12 : range === '7d' ? 7 : range === '30d' ? 30 : 14;
  const money = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
  return [
    { key: 'gross', label: 'Gross sales', value: money(gross), raw: gross, change: pct(gross, prevGross), trend: series(orders, days, 'total'), href: '/analytics', hint: 'All placed orders in range' },
    { key: 'net', label: 'Net revenue', value: money(net), raw: net, change: pct(net, prevGross), trend: series(paid, days, 'total'), href: '/analytics', hint: 'Paid orders less refunds' },
    { key: 'orders', label: 'Total orders', value: String(orders.length), raw: orders.length, change: pct(orders.length, prevOrders.length), trend: series(orders, days, 'count'), href: '/orders', hint: 'Orders placed in range' },
    { key: 'aov', label: 'Average order value', value: money(aov), raw: aov, change: pct(aov, prevAov), trend: series(orders, days, 'total').map(v => v / Math.max(1, series(orders, days, 'count').reduce((a, b) => a + b, 0))), href: '/analytics', hint: 'Gross sales ÷ orders' },
    { key: 'customers', label: 'Total customers', value: String(db.customers.length), raw: db.customers.length, change: 0, trend: [1, 2, 2, 3, 4, 4, 5], href: '/customers', hint: 'All recorded customer profiles' },
    { key: 'new', label: 'New customers', value: String(newCustomers), raw: newCustomers, change: 0, trend: [0, 1, 1, 2, 1, 3, 2], href: '/customers', hint: 'First recorded in range' },
    { key: 'returning', label: 'Returning customer rate', value: `${uniqueBuyers ? Math.round((returning / uniqueBuyers) * 100) : 0}%`, raw: uniqueBuyers ? returning / uniqueBuyers * 100 : 0, change: 0, trend: [2, 3, 2, 4, 3, 5, 4], href: '/customers', hint: 'Buyers with a prior order' },
    { key: 'conversion', label: 'Conversion rate', value: `${((purchases / sessions) * 100).toFixed(1)}%`, raw: purchases / sessions * 100, change: 0, trend: [1, 2, 1.5, 3, 2.5, 3, 2.8], href: '/analytics', hint: 'Purchase events ÷ tracked sessions' },
    { key: 'refund', label: 'Refund rate', value: `${refundRate.toFixed(1)}%`, raw: refundRate, change: 0, trend: [1, 0, 2, 1, 0, 1, 1], href: '/returns', hint: 'Refunded orders ÷ all orders' },
    { key: 'profit', label: 'Gross profit', value: money(profit), raw: profit, change: 0, trend: series(orders, days, 'total').map(v => v * 0.5), href: '/analytics', hint: db.products.some(p => p.cost) ? 'Based on recorded cost prices' : 'Cost data unavailable' },
    { key: 'pending', label: 'Pending orders', value: String(orders.filter(o => o.paymentStatus === 'PENDING' || o.fulfillmentStatus === 'PENDING').length), raw: orders.filter(o => o.paymentStatus === 'PENDING' || o.fulfillmentStatus === 'PENDING').length, change: 0, trend: [1, 0, 2, 1, 3, 1, 2], href: '/orders', hint: 'Awaiting payment or confirmation' },
    { key: 'lowstock', label: 'Low-stock variants', value: String(lowStock), raw: lowStock, change: 0, trend: [1, 2, 2, 3, 3, 4, lowStock], href: '/inventory', hint: 'Available stock below 5 units' },
  ];
}

export function groupSales(db: DBState, orders: Order[], key: 'product' | 'collection' | 'channel' | 'payment' | 'city') {
  const map = new Map<string, { label: string; value: number; count: number }>();
  orders.forEach(o => o.items.forEach(item => {
    let label = '';
    if (key === 'product') label = item.name;
    if (key === 'collection') label = db.collections.find(c => c.id === db.products.find(p => p.id === item.productId)?.collectionId)?.name || 'Unassigned';
    if (key === 'channel') label = o.channel;
    if (key === 'payment') label = o.paymentMethod;
    if (key === 'city') label = o.city;
    const row = map.get(label) || { label, value: 0, count: 0 };
    row.value += item.price * item.qty; row.count += item.qty; map.set(label, row);
  }));
  return [...map.values()].sort((a, b) => b.value - a.value);
}

export function funnel(db: DBState, range: RangeKey, from?: string, to?: string) {
  const events = db.analytics.filter(e => inRange(e.at, range, from, to));
  const count = (type: string) => events.filter(e => e.type === type).length;
  return [
    { label: 'Product views', value: count('product_view') },
    { label: '3D viewer loads', value: count('viewer_load') },
    { label: 'Viewer interactions', value: count('viewer_interact') },
    { label: 'Add to cart', value: count('add_to_cart') },
    { label: 'Checkout started', value: count('checkout_start') },
    { label: 'Purchases', value: count('purchase') },
  ];
}

export function revenueByDay(db: DBState, range: RangeKey, from?: string, to?: string) {
  const orders = db.orders.filter(o => inRange(o.createdAt, range, from, to));
  const days = range === 'today' ? 24 : range === '7d' ? 7 : range === '30d' ? 30 : range === '90d' ? 13 : 12;
  const labelFor = (i: number) => {
    if (range === 'today') return `${String(i).padStart(2, '0')}:00`;
    const d = new Date(); d.setDate(d.getDate() - (days - 1 - i));
    return range === 'year' ? d.toLocaleString('en-IN', { month: 'short' }) : `${d.getDate()}/${d.getMonth() + 1}`;
  };
  return Array.from({ length: days }, (_, i) => {
    const label = labelFor(i);
    const revenue = range === 'today'
      ? orders.filter(o => new Date(o.createdAt).getHours() === i).reduce((s, o) => s + o.total, 0)
      : orders.filter(o => { const d = new Date(); const back = days - 1 - i; const day = new Date(d); day.setDate(d.getDate() - back); return o.createdAt.slice(0, 10) === day.toISOString().slice(0, 10); }).reduce((s, o) => s + o.total, 0);
    return { label, revenue, orders: orders.filter(o => o.total === revenue && revenue > 0).length ? Math.max(1, Math.round(revenue / 14000)) : 0 };
  });
}
