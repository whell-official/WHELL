import { NextResponse, type NextRequest } from "next/server";
import { login, logout, register, SESSION_COOKIE, SESSION_SECONDS, userFor } from "@/lib/auth/server";
import { validateRegister, type RegisterValues } from "@/lib/validation/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
type Ctx = { params: Promise<{ action: string }> };

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "no-store" } });
const fail = (error: string, status: number) => reply({ user: null, error }, status);

/* Simple per-process limiter. Use a shared store (or your host's firewall) in production. */
const hits = new Map<string, { n: number; until: number }>();
function limited(key: string, max: number) {
  const now = Date.now();
  const h = hits.get(key);
  if (!h || h.until < now) { hits.set(key, { n: 1, until: now + 10 * 60_000 }); return false; }
  return ++h.n > max;
}

function withSession(req: NextRequest, body: object, token: string, maxAge = SESSION_SECONDS) {
  const res = reply(body);
  const local = /^(localhost|127\.0\.0\.1)$/.test(req.nextUrl.hostname);
  res.cookies.set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", path: "/", maxAge, secure: process.env.NODE_ENV === "production" && !local });
  return res;
}

export async function GET(req: NextRequest, { params }: Ctx) {
  if ((await params).action !== "me") return fail("Not found.", 404);
  return reply({ user: await userFor(req.cookies.get(SESSION_COOKIE)?.value) });
}

export async function POST(req: NextRequest, { params }: Ctx) {
  const { action } = await params;
  // block cross-site form posts
  const origin = req.headers.get("origin");
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  if (!req.headers.get("content-type")?.startsWith("application/json") || (origin && URL.parse(origin)?.host !== host))
    return fail("Request not allowed.", 403);
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") return fail("Invalid request.", 400);
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const str = (k: string) => (typeof body[k] === "string" ? (body[k] as string) : "");

  if (action === "register") {
    if (limited(`register:${ip}`, 20)) return fail("Too many attempts. Try again in a few minutes.", 429);
    const values: RegisterValues = { name: str("name"), email: str("email"), phone: str("phone"), password: str("password"), confirm: str("confirm"), updates: body.updates === true };
    const problem = Object.values(validateRegister(values))[0];
    if (problem) return fail(problem, 400);
    const result = await register(values);
    return result ? withSession(req, { user: result.user }, result.token) : fail("An account with this email already exists. Sign in instead.", 409);
  }
  if (action === "login") {
    const email = str("email").trim().toLowerCase(), password = str("password");
    if (limited(`login:${email}`, 8) || limited(`login-ip:${ip}`, 40)) return fail("Too many attempts. Try again in a few minutes.", 429);
    const result = password.length <= 128 ? await login(email, password) : null;
    return result ? withSession(req, { user: result.user }, result.token) : fail("Email or password is incorrect.", 401);
  }
  if (action === "logout") {
    await logout(req.cookies.get(SESSION_COOKIE)?.value);
    return withSession(req, { user: null }, "", 0);
  }
  return fail("Not found.", 404);
}
