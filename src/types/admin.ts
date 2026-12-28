export type ID = string;

export type ProductStatus = 'DRAFT' | 'SCHEDULED' | 'PUBLISHED' | 'ARCHIVED';
export type ThemeMode = 'light' | 'dark';

export interface Variant {
  id: ID;
  size: string;
  color: string;
  sku: string;
  stock: number;
  reserved: number;
  incoming: number;
  damaged: number;
  returned: number;
  sold: number;
  warehouse: string;
  barcode?: string;
}

export interface MeshInfo {
  name: string;
  displayName: string;
  vertices: number;
  triangles: number;
  materials: number;
  visible: boolean;
  parent?: string;
}

export interface ProductLayer {
  id: ID;
  meshName: string;
  displayName: string;
  description: string;
  order: number;
  direction: 'x' | 'y' | 'z';
  offset: number;
  duration: number;
  delay: number;
  highlight: string;
  visible: boolean;
}

export interface ProductFeature {
  id: ID;
  icon: string;
  title: string;
  description: string;
}

export interface Model3D {
  status: 'NONE' | 'UPLOADED' | 'VALIDATED' | 'FAILED';
  url?: string;
  assetId?: string;
  fileName?: string;
  fileSize?: number;
  version: number;
  poster?: string;
  fallbackImage?: string;
  meshCount: number;
  triangleCount: number;
  meshes: MeshInfo[];
  camera: { x: number; y: number; z: number; fov: number; minDistance: number; maxDistance: number };
  scale: number;
  position: [number, number, number];
  rotation: [number, number, number];
  ambient: number;
  directional: number;
  autoRotate: number;
  background: string;
  shadow: number;
  updatedAt?: string;
  versions?: { version: number; fileName: string; size: number; at: string; assetId?: string }[];
}

export interface ThemeTokens {
  mode: ThemeMode;
  pageBackground: string;
  gradientTo: string;
  backgroundImage: string;
  primaryText: string;
  secondaryText: string;
  accent: string;
  headingFont: string;
  bodyFont: string;
  headingSize: number;
  bodySize: number;
  buttonBackground: string;
  buttonText: string;
  buttonBorder: string;
  buttonRadius: number;
  galleryBackground: string;
  galleryArrow: string;
  galleryIndicator: string;
  cardBackground: string;
  sectionSpacing: number;
  cardRadius: number;
}

export interface ThemeRecord {
  productId: ID;
  status: 'DRAFT' | 'PUBLISHED';
  tokens: ThemeTokens;
  versions: { id: ID; tokens: ThemeTokens; at: string; label: string }[];
  updatedAt: string;
}

export interface Product {
  id: ID;
  name: string;
  slug: string;
  sku: string;
  barcode?: string;
  collectionId: ID | '';
  category: string;
  tags: string[];
  materials: string;
  care: string;
  fit: string;
  weight: number;
  price: number;
  compareAt?: number;
  cost?: number;
  taxClass: string;
  colors: string[];
  variants: Variant[];
  description: string;
  shortDescription: string;
  story: string;
  status: ProductStatus;
  images: string[];
  model: Model3D;
  layers: ProductLayer[];
  features: ProductFeature[];
  onFootImages: string[];
  seo: { title: string; description: string };
  versions: { id: ID; at: string; label: string; snapshot: Partial<Product> }[];
  createdAt: string;
  updatedAt: string;
  isDemo?: boolean;
}

export interface Collection {
  id: ID;
  name: string;
  slug: string;
  story: string;
  artwork: string;
  status: 'DRAFT' | 'PUBLISHED' | 'ARCHIVED';
  productIds: ID[];
  releaseAt?: string;
  createdAt: string;
}

export interface Drop {
  id: ID;
  name: string;
  collectionId: ID;
  number: number;
  releaseAt: string;
  countdown: boolean;
  paused: boolean;
  earlyAccess: boolean;
  waitlistCount: number;
  status: 'SCHEDULED' | 'LIVE' | 'PAUSED' | 'ARCHIVED';
  createdAt: string;
}

