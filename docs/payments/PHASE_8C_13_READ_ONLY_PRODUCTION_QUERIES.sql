-- ============================================================================
-- WHELL Phase 8C.13 — Strictly Read-Only Production Database Verification
-- Target Project: gaevrblykunymdothkoi (Production)
-- Instructions: Run each numbered query section independently in Supabase
--               Dashboard -> SQL Editor. All statements are SELECT-only and
--               expose zero customer PII or secrets.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Query 1: Migration History Verification (Confirm 0001-0017 applied, 0018 absent)
-- ----------------------------------------------------------------------------
SELECT version, name
FROM supabase_migrations.schema_migrations
ORDER BY version;

-- ----------------------------------------------------------------------------
-- Query 2: Target Function Metadata, Signatures, Owner, SECURITY DEFINER, ACLs
-- ----------------------------------------------------------------------------
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  p.pronargs AS arg_count,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_get_function_result(p.oid) AS return_type,
  pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS is_security_definer,
  p.proconfig AS search_path_config,
  p.proacl AS acl
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('place_order', 'update_order_status'))
   OR (n.nspname = 'private' AND p.proname = 'place_order_atomic')
ORDER BY n.nspname, p.proname, p.pronargs;

-- ----------------------------------------------------------------------------
-- Query 3: Full Function Definitions (Compare against Migrations 0011, 0012, 0016)
-- ----------------------------------------------------------------------------
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS identity_args,
  pg_get_functiondef(p.oid) AS function_definition
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('place_order', 'update_order_status'))
   OR (n.nspname = 'private' AND p.proname = 'place_order_atomic')
ORDER BY n.nspname, p.proname, p.pronargs;

-- ----------------------------------------------------------------------------
-- Query 4: Function EXECUTE Privileges for anon, authenticated, service_role, postgres
-- ----------------------------------------------------------------------------
SELECT
  specific_schema,
  routine_name,
  grantee,
  privilege_type
FROM information_schema.routine_privileges
WHERE (specific_schema = 'public' AND routine_name IN ('place_order', 'update_order_status'))
   OR (specific_schema = 'private' AND routine_name = 'place_order_atomic')
ORDER BY specific_schema, routine_name, grantee;

-- ----------------------------------------------------------------------------
-- Query 4b: Effective EXECUTE Privilege Check per Role
-- ----------------------------------------------------------------------------
SELECT
  n.nspname || '.' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')' AS func_sig,
  has_function_privilege('anon', p.oid, 'EXECUTE') AS anon_exec,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_exec,
  has_function_privilege('service_role', p.oid, 'EXECUTE') AS service_role_exec,
  has_function_privilege('postgres', p.oid, 'EXECUTE') AS postgres_exec
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE (n.nspname = 'public' AND p.proname IN ('place_order', 'update_order_status'))
   OR (n.nspname = 'private' AND p.proname = 'place_order_atomic')
ORDER BY 1;

-- ----------------------------------------------------------------------------
-- Query 5: Historical Production Orders Classification (Aggregate Only — No PII)
-- ----------------------------------------------------------------------------
SELECT
  count(*) AS total_orders,
  count(*) FILTER (WHERE is_demo = true) AS is_demo_true_count,
  count(*) FILTER (WHERE is_demo = false) AS is_demo_false_count,
  min(created_at) AS earliest_order_at,
  max(created_at) AS latest_order_at
FROM public.orders;

-- ----------------------------------------------------------------------------
-- Query 5b: Orders Grouped by is_demo, status, and payment_status (No PII)
-- ----------------------------------------------------------------------------
SELECT
  is_demo,
  status,
  payment_status,
  count(*) AS order_count,
  min(created_at) AS earliest_at,
  max(created_at) AS latest_at
FROM public.orders
GROUP BY is_demo, status, payment_status
ORDER BY is_demo, status, payment_status;

