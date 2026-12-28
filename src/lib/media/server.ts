import "server-only";
import { randomBytes } from "node:crypto";
import { mkdir, readdir, readFile, rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { dataDir } from "@/lib/store/json";

const dir = path.join(dataDir, "uploads");
export const NAME = /^[A-Za-z0-9][A-Za-z0-9._-]{0,100}$/;
export const MAX_IMAGE = 8 * 1024 * 1024;
export const MAX_GLB = 50 * 1024 * 1024;

/** Type comes from the file's own bytes, never from its name or the browser's claim. */
export function sniff(buf: Buffer): "png" | "jpg" | "webp" | "glb" | null {
  if (buf.length < 16) return null;
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "png";
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "jpg";
  if (buf.toString("ascii", 0, 4) === "RIFF" && buf.toString("ascii", 8, 12) === "WEBP") return "webp";
  if (buf.toString("ascii", 0, 4) === "glTF" && buf.readUInt32LE(4) === 2) return "glb";
  return null;
}
export const MIME = { png: "image/png", jpg: "image/jpeg", webp: "image/webp", glb: "model/gltf-binary" } as const;

export async function saveUpload(buf: Buffer, originalName: string): Promise<{ error?: string; name?: string; kind?: string }> {
  const kind = sniff(buf);
  if (!kind) return { error: "Only PNG, JPG, WebP images and .glb models are accepted." };
  if (kind === "glb" ? buf.length > MAX_GLB : buf.length > MAX_IMAGE) return { error: kind === "glb" ? "Models can be 50 MB at most." : "Images can be 8 MB at most." };
  const base = originalName.replace(/\.[^.]*$/, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "file";
  const name = `${base}-${randomBytes(4).toString("hex")}.${kind}`;
  await mkdir(dir, { recursive: true, mode: 0o700 });
  await writeFile(path.join(dir, name), buf, { mode: 0o600 });
  return { name, kind };
}

export async function listMedia() {
  try {
    const names = (await readdir(dir)).filter((n) => NAME.test(n));
    const rows = await Promise.all(names.map(async (n) => ({ name: n, url: `/media/${n}`, size: (await stat(path.join(dir, n))).size, kind: n.endsWith(".glb") ? "glb" : "image", at: (await stat(path.join(dir, n))).mtimeMs })));
    return rows.sort((a, b) => b.at - a.at);
  } catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return []; throw e; }
}

export async function readUpload(name: string) {
  if (!NAME.test(name)) return null;
  try { return await readFile(path.join(dir, name)); } catch { return null; }
}
export async function deleteUpload(name: string) {
  if (!NAME.test(name)) return false;
  await rm(path.join(dir, name), { force: true });
  return true;
}

/** Part names inside a .glb, so layers can be matched to real meshes. */
export function glbNames(buf: Buffer): string[] {
  try {
    if (sniff(buf) !== "glb" || buf.toString("ascii", 16, 20) !== "JSON") return [];
    const json = JSON.parse(buf.toString("utf8", 20, 20 + buf.readUInt32LE(12)));
    const all = [...(json.nodes ?? []), ...(json.meshes ?? [])].map((x: { name?: unknown }) => x.name).filter((n): n is string => typeof n === "string" && n.length > 0);
    return [...new Set(all)];
  } catch { return []; }
}

/** Resolves a /media/... or /models/products/... URL to bytes. */
export async function readModelByUrl(url: string) {
  const m = /^\/(media|models\/products)\/([A-Za-z0-9._-]+)$/.exec(url);
  if (!m || !NAME.test(m[2])) return null;
  if (m[1] === "media") return readUpload(m[2]);
  try { return await readFile(path.join(process.cwd(), "public", "models", "products", m[2])); } catch { return null; }
}
