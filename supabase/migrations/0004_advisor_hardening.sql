-- x402Shield Mobile — Stage 1B Advisor Hardening
-- Fixes Supabase security lint 0011_function_search_path_mutable and performance lint 0001_unindexed_foreign_keys.

ALTER FUNCTION public.request_vault_pda() SET search_path = pg_catalog, public;
ALTER FUNCTION public.is_service_role() SET search_path = pg_catalog, public;
ALTER FUNCTION public.enforce_vaults_anon_update() SET search_path = pg_catalog, public;
ALTER FUNCTION public.enforce_escalations_anon_update() SET search_path = pg_catalog, public;

CREATE INDEX IF NOT EXISTS idx_payment_events_session_pda
    ON public.payment_events (session_pda);
