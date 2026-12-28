import "server-only";
import type { ServiceContext, VariantAvailability } from "./types";
import { resolveSupabase, throwNormalizedDbError } from "./service-utils";

const VARIANT_SELECT = "product_id, size, color, sku, stock, reserved";

export async function getVariantAvailabilityForProduct(
  productId: string,
  ctx?: ServiceContext
): Promise<VariantAvailability[]> {
  if (!productId?.trim()) return [];
  const supabase = await resolveSupabase(ctx);
  if (!supabase) return [];

  const { data, error } = await supabase
    .from("product_variants")
    .select(VARIANT_SELECT)
    .eq("product_id", productId)
    .order("size", { ascending: true });

  if (error) {
    throwNormalizedDbError(error, "Failed to load variant inventory.");
  }

  return ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const stock = Number(row.stock ?? 0);
    const reserved = Number(row.reserved ?? 0);
    return {
      productId: String(row.product_id ?? productId),
      size: String(row.size ?? ""),
      color: String(row.color ?? ""),
      sku: String(row.sku ?? ""),
      stock,
      reserved,
      available: Math.max(0, stock - reserved),
    };
  });
}

export async function checkVariantStock(
  productId: string,
  size: string,
  requestedQty: number,
  ctx?: ServiceContext
): Promise<{ available: boolean; remaining: number }> {
  if (!productId?.trim() || !size?.trim() || !Number.isInteger(requestedQty) || requestedQty < 1) {
    return { available: false, remaining: 0 };
  }

  const supabase = await resolveSupabase(ctx);
  if (!supabase) {
    return { available: false, remaining: 0 };
  }

  const { data, error } = await supabase
    .from("product_variants")
    .select("stock, reserved")
    .eq("product_id", productId)
    .eq("size", size)
    .maybeSingle();

  if (error) {
    throwNormalizedDbError(error, "Failed to verify variant stock.");
  }

  if (!data) {
    return { available: false, remaining: 0 };
  }

  const stock = Number((data as { stock?: unknown }).stock ?? 0);
  const reserved = Number((data as { reserved?: unknown }).reserved ?? 0);
  const remaining = Math.max(0, stock - reserved);
  return {
    available: remaining >= requestedQty,
    remaining,
  };
}
