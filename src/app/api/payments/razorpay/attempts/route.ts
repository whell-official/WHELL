import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { fetchVerifiedRole, isAdminRole } from "@/lib/supabase/roles";

export const runtime = "nodejs";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ ok: true, items: [], isAdmin: false });
  }

  const supabase = await createClient();
  const { data: authData, error: authError } = await supabase.auth.getUser();
  if (authError || !authData.user) {
    return NextResponse.json({ ok: false, error: "Authentication required." }, { status: 401 });
  }

  const verified = await fetchVerifiedRole(supabase, authData.user.id);
  if (!verified) {
    return NextResponse.json({ ok: false, error: "Access denied." }, { status: 403 });
  }

  const adminAccess = isAdminRole(verified.role);
  let query = supabase
    .from("payment_attempts")
    .select(
      "id, order_id, user_id, provider, mode, razorpay_order_id, razorpay_payment_id, amount_paise, currency, status, failure_reason, verified_at, created_at"
    )
    .order("created_at", { ascending: false })
    .limit(50);

  if (!adminAccess) {
    query = query.eq("user_id", authData.user.id);
  }

  const { data, error } = await query;
  if (error) {
    // Graceful degradation before Migration 0018 is applied
    return NextResponse.json({ ok: true, items: [], isAdmin: adminAccess, migrationPending: true });
  }

  return NextResponse.json({
    ok: true,
    isAdmin: adminAccess,
    items: data ?? [],
  });
}
