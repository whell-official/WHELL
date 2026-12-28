import { readUpload, sniff, MIME } from "@/lib/media/server";

export const runtime = "nodejs";
export async function GET(_: Request, { params }: { params: Promise<{ name: string }> }) {
  const buf = await readUpload((await params).name);
  const kind = buf && sniff(buf);
  if (!buf || !kind) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(buf), { headers: { "Content-Type": MIME[kind], "X-Content-Type-Options": "nosniff", "Cache-Control": "public, max-age=31536000, immutable" } });
}
