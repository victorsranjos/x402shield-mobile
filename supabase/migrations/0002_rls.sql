-- x402Shield Mobile — Stage 1B RLS & Trust Boundary Enforcement
-- Spec Sources: docs/architecture/DATA_AND_INTERFACE_SPEC.md (sec-13)
-- Actors:
--   - service_role: X402SHIELD_PROXY (full authority across all 5 tables)
--   - anon: Android Companion App (scoped strictly by x-vault-pda header / vault_pda JWT claim)

-- Helper: extract active vault_pda from PostgREST request headers or JWT claims (fail-closed NULL)
CREATE OR REPLACE FUNCTION public.request_vault_pda()
RETURNS text
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    headers_raw text;
    claims_raw text;
    vault_val text;
BEGIN
    headers_raw := current_setting('request.headers', true);
    IF headers_raw IS NOT NULL AND length(trim(headers_raw)) > 0 THEN
        BEGIN
            vault_val := NULLIF(trim(headers_raw::jsonb ->> 'x-vault-pda'), '');
            IF vault_val IS NOT NULL THEN
                RETURN vault_val;
            END IF;
        EXCEPTION WHEN others THEN
            NULL;
        END;
    END IF;

    claims_raw := current_setting('request.jwt.claims', true);
    IF claims_raw IS NOT NULL AND length(trim(claims_raw)) > 0 THEN
        BEGIN
            vault_val := NULLIF(trim(claims_raw::jsonb ->> 'vault_pda'), '');
            IF vault_val IS NOT NULL THEN
                RETURN vault_val;
            END IF;
        EXCEPTION WHEN others THEN
            NULL;
        END;
    END IF;

    RETURN NULL;
END;
$$;

-- Helper: identify privileged server/admin callers (never trusts anon/authenticated)
CREATE OR REPLACE FUNCTION public.is_service_role()
RETURNS boolean
LANGUAGE plpgsql
STABLE
AS $$
BEGIN
    IF current_user = 'service_role' THEN
        RETURN true;
    END IF;

    IF EXISTS (
        SELECT 1
        FROM pg_roles
        WHERE rolname = current_user
          AND (rolsuper = true OR rolbypassrls = true)
    ) THEN
        RETURN true;
    END IF;

    RETURN false;
END;
$$;

-- Enable Row Level Security on all 5 tables
ALTER TABLE public.vaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_labels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.escalations ENABLE ROW LEVEL SECURITY;

-- Restrict base SQL privileges explicitly (overrides Supabase default grants)
REVOKE ALL ON TABLE
    public.vaults,
    public.merchant_labels,
    public.sessions,
    public.payment_events,
    public.escalations
FROM PUBLIC, anon, authenticated;

GRANT ALL ON TABLE
    public.vaults,
    public.merchant_labels,
    public.sessions,
    public.payment_events,
    public.escalations
TO service_role;

GRANT SELECT ON TABLE
    public.vaults,
    public.merchant_labels,
    public.sessions,
    public.payment_events,
    public.escalations
TO anon;

GRANT INSERT, UPDATE, DELETE ON TABLE public.merchant_labels TO anon;
GRANT UPDATE ON TABLE public.vaults, public.escalations TO anon;

-- ============================================================================
-- service_role policies (full access across all 5 tables)
-- ============================================================================

CREATE POLICY vaults_service_role_all
    ON public.vaults
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE POLICY merchant_labels_service_role_all
    ON public.merchant_labels
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE POLICY sessions_service_role_all
    ON public.sessions
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE POLICY payment_events_service_role_all
    ON public.payment_events
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

CREATE POLICY escalations_service_role_all
    ON public.escalations
    FOR ALL
    TO service_role
    USING (true)
    WITH CHECK (true);

-- ============================================================================
-- anon policies (strictly scoped by vault_pda)
-- ============================================================================

-- 1. vaults: SELECT + restricted UPDATE (hold_window_sec, demo_red_team_mode)
CREATE POLICY vaults_anon_select
    ON public.vaults
    FOR SELECT
    TO anon
    USING (vault_pda = public.request_vault_pda());

CREATE POLICY vaults_anon_update
    ON public.vaults
    FOR UPDATE
    TO anon
    USING (vault_pda = public.request_vault_pda())
    WITH CHECK (vault_pda = public.request_vault_pda());

-- 2. merchant_labels: SELECT, INSERT, UPDATE, DELETE scoped to vault_pda
CREATE POLICY merchant_labels_anon_select
    ON public.merchant_labels
    FOR SELECT
    TO anon
    USING (vault_pda = public.request_vault_pda());

CREATE POLICY merchant_labels_anon_insert
    ON public.merchant_labels
    FOR INSERT
    TO anon
    WITH CHECK (vault_pda = public.request_vault_pda());

CREATE POLICY merchant_labels_anon_update
    ON public.merchant_labels
    FOR UPDATE
    TO anon
    USING (vault_pda = public.request_vault_pda())
    WITH CHECK (vault_pda = public.request_vault_pda());

CREATE POLICY merchant_labels_anon_delete
    ON public.merchant_labels
    FOR DELETE
    TO anon
    USING (vault_pda = public.request_vault_pda());

-- 3. sessions: SELECT-only for anon (zero INSERT/UPDATE/DELETE)
CREATE POLICY sessions_anon_select
    ON public.sessions
    FOR SELECT
    TO anon
    USING (vault_pda = public.request_vault_pda());

