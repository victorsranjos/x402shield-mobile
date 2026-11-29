# x402Shield Mobile — Supabase Bridge (`SUPABASE_BRIDGE`)

PostgreSQL schema, Row Level Security (RLS) trust boundaries, and Supabase Realtime configuration for `x402Shield`, implementing `sec-13` and `sec-14` of `docs/architecture/DATA_AND_INTERFACE_SPEC.md`.

## Migrations

Apply migrations in order:

1. `migrations/0001_schema.sql` — Creates the 5 canonical tables (`vaults`, `merchant_labels`, `sessions`, `payment_events`, `escalations`), enforces `bigint` for all 6-decimal atomic USDC quantities, enforces domain `CHECK` constraints, creates `idx_payment_events_vault_created`, and creates the partial unique index `one_pending_escalation_per_session`.
2. `migrations/0002_rls.sql` — Enables RLS on all 5 tables, grants full `service_role` access for `X402SHIELD_PROXY`, and restricts the mobile `anon` role via `x-vault-pda` request header (or `vault_pda` JWT claim) + `BEFORE UPDATE` immutability triggers:
   - `SELECT` across all 5 tables scoped to `vault_pda`.
   - `INSERT`/`UPDATE`/`DELETE` on `merchant_labels` scoped to `vault_pda`.
   - `UPDATE` on `vaults` restricted strictly to `hold_window_sec` and `demo_red_team_mode`.
   - `UPDATE` on `escalations` restricted strictly to `status = 'pending'` rows, allowing only `status = 'denied'`, `expires_at`, and `signing_in_progress` (preventing `anon` from forging `'overridden'`, `'killed'`, or `'expired'`, or tampering with `amount_atomic`, `pay_to_pubkey`, `v12_exploit`, etc.).
   - Zero `anon` writes on `payment_events` or `sessions`.
3. `migrations/0003_realtime.sql` — Sets `REPLICA IDENTITY FULL` and adds `vaults`, `sessions`, `payment_events`, and `escalations` to the `supabase_realtime` publication for per-vault filtered subscriptions (`vault-ops-${vault_pda}`, `vault_pda=eq.${vault_pda}`).

## Applying & Testing

### Against a Supabase Project (Cloud or Local `supabase start`)

```bash
# Apply migrations via psql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0001_schema.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0002_rls.sql
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/migrations/0003_realtime.sql

# Run RLS & constraint smoke tests (wrapped in BEGIN/ROLLBACK)
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/rls_smoke.sql
```

### Against Vanilla PostgreSQL (outside Supabase)

Ensure standard Supabase roles exist before applying `0002_rls.sql`:

```sql
CREATE ROLE anon NOLOGIN;
CREATE ROLE authenticated NOLOGIN;
CREATE ROLE service_role NOLOGIN BYPASSRLS;
```

## Client Header Convention (`anon`)

The mobile client (`apps/mobile`) must configure its Supabase client with the active vault PDA header so `public.request_vault_pda()` resolves cleanly:

```ts
headers: {
  'x-vault-pda': vaultPda,
}
```
