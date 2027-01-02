import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function gone() {
  return NextResponse.json(
    {
      ok: false,
      user: null,
      error: "Legacy authentication has been removed. Use Supabase Auth.",
    },
    { status: 410, headers: { "Cache-Control": "no-store" } }
  );
}

export async function GET() {
  return gone();
}

export async function POST() {
  return gone();
}