-- 4. payment_events: SELECT-only for anon (zero INSERT/UPDATE/DELETE)
CREATE POLICY payment_events_anon_select
    ON public.payment_events
    FOR SELECT
    TO anon
    USING (vault_pda = public.request_vault_pda());

-- 5. escalations: SELECT + restricted UPDATE on pending rows only
CREATE POLICY escalations_anon_select
    ON public.escalations
    FOR SELECT
    TO anon
    USING (vault_pda = public.request_vault_pda());

CREATE POLICY escalations_anon_update
    ON public.escalations
    FOR UPDATE
    TO anon
    USING (
        vault_pda = public.request_vault_pda()
        AND status = 'pending'
    )
    WITH CHECK (
        vault_pda = public.request_vault_pda()
        AND status IN ('pending', 'denied')
    );

-- ============================================================================
-- BEFORE UPDATE Triggers for column-level immutability enforcement
-- ============================================================================

-- Enforce vaults column immutability for non-service_role callers:
-- only hold_window_sec and demo_red_team_mode may be modified by anon.
CREATE OR REPLACE FUNCTION public.enforce_vaults_anon_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT public.is_service_role() THEN
        IF NEW.vault_pda IS DISTINCT FROM OLD.vault_pda THEN
            RAISE EXCEPTION 'anon cannot modify immutable column vaults.vault_pda'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.owner_pubkey IS DISTINCT FROM OLD.owner_pubkey THEN
            RAISE EXCEPTION 'anon cannot modify immutable column vaults.owner_pubkey'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.vault_token_account IS DISTINCT FROM OLD.vault_token_account THEN
            RAISE EXCEPTION 'anon cannot modify immutable column vaults.vault_token_account'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.updated_at IS DISTINCT FROM OLD.updated_at THEN
            RAISE EXCEPTION 'anon cannot manually forge vaults.updated_at'
                USING ERRCODE = '42501';
        END IF;

        NEW.updated_at := now();
    ELSIF NEW.updated_at IS NOT DISTINCT FROM OLD.updated_at THEN
        NEW.updated_at := now();
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_vaults_anon_update_guard
    BEFORE UPDATE ON public.vaults
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_vaults_anon_update();

-- Enforce escalations column & state transition immutability for non-service_role callers:
-- only pending rows may be updated, permitting ONLY status = 'denied', expires_at, signing_in_progress.
CREATE OR REPLACE FUNCTION public.enforce_escalations_anon_update()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    IF NOT public.is_service_role() THEN
        IF OLD.status IS DISTINCT FROM 'pending' THEN
            RAISE EXCEPTION 'anon can only update escalations where status = pending'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.status NOT IN ('pending', 'denied') THEN
            RAISE EXCEPTION 'anon cannot transition escalations.status to %', NEW.status
                USING ERRCODE = '42501';
        END IF;

        IF NEW.id IS DISTINCT FROM OLD.id THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.id'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.vault_pda IS DISTINCT FROM OLD.vault_pda THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.vault_pda'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.session_pda IS DISTINCT FROM OLD.session_pda THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.session_pda'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.escalation_pda IS DISTINCT FROM OLD.escalation_pda THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.escalation_pda'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.escalation_nonce IS DISTINCT FROM OLD.escalation_nonce THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.escalation_nonce'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.amount_atomic IS DISTINCT FROM OLD.amount_atomic THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.amount_atomic'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.origin_url IS DISTINCT FROM OLD.origin_url THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.origin_url'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.pay_to_pubkey IS DISTINCT FROM OLD.pay_to_pubkey THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.pay_to_pubkey'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.is_allowlisted IS DISTINCT FROM OLD.is_allowlisted THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.is_allowlisted'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.facilitator_label IS DISTINCT FROM OLD.facilitator_label THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.facilitator_label'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.sim_error_code IS DISTINCT FROM OLD.sim_error_code THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.sim_error_code'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.v12_exploit IS DISTINCT FROM OLD.v12_exploit THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.v12_exploit'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.raw_payment_required IS DISTINCT FROM OLD.raw_payment_required THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.raw_payment_required'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.agent_task IS DISTINCT FROM OLD.agent_task THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.agent_task'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.agent_referrer_url IS DISTINCT FROM OLD.agent_referrer_url THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.agent_referrer_url'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.prompt_injection_vector IS DISTINCT FROM OLD.prompt_injection_vector THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.prompt_injection_vector'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.preflight_sim_log IS DISTINCT FROM OLD.preflight_sim_log THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.preflight_sim_log'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.resolution_tx_sig IS DISTINCT FROM OLD.resolution_tx_sig THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.resolution_tx_sig'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.created_at IS DISTINCT FROM OLD.created_at THEN
            RAISE EXCEPTION 'anon cannot modify immutable column escalations.created_at'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.resolved_at IS DISTINCT FROM OLD.resolved_at THEN
            RAISE EXCEPTION 'anon cannot manually forge escalations.resolved_at'
                USING ERRCODE = '42501';
        END IF;

        IF NEW.status = 'denied' THEN
            NEW.resolved_at := now();
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER trg_escalations_anon_update_guard
    BEFORE UPDATE ON public.escalations
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_escalations_anon_update();
