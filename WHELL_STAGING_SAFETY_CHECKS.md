# WHELL — Staging Safety Checks (Mandatory Pre-Command Guardrails)

1. **Production Ref Blocklist:** Always verify `project_ref != 'gaevrblykunymdothkoi'` before running any SQL or CLI command.
2. **Never Use `--linked` for Staging:** `supabase/.temp/project-ref` is currently `gaevrblykunymdothkoi`. Never run `supabase db push --linked` or `supabase migration repair --linked` for staging tests. Always pass explicit `--db-url` from `.env.staging.local` or use the staging project's own SQL Editor.
3. **SQL Identity Verification Before Every Run:**
   ```sql
   SELECT current_database(), current_user, inet_server_addr(), version();
   ```
   Confirm you are connected to `whell-staging-0015`, **not** `gaevrblykunymdothkoi`.
4. **Secret Hygiene:** Never commit `.env.staging.local` and never paste `STAGING_DB_URL`, passwords, or keys into reports or logs.
5. **Production `.env.local` Protection:** Never overwrite `.env.local` with staging values.