-- ----------------------------------------------------------------------------
-- Query 6: Constraints and Indexes on orders, order_items, product_variants
-- ----------------------------------------------------------------------------
SELECT
  c.conrelid::regclass AS table_name,
  c.conname AS constraint_name,
  c.contype AS constraint_type,
  pg_get_constraintdef(c.oid) AS definition
FROM pg_constraint c
WHERE c.conrelid IN (
  'public.orders'::regclass,
  'public.order_items'::regclass,
  'public.product_variants'::regclass
)
ORDER BY 1, c.contype, c.conname;

-- ----------------------------------------------------------------------------
-- Query 6b: Indexes on orders, order_items, product_variants
-- ----------------------------------------------------------------------------
SELECT
  tablename,
  indexname,
  indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND tablename IN ('orders', 'order_items', 'product_variants')
ORDER BY tablename, indexname;

-- ----------------------------------------------------------------------------
-- Query 7: Triggers on orders, order_items, product_variants
-- ----------------------------------------------------------------------------
SELECT
  tgrelid::regclass AS table_name,
  tgname AS trigger_name,
  pg_get_triggerdef(oid) AS trigger_definition
FROM pg_trigger
WHERE tgrelid IN (
  'public.orders'::regclass,
  'public.order_items'::regclass,
  'public.product_variants'::regclass
)
  AND NOT tgisinternal
ORDER BY 1, tgname;

-- ----------------------------------------------------------------------------
-- Query 8: RLS Status, Policies, and Confirmation that 0018 Objects Are Absent
-- ----------------------------------------------------------------------------
SELECT
  tablename,
  rowsecurity
FROM pg_tables
WHERE schemaname = 'public'
  AND tablename IN ('orders', 'order_items', 'product_variants', 'payment_attempts', 'payment_webhook_events')
ORDER BY tablename;

-- ----------------------------------------------------------------------------
-- Query 8b: RLS Policies on orders, order_items, product_variants
-- ----------------------------------------------------------------------------
SELECT
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
  AND tablename IN ('orders', 'order_items', 'product_variants')
ORDER BY tablename, policyname;

-- ----------------------------------------------------------------------------
-- Query 8c: Confirm orders.payment_mode and orders.expires_at Are Absent
-- ----------------------------------------------------------------------------
SELECT column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND table_name = 'orders'
ORDER BY ordinal_position;

-- ----------------------------------------------------------------------------
-- Query 9A: Functions and Procedures Referencing Checkout Objects (prokind IN ('f','p'))
-- ----------------------------------------------------------------------------
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  p.prokind AS object_type,
  pg_get_function_identity_arguments(p.oid) AS identity_args
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname IN ('public', 'private')
  AND p.prokind IN ('f', 'p')
  AND (
    pg_get_functiondef(p.oid) ILIKE '%place_order%'
    OR pg_get_functiondef(p.oid) ILIKE '%update_order_status%'
    OR pg_get_functiondef(p.oid) ILIKE '%public.orders%'
  )
ORDER BY n.nspname, p.proname;

-- ----------------------------------------------------------------------------
-- Query 9B: Direct Catalog Dependencies (pg_depend) on Target Functions
-- ----------------------------------------------------------------------------
SELECT
  d.classid::regclass AS dependent_class,
  d.objid,
  d.deptype,
  target_ns.nspname || '.' || target_proc.proname || '(' || pg_get_function_identity_arguments(target_proc.oid) || ')' AS referenced_function
FROM pg_depend d
JOIN pg_proc target_proc ON target_proc.oid = d.refobjid
JOIN pg_namespace target_ns ON target_ns.oid = target_proc.pronamespace
WHERE d.refclassid = 'pg_proc'::regclass
  AND (
    (target_ns.nspname = 'public' AND target_proc.proname IN ('place_order', 'update_order_status'))
    OR (target_ns.nspname = 'private' AND target_proc.proname = 'place_order_atomic')
  )
  AND d.deptype IN ('n', 'a', 'i');
