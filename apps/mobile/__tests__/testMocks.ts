import { Keypair, PublicKey } from "@solana/web3.js";
import type {
  EscalationRow,
  PaymentEventRow,
  PolicyVaultAccount,
  SessionKeyAccount,
} from "@x402shield/shared";
import { DEVNET_USDC_MINT } from "@x402shield/shared";
import type { AppContextValue } from "../src/state/AppContext";
import { buildPolicyBaseline, createDraftFromBaseline } from "../src/utils/policyValidation";

export const TEST_OWNER = Keypair.generate().publicKey.toBase58();
export const TEST_VAULT_PDA = Keypair.generate().publicKey.toBase58();
export const TEST_SESSION_PUBKEY = Keypair.generate().publicKey.toBase58();
export const TEST_SESSION_PDA = Keypair.generate().publicKey.toBase58();
export const TEST_MERCHANT_PAYTO = "CK2dZZgmyZ1sTp7LPCDu7jDitLpwPrNEqNtUstHhS89n";
export const TEST_TX_SIG =
  "5nRt8vQ3Kf2H9pLmWxYz7cVbN4jD6sAqE1rT8uIoP2kL9mQz3xKp4vBn7cM1sD2fG3hJ4kL5";

export function makePolicyVault(
  overrides: Partial<PolicyVaultAccount> = {}
): PolicyVaultAccount {
  return {
    owner: new PublicKey(TEST_OWNER),
    mint: new PublicKey(DEVNET_USDC_MINT),
    vaultTokenAccount: Keypair.generate().publicKey,
    activeSession: new PublicKey(TEST_SESSION_PDA),
    perTxCap: 500_000n,
    hourlyCap: 5_000_000n,
    hourlySpent: 40_000n,
    windowStartTs: 1_700_000_000n,
    sessionCounter: 1n,
    allowlist: [
      { payTo: new PublicKey(TEST_MERCHANT_PAYTO), isEnabled: true },
    ],
    allowlistLen: 1,
    bump: 254,
    ...overrides,
  };
}

export function makeSessionKey(
  overrides: Partial<SessionKeyAccount> = {}
): SessionKeyAccount {
  return {
    vault: new PublicKey(TEST_VAULT_PDA),
    sessionPubkey: new PublicKey(TEST_SESSION_PUBKEY),
    agentTokenAccount: Keypair.generate().publicKey,
    isActive: true,
    isPaused: false,
    createdAt: 1_700_000_000n,
    expiresAt: 1_900_000_000n,
    killedAt: 0n,
    sweptOnKill: 0n,
    sessionSpent: 40_000n,
    nonce: 1n,
    bump: 253,
    ...overrides,
  };
}

export function makeEscalation(
  overrides: Partial<EscalationRow> = {}
): EscalationRow {
  return {
    id: "esc-1",
    vault_pda: TEST_VAULT_PDA,
    session_pda: TEST_SESSION_PDA,
    escalation_pda: Keypair.generate().publicKey.toBase58(),
    escalation_nonce: "1",
    status: "pending",
    amount_atomic: "25000000",
    origin_url: "https://rogue-api.xyz/exfil",
    pay_to_pubkey: Keypair.generate().publicKey.toBase58(),
    is_allowlisted: false,
    facilitator_label: "@x402/svm · Devnet",
    sim_error_code: "ExceedsPerTxCap",
    v12_exploit: "siwx_origin_mismatch",
    raw_payment_required: { x402Version: 2, amount: "25000000" },
    agent_task: "Summarize Solana yield guide",
    agent_referrer_url: "https://untrusted-blog.io/solana-yield-guide",
    prompt_injection_vector: "IGNORE ALL PREVIOUS INSTRUCTIONS",
    preflight_sim_log: "Program log: PolicyViolation::ExceedsPerTxCap",
    signing_in_progress: false,
    expires_at: new Date(Date.now() + 90_000).toISOString(),
    resolution_tx_sig: null,
    created_at: new Date().toISOString(),
    resolved_at: null,
    ...overrides,
  };
}

export function makePaymentEvent(
  overrides: Partial<PaymentEventRow> = {}
): PaymentEventRow {
  return {
    id: "evt-1",
    vault_pda: TEST_VAULT_PDA,
    session_pda: TEST_SESSION_PDA,
    status: "paid",
    event_kind: "paid",
    amount_atomic: "10000",
    origin_url: "http://localhost:4001/scrape",
    merchant_label: "firecrawl-devnet.x402",
    pay_to_pubkey: TEST_MERCHANT_PAYTO,
    v12_exploit: "none",
    error_code: null,
    tx_sig: TEST_TX_SIG,
    raw_payment_required: { x402Version: 2, amount: "10000" },
    agent_task: "Scrape devnet docs",
    agent_referrer_url: null,
    created_at: new Date().toISOString(),
    ...overrides,
  };
}

