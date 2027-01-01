import { NextResponse } from "next/server";
import { requireMediaActor } from "@/lib/auth/admin-api";
import { normalizeError } from "@/lib/errors/app-error";

export const runtime = "nodejs";

export async function GET() {
  const auth = await requireMediaActor({ allowStaffRead: true });
  if (!auth.ok) return auth.response;

  const { data, error } = await auth.actor.supabase
    .from("products")
    .select("id, slug, name, status, visibility, model_url")
    .order("id", { ascending: true });

  if (error) {
    const normalized = normalizeError(error, "database", "Could not load products.");
    return NextResponse.json(
      { ok: false, error: normalized.message, code: normalized.code },
      { status: normalized.status }
    );
  }

  return NextResponse.json({
    ok: true,
    items: data ?? [],
  });
}
