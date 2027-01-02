import { createIsolatedClient } from "./db-safety.mjs";
import { TEST_IDS } from "./setup-0018.mjs";

async function main() {
  const { client } = await createIsolatedClient();
  try {
    await client.query("delete from public.payment_webhook_events where event_id like 'evt_8c8_%'");
    await client.query("delete from public.orders where order_number like 'ORD-8C8-%'");
    await client.query("delete from public.audit_logs where resource like 'ORD-8C8-%'");
    await client.query("delete from public.product_variants where product_id = $1", [TEST_IDS.productId]);
    await client.query("delete from public.products where id = $1", [TEST_IDS.productId]);
    console.log("Isolated 8C.8 teardown complete.");
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
