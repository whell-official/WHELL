import fs from "node:fs";
import path from "node:path";
import { createIsolatedClient } from "./db-safety.mjs";

export const TEST_IDS = {
  customerId: "00000000-0000-4000-8000-000000000101",
  staffId: "00000000-0000-4000-8000-000000000102",
  productId: "prod-8c8-test-shoe",
};

async function main() {
  const { client, info } = await createIsolatedClient();
  try {
    console.log(`Connected to isolated DB: ${info.db} as ${info.usr}`);
    const root = process.cwd();
    const migDir = path.join(root, "supabase", "migrations");
    const files = fs
      .readdirSync(migDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    for (const file of files) {
      const sql = fs.readFileSync(path.join(migDir, file), "utf8");
      await client.query(sql);
    }

    // Seed disposable test users, roles, product, and multi-size variants
    await client.query(
      `insert into auth.users (id, email) values ($1, 'cust-8c8@whell.test'), ($2, 'staff-8c8@whell.test')
       on conflict (id) do nothing`,
      [TEST_IDS.customerId, TEST_IDS.staffId]
    );
    await client.query(
      `insert into public.user_roles (user_id, role, is_active)
       values ($1, 'customer', true), ($2, 'staff', true)
       on conflict (user_id) do update set role = excluded.role, is_active = true`,
      [TEST_IDS.customerId, TEST_IDS.staffId]
    );
    await client.query(
      `insert into public.products (id, name, slug, price, status, visibility)
       values ($1, '8C8 Test Runner', '8c8-test-runner', 4999, 'published', 'public')
       on conflict (id) do update set price = 4999, status = 'published', visibility = 'public'`,
      [TEST_IDS.productId]
    );
    await client.query(
      `insert into public.product_variants (product_id, size, stock)
       values ($1, 'UK 8', 10), ($1, 'UK 9', 10)
       on conflict (product_id, size) do update set stock = 10`,
      [TEST_IDS.productId]
    );

    console.log("Isolated 0001-0018.1 setup and fixtures complete.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