export interface OrderItem {
  productId: ID;
  name: string;
  variantId: ID;
  size: string;
  color: string;
  qty: number;
  price: number;
  image: string;
}

export type PaymentStatus = 'PENDING' | 'PAID' | 'FAILED' | 'REFUNDED' | 'PARTIALLY_REFUNDED';
export type FulfillmentStatus = 'PENDING' | 'CONFIRMED' | 'PROCESSING' | 'PACKED' | 'SHIPPED' | 'OUT_FOR_DELIVERY' | 'DELIVERED' | 'CANCELLED' | 'RETURN_REQUESTED' | 'RETURNED';

export interface Order {
  id: ID;
  number: string;
  customerId: ID;
  customerName: string;
  email: string;
  items: OrderItem[];
  subtotal: number;
  discount: number;
  tax: number;
  shipping: number;
  total: number;
  paymentStatus: PaymentStatus;
  fulfillmentStatus: FulfillmentStatus;
  paymentMethod: string;
  channel: 'Online Store' | 'POS' | 'Marketplace';
  address: string;
  city: string;
  state: string;
  pincode: string;
  tracking?: string;
  notes: { id: ID; at: string; author: string; text: string }[];
  timeline: { id: ID; at: string; label: string }[];
  createdAt: string;
  isDemo?: boolean;
}

export interface Customer {
  id: ID;
  name: string;
  email: string;
  phone: string;
  city: string;
  state: string;
  marketingConsent: boolean;
  status: 'ACTIVE' | 'RESTRICTED';
  notes: string;
  preferredSizes: string[];
  joinedAt: string;
  isDemo?: boolean;
}

export interface ReturnRequest {
  id: ID;
  number: string;
  orderId: ID;
  customerName: string;
  reason: string;
  details: string;
  status: 'REQUESTED' | 'APPROVED' | 'REJECTED' | 'PICKED_UP' | 'INSPECTED' | 'REFUNDED' | 'EXCHANGED';
  items: string;
  refundAmount: number;
  evidence: string[];
  history: { at: string; label: string }[];
  createdAt: string;
}

export interface Discount {
  id: ID;
  code: string;
  type: 'PERCENT' | 'FIXED' | 'FREE_SHIPPING';
  value: number;
  scope: 'ALL' | 'COLLECTION' | 'PRODUCT';
  scopeId?: ID;
  minOrder: number;
  usageLimit: number;
  used: number;
  startsAt: string;
  endsAt: string;
  status: 'ACTIVE' | 'PAUSED' | 'EXPIRED';
}

export interface Campaign {
  id: ID;
  name: string;
  type: 'EMAIL' | 'LAUNCH' | 'RESTOCK' | 'ABANDONED_CART' | 'RETENTION';
  audience: string;
  subject: string;
  body: string;
  status: 'DRAFT' | 'SCHEDULED' | 'SENT';
  scheduledAt?: string;
  sentAt?: string;
  delivered: number;
  opened: number;
  clicked: number;
  createdAt: string;
}

export interface Review {
  id: ID;
  productId: ID;
  customerName: string;
  rating: number;
  title: string;
  body: string;
  verified: boolean;
  status: 'PENDING' | 'APPROVED' | 'FLAGGED';
  images: string[];
  response?: string;
  createdAt: string;
}

export interface MediaAsset {
  id: ID;
  name: string;
  type: 'IMAGE' | 'MODEL' | 'VIDEO' | 'TEXTURE' | 'DOCUMENT';
  mime: string;
  size: number;
  url: string;
  folder: string;
  tags: string[];
  protected: boolean;
  width?: number;
  height?: number;
  versions: number;
  createdAt: string;
}

export interface InventoryMovement {
  id: ID;
  at: string;
  productId: ID;
  variantId: ID;
  delta: number;
  reason: string;
  actor: string;
  stockAfter: number;
}

export interface NotificationItem {
  id: ID;
  title: string;
  body: string;
  category: 'Orders' | 'Payments' | 'Inventory' | 'Customers' | 'Returns' | 'Publishing' | '3D' | 'Marketing' | 'Security' | 'System';
  priority: 'LOW' | 'NORMAL' | 'HIGH';
  read: boolean;
  at: string;
  href?: string;
}

