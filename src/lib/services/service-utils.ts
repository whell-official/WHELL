import "server-only";
import { createClient } from "@/lib/supabase/server";
import { createPublicClient } from "@/lib/supabase/public";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { normalizeError } from "@/lib/errors/app-error";
import type { PaginationParams, ServiceContext, SupabaseClientLike } from "./types";

export const DEFAULT_PAGE_SIZE = 24;
export const MAX_PAGE_SIZE = 100;

export function normalizePagination(params?: PaginationParams): {
  page: number;
  pageSize: number;
  from: number;
  to: number;
} {
  const page = Math.max(1, Math.floor(Number(params?.page) || 1));
  const pageSize = Math.min(MAX_PAGE_SIZE, Math.max(1, Math.floor(Number(params?.pageSize) || DEFAULT_PAGE_SIZE)));
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;
  return { page, pageSize, from, to };
}

export function shouldAllowFallback(ctx?: ServiceContext): boolean {
  if (typeof ctx?.allowFallback === "boolean") return ctx.allowFallback;
  return !isSupabaseConfigured() || process.env.ALLOW_CATALOG_FALLBACK === "true";
}

export function logFallbackUsage(domain: string, reason: string): void {
  if (process.env.NODE_ENV !== "production") {
    console.warn(`[services/${domain}] Using static fallback: ${reason}`);
  }
}

export function isMissingSchemaObjectError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = String((error as { code?: unknown }).code ?? "");
  const message = String((error as { message?: unknown }).message ?? "").toLowerCase();
  return (
    code === "42P01" ||
    code === "42703" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("could not find the table")
  );
}

export async function resolveSupabase(ctx?: ServiceContext): Promise<SupabaseClientLike | null> {
  if (ctx?.supabase) return ctx.supabase;
  if (!isSupabaseConfigured()) return null;
  return createClient();
}

export function resolvePublicSupabase(ctx?: ServiceContext): SupabaseClientLike | null {
  if (ctx?.supabase) return ctx.supabase;
  if (!isSupabaseConfigured()) return null;
  return createPublicClient() as unknown as SupabaseClientLike;
}

export function throwNormalizedDbError(error: unknown, fallbackMessage: string): never {
  const normalized = normalizeError(error, "database", fallbackMessage);
  throw new Error(normalized.message);
}

const SAFE_RELATIVE_HREF = /^\/([^/\\].*)?$/;
const SAFE_HTTPS_HREF =
  /^https:\/\/([A-Za-z0-9]([A-Za-z0-9-]{0,61}[A-Za-z0-9])?\.)+[A-Za-z]{2,63}(:([1-9][0-9]{0,3}|[1-5][0-9]{4}|6[0-4][0-9]{3}|65[0-4][0-9]{2}|655[0-2][0-9]|6553[0-5]))?(\/[^\s\\]*)?$/;

export function isSafeCtaHref(href: string): boolean {
  if (href === "") return true;
  if (/[\s\\]/.test(href) || /[\u0000-\u001F\u007F]/.test(href)) return false;
  if (/%[01][0-9a-f]/i.test(href) || /%7f/i.test(href) || /^\/%2f/i.test(href) || /^\/%5c/i.test(href)) {
    return false;
  }
  return SAFE_RELATIVE_HREF.test(href) || SAFE_HTTPS_HREF.test(href);
}
