import type { DBState, Product, ThemeTokens, Variant, Order, Customer, AnalyticsEvent, MediaAsset, ThemeRecord } from '@/types/admin';

export const uid = (prefix = 'id') => `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
export const inr = (value: number) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(value || 0);
export const fmtDate = (iso?: string, opts?: Intl.DateTimeFormatOptions) =>
  iso ? new Intl.DateTimeFormat('en-IN', opts || { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(iso)) : '—';
export const fmtDateTime = (iso?: string) => fmtDate(iso, { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
export const daysAgo = (n: number, hour = 10) => {
  const d = new Date(); d.setDate(d.getDate() - n); d.setHours(hour, (n * 7) % 60, 0, 0); return d.toISOString();
};
export const downloadText = (name: string, content: string, type = 'text/csv;charset=utf-8') => {
  const blob = new Blob([content], { type }); const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export const defaultThemeTokens = (accent = '#E8FF65'): ThemeTokens => ({
  mode: 'dark', pageBackground: '#101113', gradientTo: '#1b1d21', backgroundImage: '',
  primaryText: '#F8F8F4', secondaryText: '#A1A1AA', accent,
  headingFont: 'Space Grotesk', bodyFont: 'Inter', headingSize: 48, bodySize: 16,
  buttonBackground: accent, buttonText: '#101113', buttonBorder: accent, buttonRadius: 10,
  galleryBackground: '#191B1F', galleryArrow: '#F8F8F4', galleryIndicator: accent,
  cardBackground: '#22252A', sectionSpacing: 64, cardRadius: 16,
});

const sizes = ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'];
const makeVariants = (pid: string, color: string, base: number): Variant[] =>
  sizes.map((size, i) => ({
    id: `${pid}_v${i}`, size, color, sku: `${pid}-${color.slice(0, 3).toUpperCase()}-${size.replace(/\D/g, '')}`,
    stock: Math.max(0, base - i * 2 - (i === 4 ? 8 : 0)), reserved: i === 2 ? 2 : 0,
    incoming: i === 0 ? 12 : 0, damaged: i === 5 ? 1 : 0, returned: i === 1 ? 1 : 0,
    sold: 18 + i * 3, warehouse: 'WH-01', barcode: `890000000${100 + i}`,
  }));

const productSeeds = [
  { id: 'prd_fitrat_01', name: 'FIT RAT 01 — Heritage Runner', slug: 'fit-rat-01-heritage-runner', sku: 'WHEEL-FR01', price: 12990, compareAt: 14990, cost: 6200, collectionId: 'col_fitrat', color: 'Bone / Charcoal', base: 24, accent: '#E8FF65', image: '/images/products/fit-rat-01.webp', story: 'An everyday artifact inspired by the long walk home and the city that raised you.' },
  { id: 'prd_fitrat_02', name: 'FIT RAT 02 — Monsoon Trail', slug: 'fit-rat-02-monsoon-trail', sku: 'WHEEL-FR02', price: 13990, compareAt: undefined, cost: 6900, collectionId: 'col_fitrat', color: 'Moss / Bone', base: 18, accent: '#8FD8A4', image: '/images/products/fit-rat-02.webp', story: 'Built for wet streets, late buses and the resilience of the monsoon city.' },
  { id: 'prd_fitrat_03', name: 'FIT RAT 03 — City Archive', slug: 'fit-rat-03-city-archive', sku: 'WHEEL-FR03', price: 13490, compareAt: 15490, cost: 6400, collectionId: 'col_fitrat', color: 'Rust / Ash', base: 30, accent: '#E9A47C', image: '/images/products/fit-rat-03.webp', story: 'A record of neighbourhood corners, painted walls and the stories they keep.' },
  { id: 'prd_fitrat_04', name: 'FIT RAT 04 — Diaspora Low', slug: 'fit-rat-04-diaspora-low', sku: 'WHEEL-FR04', price: 14990, compareAt: undefined, cost: 7400, collectionId: 'col_fitrat', color: 'Midnight / Acid', base: 12, accent: '#8FB7FF', image: '/images/products/fit-rat-04.webp', story: 'A low-profile silhouette carrying stories across continents and generations.' },
];

const blankModel = () => ({
  status: 'NONE' as const, version: 1, meshCount: 0, triangleCount: 0, meshes: [],
  camera: { x: 3.4, y: 1.9, z: 4.2, fov: 38, minDistance: 2, maxDistance: 12 },
  scale: 1, position: [0, 0, 0] as [number, number, number], rotation: [0, -0.4, 0] as [number, number, number],
  ambient: 0.85, directional: 1.5, autoRotate: 0.4, background: '#191B1F', shadow: 0.5,
});

export function makeProducts(): Product[] {
  return productSeeds.map((s, i) => ({
    id: s.id, name: s.name, slug: s.slug, sku: s.sku, collectionId: s.collectionId,
    category: 'Sneakers', tags: ['FIT RAT', 'DROP 001', i === 3 ? 'Low profile' : 'Runner'],
    materials: 'Engineered mesh upper, TPU overlays, EVA midsole, rubber outsole',
    care: 'Spot clean with a damp cloth. Air dry away from direct sunlight.',
    fit: 'True to size. Regular width.', weight: 320 + i * 10,
    price: s.price, compareAt: s.compareAt, cost: s.cost, taxClass: 'Standard 5% GST',
    colors: [s.color], variants: makeVariants(s.id, s.color, s.base),
    description: `${s.story} A collectible WHELL silhouette from DROP 001.`,
    shortDescription: 'Story-driven collectible sneaker, engineered for everyday movement.',
    story: s.story, status: i === 3 ? 'DRAFT' : 'PUBLISHED', images: [s.image],
    model: blankModel(), layers: [], features: [
      { id: uid('feat'), icon: 'Layers', title: 'Layered construction', description: 'Purpose-built components, designed to be explored.' },
      { id: uid('feat'), icon: 'Footprints', title: 'All-day comfort', description: 'Cushioned midsole with a stable rubber contact patch.' },
      { id: uid('feat'), icon: 'Sparkles', title: 'Collector detail', description: 'Limited DROP 001 storytelling accents.' },
    ], onFootImages: [], seo: { title: s.name, description: 'Story-driven collectible sneaker, engineered for everyday movement.' },
    versions: [{ id: uid('ver'), at: daysAgo(12), label: 'Initial import', snapshot: { price: s.price, status: 'DRAFT' } }],
    createdAt: daysAgo(45 - i * 3), updatedAt: daysAgo(i + 1), isDemo: true,
  }));
}

const customerNames = ['Aarav Mehta', 'Ira Sharma', 'Rohan Das', 'Meera Iyer', 'Kabir Shah', 'Ananya Rao', 'Dev Kapoor', 'Tara Nair', 'Vikram Sethi', 'Sana Ali', 'Arjun Verma', 'Diya Menon'];
const cities = ['Mumbai', 'Delhi', 'Bengaluru', 'Pune', 'Hyderabad', 'Chennai', 'Kolkata', 'Ahmedabad'];
const makeCustomers = (): Customer[] => customerNames.map((name, i) => ({
  id: `cus_${i + 1}`, name, email: `${name.toLowerCase().replace(' ', '.')}@example.test`,
  phone: `+91 98${10000000 + i * 137}`, city: cities[i % cities.length], state: 'India',
  marketingConsent: i % 3 !== 0, status: 'ACTIVE', notes: '', preferredSizes: i % 4 === 0 ? ['UK 8'] : [],
  joinedAt: daysAgo(70 - i * 4), isDemo: true,
}));

const paymentMethods = ['UPI', 'Card', 'Netbanking', 'COD'];
function makeOrders(products: Product[], customers: Customer[]): Order[] {
  const orders: Order[] = [];
  for (let i = 0; i < 46; i++) {
    const product = products[i % 4];
    const variant = product.model ? { id: `${product.id}_v${i % 6}`, size: sizes[i % 6], color: product.colors[0] } : null;
    const qty = i % 7 === 0 ? 2 : 1;
    const price = product.price;
    const discount = i % 5 === 0 ? 1000 : 0;
    const subtotal = price * qty;
    const tax = Math.round((subtotal - discount) * 0.05);
    const shipping = i % 9 === 0 ? 0 : 99;
    const paymentStatus = i < 2 ? 'PENDING' : i % 13 === 0 ? 'REFUNDED' : 'PAID';
    const fulfillmentStatus = i < 2 ? 'PENDING' : i % 13 === 0 ? 'RETURNED' : i % 3 === 0 ? 'DELIVERED' : i % 3 === 1 ? 'SHIPPED' : 'PROCESSING';
    const customer = customers[i % customers.length];
    const at = daysAgo(Math.floor(i * 1.3), 8 + (i % 10));
    orders.push({
      id: `ord_${1000 + i}`, number: `WH-${2400 + i}`, customerId: customer.id,
      customerName: customer.name, email: customer.email,
      items: [{ productId: product.id, name: product.name, variantId: variant!.id, size: variant!.size, color: variant!.color, qty, price, image: product.images[0] }],
      subtotal, discount, tax, shipping, total: subtotal - discount + tax + shipping,
      paymentStatus, fulfillmentStatus, paymentMethod: paymentMethods[i % 4], channel: i % 11 === 0 ? 'POS' : 'Online Store',
      address: `${12 + i}, Sample Street`, city: customer.city, state: 'Maharashtra', pincode: '400001',
      tracking: fulfillmentStatus === 'SHIPPED' || fulfillmentStatus === 'DELIVERED' ? `SHR${900000 + i}` : undefined,
      notes: [], timeline: [{ id: uid('tl'), at, label: 'Order placed' }], createdAt: at, isDemo: true,
    });
  }
  return orders;
}

function makeAnalytics(orders: Order[], products: Product[]): AnalyticsEvent[] {
  const events: AnalyticsEvent[] = [];
  const types = ['page_view', 'product_view', 'viewer_load', 'viewer_interact', 'layer_explore', 'feature_slide', 'add_to_cart', 'checkout_start', 'purchase'];
  for (let i = 0; i < 420; i++) {
    const product = products[i % products.length];
    const type = types[Math.floor((i * 7) % types.length)];
    events.push({ id: `evt_${i}`, at: daysAgo(Math.floor(i / 9), 7 + (i % 12)), type, productId: product.id, session: `sess_${i % 87}` });
  }
  orders.forEach(o => events.push({ id: `evt_p_${o.id}`, at: o.createdAt, type: 'purchase', productId: o.items[0].productId, value: o.total, session: `sess_o_${o.id}` }));
  return events;
}

export function makeDB(): DBState {
  const products = makeProducts();
  const customers = makeCustomers();
  const orders = makeOrders(products, customers);
  const themes: ThemeRecord[] = products.map((p, i) => ({
    productId: p.id, status: i === 3 ? 'DRAFT' : 'PUBLISHED', tokens: defaultThemeTokens(['#E8FF65', '#8FD8A4', '#E9A47C', '#8FB7FF'][i]),
    versions: [{ id: uid('thv'), tokens: defaultThemeTokens(['#E8FF65', '#8FD8A4', '#E9A47C', '#8FB7FF'][i]), at: daysAgo(20), label: 'Default theme' }],
    updatedAt: daysAgo(i + 4),
  }));
  const media: MediaAsset[] = products.map((p, i) => ({
    id: `media_${i + 1}`, name: `FIT RAT 0${i + 1} placeholder.jpg`, type: 'IMAGE', mime: 'image/png', size: 184000 + i * 23000,
    url: p.images[0], folder: 'Products / FIT RAT', tags: ['placeholder', 'product'], protected: false,
    width: 1024, height: 1024, versions: 1, createdAt: daysAgo(40 - i),
  }));
  return {
    products, collections: [{ id: 'col_fitrat', name: 'FIT RAT', slug: 'fit-rat', story: 'Indian heritage, everyday nostalgia and global craftsmanship. The first WHELL collection.', artwork: '/images/products/fit-rat-01.webp', status: 'PUBLISHED', productIds: products.map(p => p.id), releaseAt: daysAgo(30), createdAt: daysAgo(60) }],
    drops: [{ id: 'drop_001', name: 'DROP 001', collectionId: 'col_fitrat', number: 1, releaseAt: daysAgo(30), countdown: true, paused: false, earlyAccess: true, waitlistCount: 1842, status: 'LIVE', createdAt: daysAgo(60) }],
    orders, customers,
    returns: [
      { id: 'ret_1', number: 'RET-1042', orderId: 'ord_1021', customerName: customers[3].name, reason: 'Size exchange', details: 'UK 9 requested instead of UK 8', status: 'REQUESTED', items: products[0].name + ' · UK 8', refundAmount: 0, evidence: [], history: [{ at: daysAgo(2), label: 'Return requested' }], createdAt: daysAgo(2) },
      { id: 'ret_2', number: 'RET-1039', orderId: 'ord_1013', customerName: customers[1].name, reason: 'Damaged packaging', details: 'Box compression on delivery', status: 'INSPECTED', items: products[1].name + ' · UK 7', refundAmount: 13990, evidence: [], history: [{ at: daysAgo(6), label: 'Return requested' }, { at: daysAgo(4), label: 'Inspected — item reusable' }], createdAt: daysAgo(6) },
    ],
    discounts: [
      { id: 'disc_1', code: 'WHELLWELCOME', type: 'PERCENT', value: 10, scope: 'ALL', minOrder: 0, usageLimit: 500, used: 128, startsAt: daysAgo(40), endsAt: daysAgo(-30), status: 'ACTIVE' },
      { id: 'disc_2', code: 'FITRAT500', type: 'FIXED', value: 500, scope: 'COLLECTION', scopeId: 'col_fitrat', minOrder: 10000, usageLimit: 100, used: 41, startsAt: daysAgo(20), endsAt: daysAgo(-10), status: 'ACTIVE' },
      { id: 'disc_3', code: 'SHIPFREE', type: 'FREE_SHIPPING', value: 0, scope: 'ALL', minOrder: 8000, usageLimit: 1000, used: 302, startsAt: daysAgo(80), endsAt: daysAgo(-80), status: 'ACTIVE' },
    ],
    campaigns: [
      { id: 'cam_1', name: 'DROP 001 Launch', type: 'LAUNCH', audience: 'Early-access members', subject: 'FIT RAT is live', body: 'The first WHELL collection has arrived. Explore DROP 001.', status: 'SENT', sentAt: daysAgo(28), delivered: 1240, opened: 612, clicked: 208, createdAt: daysAgo(32) },
      { id: 'cam_2', name: 'Restock alert — FIT RAT 04', type: 'RESTOCK', audience: 'Waitlist members', subject: 'Your size is back', body: 'FIT RAT 04 is back in selected sizes.', status: 'DRAFT', delivered: 0, opened: 0, clicked: 0, createdAt: daysAgo(1) },
    ],
    reviews: [
      { id: 'rev_1', productId: products[0].id, customerName: 'Aarav M.', rating: 5, title: 'Better in person', body: 'The detailing feels considered and the fit is spot on.', verified: true, status: 'APPROVED', images: [], createdAt: daysAgo(9) },
      { id: 'rev_2', productId: products[1].id, customerName: 'Ira S.', rating: 4, title: 'Great monsoon shoe', body: 'Grip is excellent. Slightly narrow for me.', verified: true, status: 'APPROVED', images: [], createdAt: daysAgo(7) },
      { id: 'rev_3', productId: products[2].id, customerName: 'Rohan D.', rating: 3, title: 'Good, not great', body: 'Looks sharp but the laces came undone twice.', verified: true, status: 'APPROVED', images: [], createdAt: daysAgo(5) },
      { id: 'rev_4', productId: products[3].id, customerName: 'Unknown', rating: 1, title: 'spam spam', body: 'buy cheap shoes here', verified: false, status: 'PENDING', images: [], createdAt: daysAgo(1) },
    ],
    media, themes, inventoryMovements: products.flatMap((p, pi) => p.id.includes('01') || pi === 0 ? [{ id: uid('mov'), at: daysAgo(2), productId: p.id, variantId: p.id + '_v0', delta: -2, reason: 'Sale', actor: 'System', stockAfter: 22 }] : []),
    notifications: [
      { id: uid('nt'), title: 'New order received', body: 'WH-2445 · FIT RAT 01', category: 'Orders', priority: 'HIGH', read: false, at: daysAgo(0, 9), href: '/orders' },
      { id: uid('nt'), title: 'Low stock: FIT RAT 04', body: 'UK 10 has 4 units available', category: 'Inventory', priority: 'HIGH', read: false, at: daysAgo(0, 8), href: '/inventory' },
      { id: uid('nt'), title: 'Review submitted', body: 'FIT RAT 03 — 3 stars', category: 'Customers', priority: 'LOW', read: true, at: daysAgo(1), href: '/reviews' },
      { id: uid('nt'), title: 'Theme published', body: 'FIT RAT 02 theme is live', category: 'Publishing', priority: 'NORMAL', read: true, at: daysAgo(2), href: '/studio/themes' },
    ],
    automations: [
      { id: uid('wf'), name: 'Low-stock admin alert', trigger: 'Inventory below threshold', condition: 'available < 5', action: 'Create admin notification', enabled: true, testMode: false, runs: 18, errors: 0, lastRun: daysAgo(1), createdAt: daysAgo(30) },
      { id: uid('wf'), name: 'Paid order fulfilment notice', trigger: 'Order paid', condition: 'paymentStatus = PAID', action: 'Notify fulfilment team', enabled: true, testMode: false, runs: 74, errors: 1, lastRun: daysAgo(0), createdAt: daysAgo(30) },
      { id: uid('wf'), name: 'Waitlist restock email', trigger: 'Product back in stock', condition: 'consent = true', action: 'Send campaign (approval required)', enabled: false, testMode: true, runs: 0, errors: 0, createdAt: daysAgo(12) },
    ],
    auditLogs: [
      { id: uid('au'), at: daysAgo(0, 11), actor: 'System', action: 'STOCK_ADJUSTED', resource: 'prd_fitrat_04 / UK 10', previous: '12', next: '4', ip: '127.0.0.1', result: 'SUCCESS' },
      { id: uid('au'), at: daysAgo(1), actor: 'Creative Director', action: 'THEME_PUBLISHED', resource: 'prd_fitrat_02', ip: '127.0.0.1', result: 'SUCCESS' },
      { id: uid('au'), at: daysAgo(2), actor: 'System', action: 'LOGIN_FAILED', resource: 'admin session', ip: '203.0.113.9', result: 'DENIED' },
    ],
    activity: [
      { id: uid('ac'), at: daysAgo(0, 9), type: 'order', label: 'New order', detail: 'WH-2445 · ₹13,990', href: '/orders' },
      { id: uid('ac'), at: daysAgo(0, 8), type: 'inventory', label: 'Stock updated', detail: 'FIT RAT 04 · UK 10', href: '/inventory' },
      { id: uid('ac'), at: daysAgo(1), type: 'review', label: 'Review submitted', detail: 'FIT RAT 03 · 3★', href: '/reviews' },
      { id: uid('ac'), at: daysAgo(2), type: 'theme', label: 'Theme changed', detail: 'FIT RAT 02', href: '/studio/themes' },
      { id: uid('ac'), at: daysAgo(3), type: 'product', label: 'Product published', detail: 'FIT RAT 01', href: '/products' },
    ],
    customRoles: [],
    team: [
      { id: 'tm_1', name: 'Aanya Kapoor', email: 'aanya@whell.test', role: 'SUPER_ADMIN', status: 'ACTIVE', lastActive: daysAgo(0), mfa: true },
      { id: 'tm_2', name: 'Rohit Bose', email: 'rohit@whell.test', role: 'STORE_MANAGER', status: 'ACTIVE', lastActive: daysAgo(1), mfa: true },
      { id: 'tm_3', name: 'Nisha Paul', email: 'nisha@whell.test', role: 'CREATIVE_DIRECTOR', status: 'ACTIVE', lastActive: daysAgo(2), mfa: false },
      { id: 'tm_4', name: 'Karan Verma', email: 'karan@whell.test', role: 'ANALYST', status: 'INVITED', lastActive: daysAgo(9), mfa: false },
    ],
    integrations: [
      { id: 'int_1', name: 'PostgreSQL / Prisma', category: 'Database', status: 'SANDBOX', detail: 'Local persistence active for this workspace. Connect the Express API for production data.', requirements: 'DATABASE_URL' },
      { id: 'int_2', name: 'Redis + BullMQ', category: 'Jobs', status: 'DISCONNECTED', detail: 'Background jobs run inline in local mode.', requirements: 'REDIS_URL' },
      { id: 'int_3', name: 'Razorpay', category: 'Payments', status: 'DISCONNECTED', detail: 'Payment capture and refunds require live credentials.', requirements: 'RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, webhook secret' },
      { id: 'int_4', name: 'Shiprocket', category: 'Shipping', status: 'DISCONNECTED', detail: 'Shipment creation and tracking require provider credentials.', requirements: 'SHIPROCKET_EMAIL, SHIPROCKET_PASSWORD' },
      { id: 'int_5', name: 'SMTP / Transactional Email', category: 'Email', status: 'DISCONNECTED', detail: 'Campaign sends and notifications require an SMTP provider.', requirements: 'SMTP_HOST, SMTP_USER, SMTP_PASS' },
      { id: 'int_6', name: 'S3-compatible storage', category: 'Media', status: 'SANDBOX', detail: 'Local browser storage is used for demo uploads.', requirements: 'S3_ENDPOINT, S3_BUCKET, S3_ACCESS_KEY' },
      { id: 'int_7', name: 'Google Analytics', category: 'Website', status: 'DISCONNECTED', detail: 'Consent-aware website analytics require a measurement ID.', requirements: 'GA_MEASUREMENT_ID' },
      { id: 'int_8', name: 'AI Provider', category: 'Intelligence', status: 'DISCONNECTED', detail: 'WHELL Intelligence uses local grounded summaries until a server-side provider is configured.', requirements: 'AI_PROVIDER, AI_API_KEY (server only)' },
      { id: 'int_9', name: 'Socket.IO', category: 'Realtime', status: 'SANDBOX', detail: 'Local events update in real time across browser tabs.', requirements: 'API_URL' },
      { id: 'int_10', name: 'Webhooks', category: 'Integration', status: 'DISCONNECTED', detail: 'Signed webhook verification is implemented in the API scaffold.', requirements: 'WEBHOOK_SIGNING_SECRET' },
    ],
    website: {
      announcement: 'DROP 001 — FIT RAT is live. Free shipping on orders above ₹8,000.',
      navLinks: [{ label: 'Shop', href: '/shop' }, { label: 'Collections', href: '/collections' }, { label: 'Our story', href: '/story' }],
      heroProductId: products[0].id, headline: 'Leave a legacy.', tagline: 'Story-driven sneakers, built for the journey.', ctaText: 'Explore DROP 001', ctaHref: '/collections/fit-rat',
      heroBackground: '#101113', autoRotate: true, cursorResponsive: true, ambient: 0.85,
      sections: [
        { id: 's1', name: 'Announcement bar', enabled: true, title: 'Announcement', subtitle: '', cta: '' },
        { id: 's2', name: 'Navigation', enabled: true, title: 'WHELL', subtitle: '', cta: '' },
        { id: 's3', name: 'Interactive 3D hero', enabled: true, title: 'Leave a legacy.', subtitle: 'FIT RAT — DROP 001', cta: 'Explore DROP 001' },
        { id: 's4', name: 'Shop by collection', enabled: true, title: 'Shop by collection', subtitle: 'One story at a time', cta: 'View all' },
        { id: 's5', name: 'Best-selling shoes', enabled: true, title: 'Best sellers', subtitle: 'The most-worn FIT RATs', cta: 'Shop all' },
        { id: 's6', name: 'New arrivals', enabled: true, title: 'New arrivals', subtitle: 'Fresh from the studio', cta: 'View new' },
        { id: 's7', name: 'Why WHELL', enabled: true, title: 'Why WHELL', subtitle: 'Wearable artifacts', cta: '' },
        { id: 's8', name: 'Performance features', enabled: true, title: 'Performance, considered', subtitle: 'Details that matter', cta: '' },
        { id: 's9', name: 'Customer reviews', enabled: true, title: 'Verified reviews', subtitle: 'From the community', cta: '' },
        { id: 's10', name: 'Newsletter & footer', enabled: true, title: 'Stay in the loop', subtitle: 'Drops, stories, restocks', cta: 'Subscribe' },
      ],
      brandStory: 'WHELL turns Indian heritage, everyday nostalgia, and global craftsmanship into wearable artifacts.',
      newsletterCopy: 'Get drop announcements and restock alerts. No noise.', footerLinks: [{ label: 'Contact', href: '/contact' }, { label: 'Returns', href: '/returns' }, { label: 'Privacy', href: '/privacy' }],
      contactEmail: 'hello@whell.example', social: [{ label: 'Instagram', href: 'https://instagram.com' }],
      status: 'PUBLISHED', versions: [{ id: uid('wbv'), at: daysAgo(10), label: 'Initial published version', data: { announcement: 'DROP 001 — FIT RAT is live.', navLinks: [], heroProductId: products[0].id, headline: 'Leave a legacy.', tagline: '', ctaText: 'Explore', ctaHref: '/shop', heroBackground: '#101113', autoRotate: true, cursorResponsive: true, ambient: 0.85, sections: [], brandStory: '', newsletterCopy: '', footerLinks: [], contactEmail: '', social: [], status: 'PUBLISHED', updatedAt: daysAgo(10) } }],
      updatedAt: daysAgo(3), publishedAt: daysAgo(3),
    },
    analytics: makeAnalytics(orders, products),
    reports: [
      { id: uid('rep'), name: 'Weekly sales summary', type: 'Sales', range: 'Last 7 days', format: 'CSV', schedule: 'Mondays 09:00', createdAt: daysAgo(20), lastRun: daysAgo(1) },
    ],
    suppliers: [{ id: 'sup_1', name: 'Aurora Components', contact: 'supply@example.test', leadTime: 21, rating: 4.5 }],
    purchaseOrders: [{ id: 'po_1', supplierId: 'sup_1', productId: products[0].id, qty: 120, size: 'UK 8', status: 'SENT', createdAt: daysAgo(5) }],
    preferences: { theme: 'dark', currency: 'INR', timezone: 'Asia/Kolkata', dashboardWidgets: ['kpis', 'revenue', 'orders', 'products', 'channels', 'inventory', 'activity'] },
  };
}

export const STORAGE_KEY = 'whell-command-center-v1';
export function loadDB(): DBState {
  if (typeof window === 'undefined') return makeDB();
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) { const seed = makeDB(); window.localStorage.setItem(STORAGE_KEY, JSON.stringify(seed)); return seed; }
    const parsed = JSON.parse(raw) as DBState;
    return parsed?.products?.length ? parsed : makeDB();
  } catch { return makeDB(); }
}