export interface AutomationWorkflow {
  id: ID;
  name: string;
  trigger: string;
  condition: string;
  action: string;
  enabled: boolean;
  testMode: boolean;
  lastRun?: string;
  runs: number;
  errors: number;
  createdAt: string;
}

export interface AuditLog {
  id: ID;
  at: string;
  actor: string;
  action: string;
  resource: string;
  previous?: string;
  next?: string;
  ip: string;
  result: 'SUCCESS' | 'DENIED' | 'FAILED';
}

export interface ActivityEvent {
  id: ID;
  at: string;
  type: string;
  label: string;
  detail: string;
  href?: string;
}

export interface TeamMember {
  id: ID;
  name: string;
  email: string;
  role: string;
  status: 'ACTIVE' | 'INVITED' | 'SUSPENDED';
  lastActive: string;
  mfa: boolean;
}

export interface Integration {
  id: ID;
  name: string;
  category: string;
  status: 'CONNECTED' | 'DISCONNECTED' | 'SANDBOX' | 'CONFIGURED';
  detail: string;
  requirements: string;
  lastSync?: string;
  error?: string;
}

export interface WebsiteSection {
  id: string;
  name: string;
  enabled: boolean;
  title: string;
  subtitle: string;
  cta: string;
}

export interface WebsiteSettings {
  announcement: string;
  navLinks: { label: string; href: string }[];
  heroProductId: ID;
  headline: string;
  tagline: string;
  ctaText: string;
  ctaHref: string;
  heroBackground: string;
  autoRotate: boolean;
  cursorResponsive: boolean;
  ambient: number;
  sections: WebsiteSection[];
  brandStory: string;
  newsletterCopy: string;
  footerLinks: { label: string; href: string }[];
  contactEmail: string;
  social: { label: string; href: string }[];
  status: 'DRAFT' | 'PUBLISHED';
  versions: { id: ID; at: string; label: string; data: Omit<WebsiteSettings, 'versions'> }[];
  updatedAt: string;
  publishedAt?: string;
}

export interface AnalyticsEvent {
  id: ID;
  at: string;
  type: string;
  productId?: ID;
  value?: number;
  session: string;
}

export interface ReportConfig {
  id: ID;
  name: string;
  type: string;
  range: string;
  format: 'CSV' | 'XLSX' | 'PDF';
  schedule: string;
  createdAt: string;
  lastRun?: string;
}

export interface Supplier {
  id: ID;
  name: string;
  contact: string;
  leadTime: number;
  rating: number;
}

export interface PurchaseOrder {
  id: ID;
  supplierId: ID;
  productId: ID;
  qty: number;
  size: string;
  status: 'DRAFT' | 'SENT' | 'RECEIVED';
  createdAt: string;
}

export interface DBState {
  products: Product[];
  collections: Collection[];
  drops: Drop[];
  orders: Order[];
  customers: Customer[];
  returns: ReturnRequest[];
  discounts: Discount[];
  campaigns: Campaign[];
  reviews: Review[];
  media: MediaAsset[];
  themes: ThemeRecord[];
  inventoryMovements: InventoryMovement[];
  notifications: NotificationItem[];
  automations: AutomationWorkflow[];
  auditLogs: AuditLog[];
  activity: ActivityEvent[];
  team: TeamMember[];
  customRoles: { id: string; name: string; permissions: string[] }[];
  integrations: Integration[];
  website: WebsiteSettings;
  analytics: AnalyticsEvent[];
  reports: ReportConfig[];
  suppliers: Supplier[];
  purchaseOrders: PurchaseOrder[];
  preferences: { theme: 'dark' | 'light' | 'system'; currency: string; timezone: string; dashboardWidgets: string[] };
}

export interface Session {
  name: string;
  email: string;
  role: string;
  permissions: string[];
  at: string;
  mode: 'LOCAL_DEMO' | 'API';
}
