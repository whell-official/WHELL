import "server-only";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";

export const dataDir = process.env.DATA_DIR ?? path.join(process.cwd(), ".data");

/** Reads a JSON file. A missing file gives the fallback; a damaged file throws (never silently reset). */
export async function readJson<T>(name: string, fallback: T): Promise<T> {
  try { return JSON.parse(await readFile(path.join(dataDir, name), "utf8")); }
  catch (e) { if ((e as NodeJS.ErrnoException).code === "ENOENT") return fallback; throw e; }
}

const queues = new Map<string, Promise<unknown>>();
/** Serialises read-modify-write per file and replaces the file atomically. Single-server only. */
export function updateJson<T, R>(name: string, fallback: T, change: (data: T) => R): Promise<R> {
  const run = (queues.get(name) ?? Promise.resolve()).then(async () => {
    const data = await readJson(name, fallback);
    const result = change(data);
    await mkdir(dataDir, { recursive: true, mode: 0o700 });
    const file = path.join(dataDir, name);
    await writeFile(`${file}.tmp`, JSON.stringify(data, null, 2), { mode: 0o600 });
    await rename(`${file}.tmp`, file);
    return result;
  });
  queues.set(name, run.catch(() => undefined));
  return run;
}
