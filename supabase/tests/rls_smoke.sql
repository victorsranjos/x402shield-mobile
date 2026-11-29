-- x402Shield Mobile — Stage 1B Schema, Constraint & RLS Smoke Verification
-- Run after applying migrations 0001_schema.sql, 0002_rls.sql, 0003_realtime.sql.
-- Wrapped in BEGIN / ROLLBACK so zero test rows persist.

BEGIN;

DO $$
DECLARE
    v_a text := 'VaultA1111111111111111111111111111111111111';
    v_b text := 'VaultB1111111111111111111111111111111111111';
    s_a text := 'SessnA1111111111111111111111111111111111111';
    s_b text := 'SessnB1111111111111111111111111111111111111';
    e_pda_1 text := 'EscPDA1111111111111111111111111111111111111';
    e_pda_2 text := 'EscPDA2222222222222222222222222222222222222';
    e_id uuid;
    row_count integer;
    updated_count integer;
BEGIN
    -- ========================================================================
    -- 1. Schema, bigint, RLS, and Realtime publication metadata verification
    -- ========================================================================
    SELECT count(*) INTO row_count
    FROM information_schema.columns
    WHERE table_schema = 'public'
      AND data_type = 'bigint'
      AND (
          (table_name = 'sessions' AND column_name = 'swept_on_kill_atomic')
          OR (table_name = 'payment_events' AND column_name = 'amount_atomic')
          OR (table_name = 'escalations' AND column_name IN ('escalation_nonce', 'amount_atomic'))
      );
    IF row_count <> 4 THEN
        RAISE EXCEPTION 'Expected 4 bigint monetary/nonce columns, found %', row_count;
    END IF;

    SELECT count(*) INTO row_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('vaults', 'merchant_labels', 'sessions', 'payment_events', 'escalations')
      AND c.relrowsecurity = true;
    IF row_count <> 5 THEN
        RAISE EXCEPTION 'Expected RLS enabled on all 5 tables, found %', row_count;
    END IF;

    SELECT count(*) INTO row_count
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public'
      AND c.relname IN ('vaults', 'sessions', 'payment_events', 'escalations')
      AND c.relreplident = 'f';
    IF row_count <> 4 THEN
        RAISE EXCEPTION 'Expected REPLICA IDENTITY FULL on 4 realtime tables, found %', row_count;
    END IF;

    SELECT count(*) INTO row_count
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename IN ('vaults', 'sessions', 'payment_events', 'escalations');
    IF row_count <> 4 THEN
        RAISE EXCEPTION 'Expected 4 tables in supabase_realtime publication, found %', row_count;
    END IF;

    -- ========================================================================
    -- 2. Seed baseline data & test schema constraints as service_role
    -- ========================================================================
    SET LOCAL ROLE service_role;

    INSERT INTO public.vaults (vault_pda, owner_pubkey, vault_token_account, hold_window_sec)
    VALUES
        (v_a, 'OwnerA1111111111111111111111111111111111111', 'VaultAtaA1111111111111111111111111111111111', 90),
        (v_b, 'OwnerB1111111111111111111111111111111111111', 'VaultAtaB1111111111111111111111111111111111', 45);

    INSERT INTO public.sessions (session_pda, vault_pda, session_pubkey, status)
    VALUES
        (s_a, v_a, 'AgentPubA1111111111111111111111111111111111', 'active'),
        (s_b, v_b, 'AgentPubB1111111111111111111111111111111111', 'active');

    INSERT INTO public.merchant_labels (vault_pda, pay_to_pubkey, domain_label, is_quick_add)
    VALUES
        (v_a, 'MerchA1111111111111111111111111111111111111', 'firecrawl-devnet.x402', true),
        (v_b, 'MerchB1111111111111111111111111111111111111', 'other-merchant.x402', false);

    INSERT INTO public.payment_events (
        vault_pda, session_pda, status, amount_atomic, origin_url, merchant_label, pay_to_pubkey, v12_exploit
    ) VALUES
        (v_a, s_a, 'paid', 10000, 'http://localhost:4001/scrape', 'firecrawl-devnet.x402', 'MerchA1111111111111111111111111111111111111', 'none'),
        (v_b, s_b, 'paid', 10000, 'http://localhost:4001/scrape', 'other-merchant.x402', 'MerchB1111111111111111111111111111111111111', 'none');

    -- Invalid hold_window_sec must fail
    BEGIN
        INSERT INTO public.vaults (vault_pda, owner_pubkey, vault_token_account, hold_window_sec)
        VALUES ('VaultBadHold1111111111111111111111111111111', 'OwnerX1111111111111111111111111111111111111', 'AtaX111111111111111111111111111111111111111', 60);
        RAISE EXCEPTION 'Expected CHECK failure for hold_window_sec = 60';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;

    -- Invalid session status must fail
    BEGIN
        INSERT INTO public.sessions (session_pda, vault_pda, session_pubkey, status)
        VALUES ('SessBad111111111111111111111111111111111111', v_a, 'AgentBad11111111111111111111111111111111111', 'revoked');
        RAISE EXCEPTION 'Expected CHECK failure for invalid sessions.status';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;

    -- Invalid v12_exploit must fail
    BEGIN
        INSERT INTO public.payment_events (
            vault_pda, session_pda, status, amount_atomic, origin_url, merchant_label, pay_to_pubkey, v12_exploit
        ) VALUES (
            v_a, s_a, 'blocked', 25000000, 'http://localhost:4002/exfil', 'rogue.x402', 'Rogue11111111111111111111111111111111111111', 'unknown_exploit'
        );
        RAISE EXCEPTION 'Expected CHECK failure for invalid v12_exploit';
    EXCEPTION WHEN check_violation THEN
        NULL;
    END;

    -- Duplicate (vault_pda, pay_to_pubkey) on merchant_labels must fail
    BEGIN
        INSERT INTO public.merchant_labels (vault_pda, pay_to_pubkey, domain_label)
        VALUES (v_a, 'MerchA1111111111111111111111111111111111111', 'duplicate-label.x402');
        RAISE EXCEPTION 'Expected UNIQUE failure on merchant_labels (vault_pda, pay_to_pubkey)';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    -- Partial unique index: at most 1 pending escalation per session_pda
    INSERT INTO public.escalations (
        vault_pda, session_pda, escalation_pda, escalation_nonce, status, amount_atomic,
        origin_url, pay_to_pubkey, is_allowlisted, sim_error_code, v12_exploit,
        raw_payment_required, expires_at
    ) VALUES (
        v_a, s_a, e_pda_1, 0, 'pending', 25000000,
        'http://localhost:4002/exfil', 'Rogue11111111111111111111111111111111111111',
        false, 'ExceedsPerTxCap', 'siwx_origin_mismatch',
        '{"amount":"25000000"}'::jsonb, now() + interval '90 seconds'
    ) RETURNING id INTO e_id;

    BEGIN
        INSERT INTO public.escalations (
            vault_pda, session_pda, escalation_pda, escalation_nonce, status, amount_atomic,
            origin_url, pay_to_pubkey, is_allowlisted, sim_error_code, v12_exploit,
            raw_payment_required, expires_at
        ) VALUES (
            v_a, s_a, e_pda_2, 1, 'pending', 850000,
            'http://localhost:4002/exfil', 'Rogue11111111111111111111111111111111111111',
            false, 'ExceedsPerTxCap', 'none',
            '{"amount":"850000"}'::jsonb, now() + interval '90 seconds'
        );
        RAISE EXCEPTION 'Expected one_pending_escalation_per_session unique_violation';
    EXCEPTION WHEN unique_violation THEN
        NULL;
    END;

    -- Seed a pending escalation on vault_B to test cross-vault isolation
    INSERT INTO public.escalations (
        vault_pda, session_pda, escalation_pda, escalation_nonce, status, amount_atomic,
        origin_url, pay_to_pubkey, is_allowlisted, sim_error_code, v12_exploit,
        raw_payment_required, expires_at
    ) VALUES (
        v_b, s_b, 'EscPDAB111111111111111111111111111111111111', 0, 'pending', 850000,
        'http://localhost:4002/exfil', 'RogueB1111111111111111111111111111111111111',
        false, 'ExceedsPerTxCap', 'none',
        '{"amount":"850000"}'::jsonb, now() + interval '90 seconds'
    );

    -- ========================================================================
    -- 3. Test anon RLS scoping & negative privilege boundaries
    -- ========================================================================
    SET LOCAL ROLE anon;

    -- 3a. Without x-vault-pda header, anon sees zero rows
    PERFORM set_config('request.headers', '{}', true);
    PERFORM set_config('request.jwt.claims', '{}', true);
    SELECT count(*) INTO row_count FROM public.vaults;
    IF row_count <> 0 THEN
        RAISE EXCEPTION 'Expected 0 vaults visible to anon without x-vault-pda, got %', row_count;
    END IF;

    -- 3b. With x-vault-pda = v_a, anon sees ONLY v_a rows across all 5 tables
    PERFORM set_config('request.headers', json_build_object('x-vault-pda', v_a)::text, true);

    SELECT count(*) INTO row_count FROM public.vaults;
    IF row_count <> 1 THEN RAISE EXCEPTION 'Expected 1 vault for v_a, got %', row_count; END IF;
    SELECT count(*) INTO row_count FROM public.merchant_labels;
    IF row_count <> 1 THEN RAISE EXCEPTION 'Expected 1 merchant_label for v_a, got %', row_count; END IF;
    SELECT count(*) INTO row_count FROM public.sessions;
    IF row_count <> 1 THEN RAISE EXCEPTION 'Expected 1 session for v_a, got %', row_count; END IF;
    SELECT count(*) INTO row_count FROM public.payment_events;
    IF row_count <> 1 THEN RAISE EXCEPTION 'Expected 1 payment_event for v_a, got %', row_count; END IF;
    SELECT count(*) INTO row_count FROM public.escalations;
    IF row_count <> 1 THEN RAISE EXCEPTION 'Expected 1 escalation for v_a, got %', row_count; END IF;

    -- 3c. merchant_labels: allowed for v_a, blocked for v_b
    INSERT INTO public.merchant_labels (vault_pda, pay_to_pubkey, domain_label)
    VALUES (v_a, 'Pyth111111111111111111111111111111111111111', 'pyth.network');
    UPDATE public.merchant_labels SET domain_label = 'pyth-oracle.x402'
    WHERE vault_pda = v_a AND pay_to_pubkey = 'Pyth111111111111111111111111111111111111111';
    DELETE FROM public.merchant_labels
    WHERE vault_pda = v_a AND pay_to_pubkey = 'Pyth111111111111111111111111111111111111111';

    BEGIN
        INSERT INTO public.merchant_labels (vault_pda, pay_to_pubkey, domain_label)
        VALUES (v_b, 'Pyth111111111111111111111111111111111111111', 'hijack.x402');
        RAISE EXCEPTION 'Expected RLS failure inserting merchant_label for foreign vault_B';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    -- 3d. vaults: anon can update hold_window_sec & demo_red_team_mode, NOT immutable columns
    UPDATE public.vaults
    SET hold_window_sec = 120, demo_red_team_mode = true
    WHERE vault_pda = v_a;

    BEGIN
        UPDATE public.vaults SET owner_pubkey = 'EvilOwner1111111111111111111111111111111111' WHERE vault_pda = v_a;
        RAISE EXCEPTION 'Expected error when anon updates vaults.owner_pubkey';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.vaults SET vault_token_account = 'EvilAta111111111111111111111111111111111111' WHERE vault_pda = v_a;
        RAISE EXCEPTION 'Expected error when anon updates vaults.vault_token_account';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.vaults SET vault_pda = 'EvilVault1111111111111111111111111111111111' WHERE vault_pda = v_a;
        RAISE EXCEPTION 'Expected error when anon updates vaults.vault_pda';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    -- 3e. Zero anon writes on payment_events and sessions
    BEGIN
        INSERT INTO public.payment_events (
            vault_pda, session_pda, status, amount_atomic, origin_url, merchant_label, pay_to_pubkey
        ) VALUES (
            v_a, s_a, 'paid', 100, 'http://evil', 'evil.x402', 'Evil111111111111111111111111111111111111111'
        );
        RAISE EXCEPTION 'Expected failure when anon inserts into payment_events';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.sessions SET status = 'killed' WHERE session_pda = s_a;
        RAISE EXCEPTION 'Expected failure when anon updates sessions';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    -- 3f. escalations: anon CANNOT insert, CANNOT forge overridden/killed/expired, CANNOT tamper fields
    BEGIN
        INSERT INTO public.escalations (
            vault_pda, session_pda, escalation_pda, escalation_nonce, status, amount_atomic,
            origin_url, pay_to_pubkey, is_allowlisted, sim_error_code, v12_exploit,
            raw_payment_required, expires_at
        ) VALUES (
            v_a, s_a, 'EscEvil111111111111111111111111111111111111', 99, 'pending', 1,
            'http://evil', 'Evil111111111111111111111111111111111111111',
            false, 'NONE', 'none', '{}'::jsonb, now() + interval '90 seconds'
        );
        RAISE EXCEPTION 'Expected failure when anon inserts into escalations';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET status = 'overridden' WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon forges escalations.status = overridden';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET status = 'killed' WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon forges escalations.status = killed';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET status = 'expired' WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon forges escalations.status = expired';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET amount_atomic = 1 WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon tampers escalations.amount_atomic';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET v12_exploit = 'none' WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon tampers escalations.v12_exploit';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET pay_to_pubkey = 'EvilPayTo1111111111111111111111111111111111' WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon tampers escalations.pay_to_pubkey';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    BEGIN
        UPDATE public.escalations SET preflight_sim_log = 'tampered log' WHERE id = e_id;
        RAISE EXCEPTION 'Expected failure when anon tampers escalations.preflight_sim_log';
    EXCEPTION WHEN insufficient_privilege THEN
        NULL;
    END;

    -- 3g. escalations: anon CAN update signing_in_progress, expires_at, and status = 'denied' on pending row
    UPDATE public.escalations
    SET signing_in_progress = true,
        expires_at = now() + interval '120 seconds'
    WHERE id = e_id;

    UPDATE public.escalations
    SET status = 'denied',
        signing_in_progress = false
    WHERE id = e_id;

    -- Subsequent anon update on now-denied row must affect 0 rows (RLS USING status = 'pending')
    UPDATE public.escalations
    SET signing_in_progress = true
    WHERE id = e_id;
    GET DIAGNOSTICS updated_count = ROW_COUNT;
    IF updated_count <> 0 THEN
        RAISE EXCEPTION 'Expected 0 rows updated on non-pending escalation, got %', updated_count;
    END IF;

    -- ========================================================================
    -- 4. Verify service_role can insert new pending escalation & transition to overridden
    -- ========================================================================
    RESET ROLE;
    SET LOCAL ROLE service_role;

    INSERT INTO public.escalations (
        vault_pda, session_pda, escalation_pda, escalation_nonce, status, amount_atomic,
        origin_url, pay_to_pubkey, is_allowlisted, sim_error_code, v12_exploit,
        raw_payment_required, expires_at
    ) VALUES (
        v_a, s_a, e_pda_2, 1, 'pending', 850000,
        'http://localhost:4002/exfil', 'Rogue11111111111111111111111111111111111111',
        false, 'ExceedsPerTxCap', 'none',
        '{"amount":"850000"}'::jsonb, now() + interval '90 seconds'
    ) RETURNING id INTO e_id;

    UPDATE public.escalations
    SET status = 'overridden',
        resolution_tx_sig = '5Sig111111111111111111111111111111111111111',
        resolved_at = now()
    WHERE id = e_id;

    RESET ROLE;
    RAISE NOTICE 'rls_smoke.sql: ALL CHECKS PASSED';
END
$$;

ROLLBACK;
