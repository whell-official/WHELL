# WHELL — Phase 7F: Final Production Approval Checklist

**Target:** `gaevrblykunymdothkoi`  
**Date:** 2026-12-29  

> **Technical readiness does not equal production deployment authorization.**

## A. Technical & Evidence Gates
| # | Gate Item | Status | Notes |
|---|---|---|---|
| 1 | Staging validation (`0015` `T1`–`T3`, RLS, `T5a`/`T5b`, `0016` `J1`–`J4`, visibility) | **PASS** | Completed on `obuzcvqfzkgmaicpzzad` |
| 2 | Production constraints, checkout `pg_get_functiondef`, RLS, media rows (`admin,deleted,false,2`; `temporary,deleted,false,4`) | **VERIFIED** | Owner SQL Editor evidence |
| 3 | Production `0017` `media_public_active_read` policy verified + canonical file created | **VERIFIED** | [0017_media_public_read_privacy_hardening.sql](file:///d:/whell-store-updated/whell/supabase/migrations_proposed/0017_media_public_read_privacy_hardening.sql) |

## B. Owner Backup / PITR Verification Gate (All Unverified = Pending)
| # | Backup / Recovery Item | Status | Owner Verification |
|---|---|---|---|
| 4 | Latest automated backup timestamp verified | **PENDING / REQUIRES HUMAN APPROVAL** | `[ ] Timestamp recorded: __________` |
| 5 | PITR availability confirmed on `gaevrblykunymdothkoi` | **PENDING / REQUIRES HUMAN APPROVAL** | `[ ] Enabled / [ ] Disabled` |
| 6 | Recovery window & restore feasibility confirmed | **PENDING / REQUIRES HUMAN APPROVAL** | `[ ] Confirmed` |
| 7 | Estimated recovery downtime accepted by release owner | **PENDING / REQUIRES HUMAN APPROVAL** | `[ ] Accepted` |
| 8 | Explicit human release sign-off | **PENDING / REQUIRES HUMAN APPROVAL** | `[ ] Approved by: __________` |

## C. Execution Sequence (Pending Sign-Off)
1. `[ ]` Promote **only** `0015` and `0016` into `supabase/migrations/`, apply them on `gaevrblykunymdothkoi` (with `SET LOCAL lock_timeout = '5s'; SET LOCAL statement_timeout = '30s';` inside `BEGIN; ... COMMIT;`), and verify both succeeded.
2. `[ ]` Promote canonical `0017` into `supabase/migrations/` and reconcile **only** `0017` in `schema_migrations` (`supabase migration repair --status applied 0017 --db-url "$PROD_DB_URL"` — no SQL re-execution), then verify with `supabase migration list --db-url "$PROD_DB_URL"`.
3. `[ ]` Deploy updated Next.js app (`main`).
4. `[ ]` Run post-deployment verification (`NOT TESTED`).
