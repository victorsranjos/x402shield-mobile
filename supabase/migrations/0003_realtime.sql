-- x402Shield Mobile — Stage 1B Realtime Publication Configuration
-- Spec Sources: docs/architecture/DATA_AND_INTERFACE_SPEC.md (sec-14)
-- Single per-vault channel: vault-ops-${vault_pda} filtered by vault_pda=eq.${vault_pda}

-- REPLICA IDENTITY FULL ensures UPDATE payloads include vault_pda for filtered Realtime delivery
ALTER TABLE public.vaults REPLICA IDENTITY FULL;
ALTER TABLE public.sessions REPLICA IDENTITY FULL;
ALTER TABLE public.payment_events REPLICA IDENTITY FULL;
ALTER TABLE public.escalations REPLICA IDENTITY FULL;

DO $$
DECLARE
    tbl text;
    target_tables text[] := ARRAY['vaults', 'sessions', 'payment_events', 'escalations'];
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime'
    ) THEN
        CREATE PUBLICATION supabase_realtime;
    END IF;

    FOREACH tbl IN ARRAY target_tables LOOP
        IF NOT EXISTS (
            SELECT 1
            FROM pg_publication_tables
            WHERE pubname = 'supabase_realtime'
              AND schemaname = 'public'
              AND tablename = tbl
        ) THEN
            EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I', tbl);
        END IF;
    END LOOP;
END
$$;