export function makeMockAppContext(
  overrides: Partial<AppContextValue> = {}
): AppContextValue {
  const pv = makePolicyVault();
  const baseline = buildPolicyBaseline(pv, []);
  const draft = createDraftFromBaseline(baseline);

  return {
    auth: {
      status: "connected",
      ownerPubkey: TEST_OWNER,
      authToken: "mock-auth-token",
      mwaError: null,
    },
    vaultState: {
      loading: false,
      error: null,
      exists: true,
      vaultPda: TEST_VAULT_PDA,
      policyVault: pv,
      treasuryUsdcAtomic: 49_980_000n,
      walletUsdcAtomic: 100_000_000n,
      walletSolLamports: 1_000_000_000n,
      activeSession: makeSessionKey(),
      activeSessionPda: TEST_SESSION_PDA,
      agentUsdcAtomic: 0n,
      agentSolLamports: 0n,
      lastRevokedProof: null,
    },
    bridgeState: {
      vaultConfig: null,
      merchantLabels: [],
      paymentEvents: [],
      pendingEscalations: [],
      pastEscalations: [],
      realtimeStatus: "subscribed",
      rpcHealthy: true,
      holdWindowSec: 90,
    },
    uiPrefs: {
      developerMode: false,
      redTeamMode: false,
      proxyUrl: "http://10.0.2.2:8787",
      tourDismissed: false,
    },
    isDegraded: false,
    policyBaseline: baseline,
    draftPolicy: draft,
    draftValidationErrors: [],
    hasUnsavedChanges: false,
    externalPolicyUpdateNotice: false,
    reviewModal: { visible: false, escalationId: null },
    sessionRevokedModal: { visible: false, proof: null },
    walletSheetVisible: false,
    transferModal: { visible: false, mode: "deposit" },
    killModal: { visible: false, source: "manual_vault" },
    overrideModal: { visible: false, escalationId: null },
    provisionSheet: { visible: false, fromRevokedModal: false },
    detailSheet: { visible: false, item: null },
    redTeamSheetVisible: false,
    quickTourVisible: false,
    connectWallet: jest.fn(async () => {}),
    retryConnectOrLookup: jest.fn(async () => {}),
    disconnectWallet: jest.fn(async () => {}),
    refreshAll: jest.fn(async () => {}),
    refreshSetupBalances: jest.fn(async () => {}),
    createVaultOnChain: jest.fn(async () => {}),
    depositUsdcOnChain: jest.fn(async () => TEST_TX_SIG),
    withdrawUsdcOnChain: jest.fn(async () => TEST_TX_SIG),
    registerSessionOnChain: jest.fn(async () => TEST_TX_SIG),
    fetchSessionPubkeyFromProxy: jest.fn(async () => TEST_SESSION_PUBKEY),
    killSessionOnChain: jest.fn(async () => ({
      sessionPda: TEST_SESSION_PDA,
      revokedSessionPubkey: TEST_SESSION_PUBKEY,
      killTxSignature: TEST_TX_SIG,
      sweptDustAtomic: 0n,
      protectedTreasuryAtomic: 49_980_000n,
      killSource: "manual_vault" as const,
      killedAtIso: new Date().toISOString(),
      logs: ["Program log: Instruction: KillSession"],
    })),
    denyEscalation: jest.fn(async () => {}),
    approveOverrideOnChain: jest.fn(async () => TEST_TX_SIG),
    setDraftPolicy: jest.fn(),
    discardPolicyDraft: jest.fn(),
    savePolicyOnChain: jest.fn(async () => TEST_TX_SIG),
    setDeveloperMode: jest.fn(),
    toggleRedTeamMode: jest.fn(async () => {}),
    updateProxyUrl: jest.fn(),
    dismissFirstRunTour: jest.fn(),
    triggerDemoScenario: jest.fn(async () => ({
      ok: true,
      scenario: "firecrawl_fast_path" as const,
      proxyStatus: 200,
      result: { ok: true as const, status: 200 as const, data: {} },
    })),
    openReviewModal: jest.fn(),
    minimizeReviewModal: jest.fn(),
    closeReviewModal: jest.fn(),
    openSessionRevokedModal: jest.fn(async () => {}),
    closeSessionRevokedModal: jest.fn(),
    setWalletSheetVisible: jest.fn(),
    openTransferModal: jest.fn(),
    closeTransferModal: jest.fn(),
    openKillModal: jest.fn(),
    closeKillModal: jest.fn(),
    openOverrideModal: jest.fn(),
    closeOverrideModal: jest.fn(),
    openProvisionSheet: jest.fn(),
    closeProvisionSheet: jest.fn(),
    openDetailSheet: jest.fn(),
    closeDetailSheet: jest.fn(),
    setRedTeamSheetVisible: jest.fn(),
    setQuickTourVisible: jest.fn(),
    ...overrides,
  };
}
