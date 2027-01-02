import "server-only";
import type {
  OrderItemSummary,
  OrderRecord,
  PaginatedResult,
  PaginationParams,
  ServiceContext,
} from "./types";
import {
  normalizePagination,
  resolveSupabase,
  throwNormalizedDbError,
} from "./service-utils";

const ORDER_SELECT =
  "id, order_number, user_id, customer_name, customer_email, customer_phone, shipping_address, subtotal, status, payment_status, is_demo, created_at, updated_at";

const ORDER_ITEM_SELECT =
  "id, order_id, product_id, product_name, size, qty, unit_price";

function mapOrderRow(
  row: Record<string, unknown>,
  itemsByOrder?: Map<string, OrderItemSummary[]>
): OrderRecord {
  const id = String(row.id ?? "");
  return {
    id,
    orderNumber: String(row.order_number ?? ""),
    userId: typeof row.user_id === "string" ? row.user_id : null,
    customerName: String(row.customer_name ?? ""),
    customerEmail: String(row.customer_email ?? ""),
    customerPhone: String(row.customer_phone ?? ""),
    shippingAddress:
      row.shipping_address && typeof row.shipping_address === "object"
        ? (row.shipping_address as Record<string, unknown>)
        : {},
    subtotal: Number(row.subtotal ?? 0),
    status: (row.status as OrderRecord["status"]) ?? "placed",
    paymentStatus: (row.payment_status as OrderRecord["paymentStatus"]) ?? "demo",
    paymentMode:
      row.payment_mode === "razorpay_test" || row.payment_mode === "live" || row.payment_mode === "demo"
        ? row.payment_mode
        : Boolean(row.is_demo)
          ? "demo"
          : "razorpay_test",
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at ?? ""),
    updatedAt: String(row.updated_at ?? ""),
    items: itemsByOrder ? (itemsByOrder.get(id) ?? []) : undefined,
  };
}

export async function listOrdersForCurrentUser(
  options?: PaginationParams,
  ctx?: ServiceContext
): Promise<PaginatedResult<OrderRecord>> {
  const { page, pageSize, from, to } = normalizePagination(options);
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Order service requires Supabase.");

  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData?.user) {
    throw new Error("Authentication required.");
  }

  const { data, error, count } = await supabase
    .from("orders")
    .select(ORDER_SELECT, { count: "exact" })
    .eq("user_id", authData.user.id)
    .order("created_at", { ascending: false })
    .range(from, to);

  if (error) {
    throwNormalizedDbError(error, "Failed to load orders.");
  }

  const rows = (data ?? []) as Record<string, unknown>[];
  const orderIds = rows.map((r) => String(r.id));
  const itemsByOrder = new Map<string, OrderItemSummary[]>();

  if (orderIds.length) {
    const { data: itemRows, error: itemError } = await supabase
      .from("order_items")
      .select(ORDER_ITEM_SELECT)
      .in("order_id", orderIds);

    if (itemError) {
      throwNormalizedDbError(itemError, "Failed to load order items.");
    }

    for (const item of (itemRows ?? []) as Record<string, unknown>[]) {
      const orderId = String(item.order_id ?? "");
      const list = itemsByOrder.get(orderId) ?? [];
      list.push({
        id: String(item.id ?? ""),
        productId: String(item.product_id ?? ""),
        productName: String(item.product_name ?? ""),
        size: String(item.size ?? ""),
        qty: Number(item.qty ?? 0),
        unitPrice: Number(item.unit_price ?? 0),
      });
      itemsByOrder.set(orderId, list);
    }
  }

  const items = rows.map((r) => mapOrderRow(r, itemsByOrder));
  const total = typeof count === "number" ? count : items.length;

  return {
    items,
    total,
    page,
    pageSize,
    totalPages: Math.max(1, Math.ceil(total / pageSize)),
  };
}

export async function placeOrderViaRpc(
  params: {
    orderNumber: string;
    customerName: string;
    customerEmail: string;
    customerPhone: string;
    shippingAddress: Record<string, unknown>;
    items: { productId: string; size: string; qty: number }[];
    idempotencyKey: string;
    isDemo?: boolean;
  },
  ctx?: ServiceContext
): Promise<unknown> {
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Order service requires Supabase.");

  const isDemo = params.isDemo ?? true;
  const { data, error } = await supabase.rpc("place_order", {
    p_order_number: params.orderNumber,
    p_customer_name: params.customerName,
    p_customer_email: params.customerEmail,
    p_customer_phone: params.customerPhone,
    p_shipping_address: params.shippingAddress,
    p_items: params.items,
    p_idempotency_key: params.idempotencyKey,
    p_is_demo: isDemo,
    p_payment_mode: isDemo ? "demo" : "razorpay_test",
  });

  if (error) {
    throwNormalizedDbError(error, "Could not place order.");
  }

  return data;
}

export async function updateOrderStatusViaRpc(
  orderId: string,
  status: OrderRecord["status"],
  ctx?: ServiceContext
): Promise<unknown> {
  if (!orderId?.trim()) throw new Error("Order ID is required.");
  const supabase = await resolveSupabase(ctx);
  if (!supabase) throw new Error("Order service requires Supabase.");

  const { data, error } = await supabase.rpc("update_order_status", {
    p_order_id: orderId,
    p_status: status,
  });

  if (error) {
    throwNormalizedDbError(error, "Could not update order status.");
  }

  return data;
}
