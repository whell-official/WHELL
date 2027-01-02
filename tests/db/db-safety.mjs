// Safety guard and connection factory for isolated PostgreSQL 0018.1 integration tests.
// NEVER connects to production (gaevrblykunymdothkoi) or staging (obuzcvqfzkgmaicpzzad).

const FORBIDDEN_REFS = ["gaevrblykunymdothkoi", "obuzcvqfzkgmaicpzzad"];

export function getIsolatedDbUrl() {
  const url = process.env.ISOLATED_TEST_DB_URL?.trim() || "";
  if (!url) {
    throw new Error("BLOCKED: ISOLATED_TEST_DB_URL is not configured.");
  }
  const lower = url.toLowerCase();
  for (const ref of FORBIDDEN_REFS) {
    if (lower.includes(ref)) {
      throw new Error(`ABORTED: Refusing to connect to protected Supabase project (${ref}).`);
    }
  }
  return url;
}

export async function createIsolatedClient() {
  const connectionString = getIsolatedDbUrl();
  let pg;
  try {
    pg = await import("pg");
  } catch {
    throw new Error("BLOCKED: npm package 'pg' is not installed in this workspace.");
  }
  const Client = pg.Client ?? pg.default?.Client;
  const client = new Client({ connectionString });
  await client.connect();

  const { rows } = await client.query(
    "SELECT current_database() AS db, current_user AS usr, version() AS ver"
  );
  const info = rows[0] || {};
  if (String(info.db || "").includes("gaevrblykunymdothkoi")) {
    await client.end();
    throw new Error("ABORTED: Connected database matched forbidden production reference.");
  }
  return { client, info };
}
