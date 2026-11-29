-- x402Shield Mobile — Stage 1B Schema Migration
-- Spec Sources: docs/architecture/DATA_AND_INTERFACE_SPEC.md (sec-13)
-- Invariant: All monetary USDC columns strictly use bigint (6-decimal atomic units matching Solana u64).

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1.1 vaults (PolicyVault metadata & proxy config)
CREATE TABLE public.vaults (
    vault_pda text PRIMARY KEY,
    owner_pubkey text NOT NULL,
    vault_token_account text NOT NULL,
    hold_window_sec integer NOT NULL DEFAULT 90
        CONSTRAINT chk_vaults_hold_window_sec CHECK (hold_window_sec IN (45, 90, 120)),
    demo_red_team_mode boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 1.2 merchant_labels (Display-only domain label mapping; SOLANA_ON_CHAIN allowlist enforces access)
CREATE TABLE public.merchant_labels (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vault_pda text NOT NULL REFERENCES public.vaults(vault_pda) ON DELETE CASCADE,
    pay_to_pubkey text NOT NULL,
    domain_label text NOT NULL,
    is_quick_add boolean NOT NULL DEFAULT false,
    CONSTRAINT uq_merchant_labels_vault_pay_to UNIQUE (vault_pda, pay_to_pubkey)
);

-- 1.3 sessions (Active & revoked SessionKey mirror for Screen 1 & Screen 3)
CREATE TABLE public.sessions (
    session_pda text PRIMARY KEY,
    vault_pda text NOT NULL REFERENCES public.vaults(vault_pda) ON DELETE CASCADE,
    session_pubkey text NOT NULL,
    label text NOT NULL DEFAULT 'AI Agent #04',
    status text NOT NULL
        CONSTRAINT chk_sessions_status CHECK (status IN ('active', 'paused', 'killed')),
    swept_on_kill_atomic bigint NOT NULL DEFAULT 0
        CONSTRAINT chk_sessions_swept_non_negative CHECK (swept_on_kill_atomic >= 0),
    kill_tx_sig text,
    kill_source text
        CONSTRAINT chk_sessions_kill_source CHECK (
            kill_source IS NULL OR kill_source IN ('escalation', 'manual_vault')
        ),
    created_at timestamptz NOT NULL DEFAULT now(),
    killed_at timestamptz
);

CREATE INDEX idx_sessions_vault_created
    ON public.sessions (vault_pda, created_at DESC);

-- 1.4 payment_events (Screen 1 live x402 activity feed & TransactionDetailModal)
CREATE TABLE public.payment_events (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vault_pda text NOT NULL REFERENCES public.vaults(vault_pda) ON DELETE CASCADE,
    session_pda text NOT NULL REFERENCES public.sessions(session_pda) ON DELETE CASCADE,
    status text NOT NULL
        CONSTRAINT chk_payment_events_status CHECK (status IN ('paid', 'blocked')),
    event_kind text NOT NULL DEFAULT 'paid'
        CONSTRAINT chk_payment_events_event_kind CHECK (
            event_kind IN ('paid', 'overridden', 'denied', 'v12_blocked', 'expired', 'killed', 'policy_blocked')
        ),
    amount_atomic bigint NOT NULL
        CONSTRAINT chk_payment_events_amount_non_negative CHECK (amount_atomic >= 0),
    origin_url text NOT NULL,
    merchant_label text NOT NULL,
    pay_to_pubkey text NOT NULL,
    v12_exploit text NOT NULL DEFAULT 'none'
        CONSTRAINT chk_payment_events_v12_exploit CHECK (
            v12_exploit IN ('none', 'siwx_origin_mismatch', 'approve_checked_spoof')
        ),
    error_code text,
    tx_sig text,
    raw_payment_required jsonb,
    agent_task text
        CONSTRAINT chk_payment_events_agent_task_len CHECK (
            agent_task IS NULL OR char_length(agent_task) <= 240
        ),
    agent_referrer_url text
        CONSTRAINT chk_payment_events_agent_referrer_len CHECK (
            agent_referrer_url IS NULL OR char_length(agent_referrer_url) <= 512
        ),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_payment_events_vault_created
    ON public.payment_events (vault_pda, created_at DESC);

-- 1.5 escalations (Screen 2 Transaction State Diff Card)
CREATE TABLE public.escalations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    vault_pda text NOT NULL REFERENCES public.vaults(vault_pda) ON DELETE CASCADE,
    session_pda text NOT NULL REFERENCES public.sessions(session_pda) ON DELETE CASCADE,
    escalation_pda text NOT NULL,
    escalation_nonce bigint NOT NULL
        CONSTRAINT chk_escalations_nonce_non_negative CHECK (escalation_nonce >= 0),
    status text NOT NULL DEFAULT 'pending'
        CONSTRAINT chk_escalations_status CHECK (
            status IN ('pending', 'denied', 'killed', 'overridden', 'expired')
        ),
    amount_atomic bigint NOT NULL
        CONSTRAINT chk_escalations_amount_non_negative CHECK (amount_atomic >= 0),
    origin_url text NOT NULL,
    pay_to_pubkey text NOT NULL,
    is_allowlisted boolean NOT NULL,
    facilitator_label text NOT NULL DEFAULT '@x402/svm · Devnet',
    sim_error_code text NOT NULL,
    v12_exploit text NOT NULL DEFAULT 'none'
        CONSTRAINT chk_escalations_v12_exploit CHECK (
            v12_exploit IN ('none', 'siwx_origin_mismatch', 'approve_checked_spoof')
        ),
    raw_payment_required jsonb NOT NULL,
    agent_task text
        CONSTRAINT chk_escalations_agent_task_len CHECK (
            agent_task IS NULL OR char_length(agent_task) <= 240
        ),
    agent_referrer_url text
        CONSTRAINT chk_escalations_agent_referrer_len CHECK (
            agent_referrer_url IS NULL OR char_length(agent_referrer_url) <= 512
        ),
    prompt_injection_vector text,
    preflight_sim_log text,
    signing_in_progress boolean NOT NULL DEFAULT false,
    expires_at timestamptz NOT NULL,
    resolution_tx_sig text,
    created_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz
);

CREATE UNIQUE INDEX one_pending_escalation_per_session
    ON public.escalations (session_pda)
    WHERE status = 'pending';

CREATE INDEX idx_escalations_vault_status_expires
    ON public.escalations (vault_pda, status, expires_at DESC);
