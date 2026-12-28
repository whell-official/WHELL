import "server-only";
import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { PublicUser, RegisterValues } from "@/lib/validation/auth";

/*
 * Accounts are kept in a JSON file. That suits one server with a persistent disk.
 * Before using serverless hosting or several servers, replace read()/update() with a database.
 */
interface UserRecord extends PublicUser { salt: string; hash: string; createdAt: string }
interface Db { users: UserRecord[]; sessions: { token: string; email: string; expires: number }[] }

export const SESSION_COOKIE = "whell_session";
export const SESSION_SECONDS = 60 * 60 * 24 * 14;
const dir = process.env.DATA_DIR ?? path.join(process.cwd(), ".data");
const file = path.join(dir, "accounts.json");

async function read(): Promise<Db> {
  try { return JSON.parse(await readFile(file, "utf8")); }
  catch (e) {
    // never treat a damaged file as empty: the next write would erase every account
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return { users: [], sessions: [] };
    throw e;
  }
}
let queue: Promise<unknown> = Promise.resolve();
function update<T>(change: (db: Db) => T): Promise<T> {
  const run = queue.then(async () => {
    const db = await read();
    db.sessions = db.sessions.filter((s) => s.expires > Date.now());
    const result = change(db);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    await writeFile(`${file}.tmp`, JSON.stringify(db, null, 2), { mode: 0o600 });
    await rename(`${file}.tmp`, file);
    return result;
  });
  queue = run.catch(() => undefined);
  return run;
}

const derive = (password: string, salt: string) =>
  new Promise<Buffer>((ok, fail) => scrypt(password, salt, 64, (e, key) => (e ? fail(e) : ok(key))));
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
const publicUser = ({ name, email, phone, updates }: UserRecord): PublicUser => ({ name, email, phone, updates });

async function startSession(email: string) {
  const token = randomBytes(32).toString("base64url");
  await update((db) => db.sessions.push({ token: digest(token), email, expires: Date.now() + SESSION_SECONDS * 1000 }));
  return token;
}

export async function register(v: RegisterValues) {
  const email = v.email.trim().toLowerCase();
  const salt = randomBytes(16).toString("hex");
  const record: UserRecord = {
    name: v.name.trim(), email, phone: v.phone.trim(), updates: v.updates,
    salt, hash: (await derive(v.password, salt)).toString("hex"), createdAt: new Date().toISOString(),
  };
  const created = await update((db) => {
    if (db.users.some((u) => u.email === email)) return false;
    db.users.push(record);
    return true;
  });
  return created ? { user: publicUser(record), token: await startSession(email) } : null;
}

export async function login(email: string, password: string) {
  const user = (await read()).users.find((u) => u.email === email.trim().toLowerCase());
  // hash even for unknown emails so response time does not reveal which exist
  const key = await derive(password, user?.salt ?? "0".repeat(32));
  if (!user || !timingSafeEqual(key, Buffer.from(user.hash, "hex"))) return null;
  return { user: publicUser(user), token: await startSession(user.email) };
}

export async function userFor(token: string | undefined) {
  if (!token) return null;
  const db = await read();
  const session = db.sessions.find((s) => s.token === digest(token) && s.expires > Date.now());
  const user = db.users.find((u) => u.email === session?.email);
  return user ? publicUser(user) : null;
}

export async function logout(token: string | undefined) {
  if (token) await update((db) => { db.sessions = db.sessions.filter((s) => s.token !== digest(token)); });
}
