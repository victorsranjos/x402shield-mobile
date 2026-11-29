import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { AppState, type AppStateStatus } from "react-native";
import { PublicKey } from "@solana/web3.js";
import {
  DEFAULT_HOLD_WINDOW_SEC,
  DEFAULT_SESSION_TTL_SEC,
  assertValidSolanaBase58,
  derivePolicyVaultPda,
  deriveSessionKeyPda,
} from "@x402shield/shared";
import type {
  DemoScenarioId,
  DemoSimulateResponse,
  EscalationRow,
  MerchantEntry,
  MerchantLabelUpsert,
  PaymentEventRow,
  SessionKillSource,
  SessionRow,
  VaultRow,
} from "@x402shield/shared";
import {
  buildApproveOverrideInstruction,
  buildDepositUsdcInstruction,
  buildInitVaultInstruction,
  buildKillSessionInstruction,
  buildRegisterSessionInstruction,
  buildUpdatePolicyInstruction,
  buildWithdrawUsdcInstructions,
  getProgramPublicKey,
} from "../services/anchorBuilder";
import { APP_CONFIG } from "../services/config";
import {
  authorizeMwaWallet,
  signAndConfirmInstructionsViaMwa,
} from "../services/mwa";
import {
  requestNewProxySession,
  syncVaultWithProxy,
  triggerDemoSimulation,
} from "../services/proxyApi";
import {
  clearPersistedMwaSession,
  loadPersistedMwaSession,
  loadSavedProxyUrl,
  loadTourDismissed,
  savePersistedMwaSession,
  saveProxyUrl,
  saveTourDismissed,
} from "../services/secureStorage";
import {
  checkSolanaRpcHealth,
  fetchPolicyVaultSnapshot,
  fetchSessionKeyAccount,
  fetchTransactionLogMessages,
  invalidatePolicyVaultSnapshotCache,
} from "../services/solanaRpc";
import {
  denyEscalationOffChain,
  fetchCatchUpSnapshot,
  resetSupabaseClient,
  setEscalationSigningInProgress,
  subscribeVaultOpsChannel,
  syncMerchantLabelsAfterPolicyUpdate,
  updateVaultDemoRedTeamMode,
} from "../services/supabaseBridge";
import type {
  AuthState,
  BridgeState,
  DetailSheetItem,
  DraftPolicyState,
  OnChainVaultState,
  PolicyBaseline,
  RevokedProofData,
  UiPreferencesState,
} from "../types/app";
import {
  buildPolicyBaseline,
  createDraftFromBaseline,
  getEffectiveAllowlist,
  hasUnsavedPolicyChanges,
  validateDraftPolicy,
} from "../utils/policyValidation";

export interface AppContextValue {
  auth: AuthState;
  vaultState: OnChainVaultState;
  bridgeState: BridgeState;
  uiPrefs: UiPreferencesState;
  isDegraded: boolean;
  policyBaseline: PolicyBaseline | null;
  draftPolicy: DraftPolicyState | null;
  draftValidationErrors: string[];
  hasUnsavedChanges: boolean;
  externalPolicyUpdateNotice: boolean;
  // Modals & sheets
  reviewModal: { visible: boolean; escalationId: string | null };
  sessionRevokedModal: { visible: boolean; proof: RevokedProofData | null };
  walletSheetVisible: boolean;
  transferModal: { visible: boolean; mode: "deposit" | "withdraw" };
  killModal: { visible: boolean; source: SessionKillSource };
  overrideModal: { visible: boolean; escalationId: string | null };
  provisionSheet: { visible: boolean; fromRevokedModal: boolean };
  detailSheet: { visible: boolean; item: DetailSheetItem | null };
  redTeamSheetVisible: boolean;
  quickTourVisible: boolean;
  // Auth & Vault actions
  connectWallet: () => Promise<void>;
  retryConnectOrLookup: () => Promise<void>;
  disconnectWallet: () => Promise<void>;
  refreshAll: () => Promise<void>;
  refreshSetupBalances: () => Promise<void>;
  createVaultOnChain: (params: {
    perTxCapAtomic: bigint;
    hourlyCapAtomic: bigint;
    initialDepositAtomic: bigint;
  }) => Promise<void>;
  // Treasury & Session actions
  depositUsdcOnChain: (amountAtomic: bigint) => Promise<string>;
  withdrawUsdcOnChain: (amountAtomic: bigint) => Promise<string>;
  registerSessionOnChain: (sessionPubkeyStr: string) => Promise<string>;
  fetchSessionPubkeyFromProxy: (proxyUrlOverride?: string) => Promise<string>;
  killSessionOnChain: (source: SessionKillSource) => Promise<RevokedProofData>;
  // Escalation actions
  denyEscalation: (escalationId: string) => Promise<void>;
  approveOverrideOnChain: (escalationId: string) => Promise<string>;
  // Policy draft actions
  setDraftPolicy: React.Dispatch<React.SetStateAction<DraftPolicyState | null>>;
  discardPolicyDraft: () => void;
  savePolicyOnChain: () => Promise<string>;
  // Preferences & UI actions
  setDeveloperMode: (enabled: boolean) => void;
  toggleRedTeamMode: (enabled: boolean) => Promise<void>;
  updateProxyUrl: (url: string) => void;
  dismissFirstRunTour: () => void;
  triggerDemoScenario: (scenario: DemoScenarioId) => Promise<DemoSimulateResponse>;
  // Navigation / modal controls
  openReviewModal: (escalationId: string) => void;
  minimizeReviewModal: () => void;
  closeReviewModal: () => void;
  openSessionRevokedModal: (proof?: RevokedProofData) => Promise<void>;
  closeSessionRevokedModal: () => void;
  setWalletSheetVisible: (visible: boolean) => void;
  openTransferModal: (mode: "deposit" | "withdraw") => void;
  closeTransferModal: () => void;
  openKillModal: (source: SessionKillSource) => void;
  closeKillModal: () => void;
  openOverrideModal: (escalationId: string) => void;
  closeOverrideModal: () => void;
  openProvisionSheet: (fromRevokedModal?: boolean) => void;
  closeProvisionSheet: () => void;
  openDetailSheet: (item: DetailSheetItem) => void;
  closeDetailSheet: () => void;
  setRedTeamSheetVisible: (visible: boolean) => void;
  setQuickTourVisible: (visible: boolean) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

const INITIAL_VAULT_STATE: OnChainVaultState = {
  loading: false,
  error: null,
  exists: null,
  vaultPda: null,
  policyVault: null,
  treasuryUsdcAtomic: 0n,
  walletUsdcAtomic: 0n,
  walletSolLamports: 0n,
  activeSession: null,
  activeSessionPda: null,
  agentUsdcAtomic: 0n,
  agentSolLamports: 0n,
  lastRevokedProof: null,
};

const INITIAL_BRIDGE_STATE: BridgeState = {
  vaultConfig: null,
  merchantLabels: [],
  paymentEvents: [],
  pendingEscalations: [],
  pastEscalations: [],
  realtimeStatus: "idle",
  rpcHealthy: true,
  holdWindowSec: DEFAULT_HOLD_WINDOW_SEC,
};

export const AppProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [auth, setAuth] = useState<AuthState>({
    status: "restoring",
    ownerPubkey: null,
    authToken: null,
    mwaError: null,
  });

  const [vaultState, setVaultState] = useState<OnChainVaultState>(INITIAL_VAULT_STATE);
  const [bridgeState, setBridgeState] = useState<BridgeState>(INITIAL_BRIDGE_STATE);
  const [uiPrefs, setUiPrefs] = useState<UiPreferencesState>({
    developerMode: false,
    redTeamMode: false,
    proxyUrl: APP_CONFIG.defaultProxyUrl,
    tourDismissed: false,
  });

  const [policyBaseline, setPolicyBaseline] = useState<PolicyBaseline | null>(null);
  const [draftPolicy, setDraftPolicy] = useState<DraftPolicyState | null>(null);
  const [externalPolicyUpdateNotice, setExternalPolicyUpdateNotice] = useState(false);

  // Modals & sheets state
  const [reviewModal, setReviewModal] = useState<{
    visible: boolean;
    escalationId: string | null;
  }>({ visible: false, escalationId: null });
  const [sessionRevokedModal, setSessionRevokedModal] = useState<{
    visible: boolean;
    proof: RevokedProofData | null;
  }>({ visible: false, proof: null });
  const [walletSheetVisible, setWalletSheetVisible] = useState(false);
  const [transferModal, setTransferModal] = useState<{
    visible: boolean;
    mode: "deposit" | "withdraw";
  }>({ visible: false, mode: "deposit" });
  const [killModal, setKillModal] = useState<{
    visible: boolean;
    source: SessionKillSource;
  }>({ visible: false, source: "manual_vault" });
  const [overrideModal, setOverrideModal] = useState<{
    visible: boolean;
    escalationId: string | null;
  }>({ visible: false, escalationId: null });
  const [provisionSheet, setProvisionSheet] = useState<{
    visible: boolean;
    fromRevokedModal: boolean;
  }>({ visible: false, fromRevokedModal: false });
  const [detailSheet, setDetailSheet] = useState<{
    visible: boolean;
    item: DetailSheetItem | null;
  }>({ visible: false, item: null });
  const [redTeamSheetVisible, setRedTeamSheetVisible] = useState(false);
  const [quickTourVisible, setQuickTourVisible] = useState(false);

  // Track escalation IDs minimized by user so foreground catch-up doesn't hijack back open
  const minimizedEscalationIdsRef = useRef<Set<string>>(new Set());
  const unsubscribeRealtimeRef = useRef<(() => void) | null>(null);
  const draftPolicyRef = useRef<DraftPolicyState | null>(null);
  const policyBaselineRef = useRef<PolicyBaseline | null>(null);
  const merchantLabelsRef = useRef<BridgeState["merchantLabels"]>([]);
  const bootedRef = useRef(false);
  const lastSeenEventIdRef = useRef<string | null>(null);
  draftPolicyRef.current = draftPolicy;
  policyBaselineRef.current = policyBaseline;
  merchantLabelsRef.current = bridgeState.merchantLabels;

  const hasUnsavedChanges = useMemo(() => {
    if (!draftPolicy || !policyBaseline) return false;
    return hasUnsavedPolicyChanges(draftPolicy, policyBaseline);
  }, [draftPolicy, policyBaseline]);

  const draftValidationErrors = useMemo(() => {
    if (!draftPolicy) return [];
    return validateDraftPolicy(draftPolicy);
  }, [draftPolicy]);

  const applyPolicySync = useCallback(
    (
      policyVault: OnChainVaultState["policyVault"],
      merchantLabels: BridgeState["merchantLabels"]
    ) => {
      if (!policyVault) return;
      const nextBaseline = buildPolicyBaseline(policyVault, merchantLabels);
      setPolicyBaseline(nextBaseline);

      const currentDraft = draftPolicyRef.current;
      const currentBaseline = policyBaselineRef.current;
      const dirty =
        currentDraft !== null &&
        currentBaseline !== null &&
        hasUnsavedPolicyChanges(currentDraft, currentBaseline);

      if (!currentDraft || !dirty) {
        setDraftPolicy(createDraftFromBaseline(nextBaseline));
        setExternalPolicyUpdateNotice(false);
      } else {
        // External RPC update while user has unsaved edits: preserve draft & alert non-destructively
        setExternalPolicyUpdateNotice(true);
      }
    },
    []
  );

  const syncOnChainVault = useCallback(
    async (ownerPubkey: string, labelsOverride?: BridgeState["merchantLabels"]) => {
      setVaultState((prev) => ({
        ...prev,
        loading: prev.policyVault ? prev.loading : true,
        error: null,
      }));
      try {
        const snapshot = await fetchPolicyVaultSnapshot(ownerPubkey);
        setVaultState((prev) => ({
          ...prev,
          loading: false,
          error: null,
          exists: snapshot.exists,
          vaultPda: snapshot.vaultPda,
          policyVault: snapshot.policyVault,
          treasuryUsdcAtomic: snapshot.treasuryUsdcAtomic,
          walletUsdcAtomic: snapshot.walletUsdcAtomic,
          walletSolLamports: snapshot.walletSolLamports,
          activeSession: snapshot.activeSession,
          activeSessionPda: snapshot.activeSessionPda,
          agentUsdcAtomic: snapshot.agentUsdcAtomic,
          agentSolLamports: snapshot.agentSolLamports,
        }));
        setBridgeState((prev) => ({ ...prev, rpcHealthy: true }));

        if (snapshot.policyVault) {
          applyPolicySync(snapshot.policyVault, labelsOverride ?? merchantLabelsRef.current);
        }
        return snapshot;
      } catch (err) {
        const message =
          err instanceof Error ? err.message : "Couldn't reach Solana Devnet";
        setVaultState((prev) => ({
          ...prev,
          loading: false,
          error: message,
        }));
        setBridgeState((prev) => ({ ...prev, rpcHealthy: false }));
        throw err;
      }
    },
    [applyPolicySync]
  );

  const runCatchUpSync = useCallback(
    async (vaultPda: string, ownerPubkey: string) => {
      try {
        const [snapshot, rpcSnapshot] = await Promise.all([
          fetchCatchUpSnapshot(vaultPda),
          fetchPolicyVaultSnapshot(ownerPubkey),
        ]);

        setVaultState((prev) => ({
          ...prev,
          loading: false,
          error: null,
          exists: rpcSnapshot.exists,
          vaultPda: rpcSnapshot.vaultPda,
          policyVault: rpcSnapshot.policyVault,
          treasuryUsdcAtomic: rpcSnapshot.treasuryUsdcAtomic,
          walletUsdcAtomic: rpcSnapshot.walletUsdcAtomic,
          walletSolLamports: rpcSnapshot.walletSolLamports,
          activeSession: rpcSnapshot.activeSession,
          activeSessionPda: rpcSnapshot.activeSessionPda,
          agentUsdcAtomic: rpcSnapshot.agentUsdcAtomic,
          agentSolLamports: rpcSnapshot.agentSolLamports,
          lastRevokedProof:
            snapshot.latestSession && snapshot.latestSession.status === "killed"
              ? {
                  sessionPda: snapshot.latestSession.session_pda,
                  revokedSessionPubkey: snapshot.latestSession.session_pubkey,
                  killTxSignature: snapshot.latestSession.kill_tx_sig ?? "",
                  sweptDustAtomic: BigInt(snapshot.latestSession.swept_on_kill_atomic || 0),
                  protectedTreasuryAtomic: rpcSnapshot.treasuryUsdcAtomic,
                  killSource: snapshot.latestSession.kill_source ?? "manual_vault",
                  killedAtIso:
                    snapshot.latestSession.killed_at ?? snapshot.latestSession.created_at,
                  logs: [],
                }
              : prev.lastRevokedProof,
        }));

        setBridgeState((prev) => ({
          ...prev,
          vaultConfig: snapshot.vaultConfig,
          merchantLabels: snapshot.merchantLabels,
          paymentEvents: snapshot.paymentEvents,
          pendingEscalations: snapshot.pendingEscalations,
          pastEscalations: snapshot.pastEscalations,
          rpcHealthy: true,
          holdWindowSec: snapshot.vaultConfig?.hold_window_sec ?? prev.holdWindowSec,
        }));

        if (snapshot.vaultConfig) {
          setUiPrefs((prev) => ({
            ...prev,
            redTeamMode: snapshot.vaultConfig!.demo_red_team_mode,
          }));
        }

        if (rpcSnapshot.policyVault) {
          applyPolicySync(rpcSnapshot.policyVault, snapshot.merchantLabels);
        }

        if (snapshot.paymentEvents[0]?.id) {
          lastSeenEventIdRef.current = snapshot.paymentEvents[0].id;
        }

        // Auto-open earliest pending escalation if not manually minimized
        const firstPending = snapshot.pendingEscalations[0];
        if (
          firstPending &&
          !minimizedEscalationIdsRef.current.has(firstPending.id)
        ) {
          setReviewModal((prev) =>
            prev.visible ? prev : { visible: true, escalationId: firstPending.id }
          );
        }
      } catch {
        const rpcOk = await checkSolanaRpcHealth();
        setBridgeState((prev) => ({ ...prev, rpcHealthy: rpcOk }));
      }
    },
    [applyPolicySync]
  );

  // Cold-launch preferences + Remember Me restoration (runs strictly once per mount)
  useEffect(() => {
    if (bootedRef.current) return;
    bootedRef.current = true;
    let cancelled = false;
    (async () => {
      const [savedProxy, savedTour, persistedAuth] = await Promise.all([
        loadSavedProxyUrl(),
        loadTourDismissed(),
        loadPersistedMwaSession(),
      ]);
      if (cancelled) return;

      setUiPrefs((prev) => ({
        ...prev,
        proxyUrl: savedProxy,
        tourDismissed: savedTour,
      }));

      if (!persistedAuth) {
        setAuth({
          status: "disconnected",
          ownerPubkey: null,
          authToken: null,
          mwaError: null,
        });
        return;
      }

      try {
        // Restore persisted wallet pubkey & auth token directly without launching Phantom on cold boot.
        // MWA reauthorization happens lazily inside transact() only when the user initiates an on-chain action.
        const ownerPubkey = persistedAuth.ownerPubkey;
        const authToken = persistedAuth.authToken;
        assertValidSolanaBase58(ownerPubkey, "ownerPubkey");

        if (cancelled) return;
        setAuth({
          status: "connected",
          ownerPubkey,
          authToken,
          mwaError: null,
        });
        await syncOnChainVault(ownerPubkey);
      } catch (err) {
        if (!cancelled) {
          setAuth({
            status: "disconnected",
            ownerPubkey: null,
            authToken: null,
            mwaError:
              err instanceof Error ? err.message : "Failed to restore wallet session",
          });
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [syncOnChainVault]);

  // Global Supabase Realtime subscription scoped to vault_pda (sec-14)
  useEffect(() => {
    if (
      auth.status !== "connected" ||
      !auth.ownerPubkey ||
      !vaultState.exists ||
      !vaultState.vaultPda
    ) {
      if (unsubscribeRealtimeRef.current) {
        unsubscribeRealtimeRef.current();
        unsubscribeRealtimeRef.current = null;
      }
      return;
    }

    const vaultPda = vaultState.vaultPda;
    const ownerPubkey = auth.ownerPubkey;

    const unsubscribe = subscribeVaultOpsChannel(vaultPda, {
      onSubscribed: () => {
        void runCatchUpSync(vaultPda, ownerPubkey);
      },
      onStatusChange: (realtimeStatus) => {
        setBridgeState((prev) => ({ ...prev, realtimeStatus }));
      },
      onPaymentEventInsert: (row: PaymentEventRow) => {
        setBridgeState((prev) => {
          const exists = prev.paymentEvents.some((e) => e.id === row.id);
          const nextEvents = exists
            ? prev.paymentEvents.map((e) => (e.id === row.id ? row : e))
            : [row, ...prev.paymentEvents].slice(0, 50);
          return { ...prev, paymentEvents: nextEvents };
        });
        if (row.status === "paid") {
          void syncOnChainVault(ownerPubkey);
        }
      },
      onEscalationInsert: (row: EscalationRow) => {
        setBridgeState((prev) => {
          if (row.status === "pending") {
            const filtered = prev.pendingEscalations.filter((e) => e.id !== row.id);
            const nextPending = [row, ...filtered].sort(
              (a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at)
            );
            return { ...prev, pendingEscalations: nextPending };
          }
          return prev;
        });
        if (row.status === "pending") {
          setReviewModal({ visible: true, escalationId: row.id });
        }
      },
      onEscalationUpdate: (row: EscalationRow) => {
        setBridgeState((prev) => {
          if (row.status === "pending") {
            const exists = prev.pendingEscalations.some((e) => e.id === row.id);
            const nextPending = (
              exists
                ? prev.pendingEscalations.map((e) => (e.id === row.id ? row : e))
                : [row, ...prev.pendingEscalations]
            ).sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at));
            return { ...prev, pendingEscalations: nextPending };
          }

          const nextPending = prev.pendingEscalations.filter((e) => e.id !== row.id);
          const nextPast = [
            row,
            ...prev.pastEscalations.filter((e) => e.id !== row.id),
          ].slice(0, 50);
          return {
            ...prev,
            pendingEscalations: nextPending,
            pastEscalations: nextPast,
          };
        });

        if (row.status !== "pending") {
          setReviewModal((prev) =>
            prev.escalationId === row.id ? { visible: false, escalationId: null } : prev
          );
          setOverrideModal((prev) =>
            prev.escalationId === row.id ? { visible: false, escalationId: null } : prev
          );
          if (row.status === "overridden") {
            void syncOnChainVault(ownerPubkey);
          }
        }
      },
      onSessionChange: (row: SessionRow) => {
        if (row.status === "killed") {
          setVaultState((prev) => ({
            ...prev,
            activeSession: null,
            activeSessionPda: null,
            agentUsdcAtomic: 0n,
            lastRevokedProof: {
              sessionPda: row.session_pda,
              revokedSessionPubkey: row.session_pubkey,
              killTxSignature: row.kill_tx_sig ?? "",
              sweptDustAtomic: BigInt(row.swept_on_kill_atomic || 0),
              protectedTreasuryAtomic: prev.treasuryUsdcAtomic,
              killSource: row.kill_source ?? "manual_vault",
              killedAtIso: row.killed_at ?? new Date().toISOString(),
              logs: prev.lastRevokedProof?.logs ?? [],
            },
          }));
          setKillModal((prev) => ({ ...prev, visible: false }));
        } else {
          void syncOnChainVault(ownerPubkey);
        }
      },
      onVaultUpdate: (row: VaultRow) => {
        setBridgeState((prev) => ({
          ...prev,
          vaultConfig: row,
          holdWindowSec: row.hold_window_sec,
        }));
        setUiPrefs((prev) => ({ ...prev, redTeamMode: row.demo_red_team_mode }));
      },
    });

    unsubscribeRealtimeRef.current = unsubscribe;

    // Lightweight foreground Supabase bridge poll (2s, zero Solana RPC unless a new event lands).
    // Necessary because Supabase Realtime postgres_changes WAL checks do not forward custom
    // PostgREST headers (`x-vault-pda`) used by fail-closed RLS.
    let pollInFlight = false;
    const bridgePollTimer = setInterval(() => {
      if (pollInFlight || AppState.currentState !== "active") return;
      pollInFlight = true;
      void fetchCatchUpSnapshot(vaultPda)
        .then((snapshot) => {
          setBridgeState((prev) => ({
            ...prev,
            vaultConfig: snapshot.vaultConfig ?? prev.vaultConfig,
            merchantLabels: snapshot.merchantLabels,
            paymentEvents: snapshot.paymentEvents,
            pendingEscalations: snapshot.pendingEscalations,
            pastEscalations: snapshot.pastEscalations,
            holdWindowSec: snapshot.vaultConfig?.hold_window_sec ?? prev.holdWindowSec,
          }));

          const newestEventId = snapshot.paymentEvents[0]?.id ?? null;
          if (newestEventId && newestEventId !== lastSeenEventIdRef.current) {
            lastSeenEventIdRef.current = newestEventId;
            invalidatePolicyVaultSnapshotCache(ownerPubkey);
            void syncOnChainVault(ownerPubkey);
          }

          const firstPending = snapshot.pendingEscalations[0];
          if (
            firstPending &&
            !minimizedEscalationIdsRef.current.has(firstPending.id)
          ) {
            setReviewModal((prev) =>
              prev.visible ? prev : { visible: true, escalationId: firstPending.id }
            );
          }
        })
        .catch(() => {
          // Transient poll errors are tolerated; next tick recovers cleanly
        })
        .finally(() => {
          pollInFlight = false;
        });
    }, 2000);

    return () => {
      clearInterval(bridgePollTimer);
      unsubscribe();
      unsubscribeRealtimeRef.current = null;
    };
  }, [
    auth.status,
    auth.ownerPubkey,
    vaultState.exists,
    vaultState.vaultPda,
    runCatchUpSync,
    syncOnChainVault,
  ]);

  // Android AppState === 'active' foreground resume 1-shot catch-up (sec-14, fe-02)
  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (
        nextState === "active" &&
        auth.status === "connected" &&
        auth.ownerPubkey &&
        vaultState.exists &&
        vaultState.vaultPda
      ) {
        void runCatchUpSync(vaultState.vaultPda, auth.ownerPubkey);
      }
    });
    return () => {
      sub.remove();
    };
  }, [auth.status, auth.ownerPubkey, vaultState.exists, vaultState.vaultPda, runCatchUpSync]);

  const connectWallet = useCallback(async () => {
    setAuth((prev) => ({ ...prev, mwaError: null }));
    try {
      const session = await authorizeMwaWallet(auth.authToken);
      await savePersistedMwaSession({
        authToken: session.authToken,
        ownerPubkey: session.ownerPubkey,
      });
      setAuth({
        status: "connected",
        ownerPubkey: session.ownerPubkey,
        authToken: session.authToken,
        mwaError: null,
      });
      await syncOnChainVault(session.ownerPubkey);
    } catch (err) {
      const message =
        err instanceof Error ? err.message : "Failed to connect MWA wallet";
      setAuth((prev) => ({
        ...prev,
        status: "disconnected",
        mwaError: message,
      }));
    }
  }, [auth.authToken, syncOnChainVault]);

  const retryConnectOrLookup = useCallback(async () => {
    if (auth.status === "connected" && auth.ownerPubkey) {
      setAuth((prev) => ({ ...prev, mwaError: null }));
      await syncOnChainVault(auth.ownerPubkey);
    } else {
      await connectWallet();
    }
  }, [auth.status, auth.ownerPubkey, connectWallet, syncOnChainVault]);

  const disconnectWallet = useCallback(async () => {
    if (unsubscribeRealtimeRef.current) {
      unsubscribeRealtimeRef.current();
      unsubscribeRealtimeRef.current = null;
    }
    resetSupabaseClient();
    await clearPersistedMwaSession();
    minimizedEscalationIdsRef.current.clear();
    setWalletSheetVisible(false);
    setReviewModal({ visible: false, escalationId: null });
    setSessionRevokedModal({ visible: false, proof: null });
    setTransferModal({ visible: false, mode: "deposit" });
    setKillModal({ visible: false, source: "manual_vault" });
    setOverrideModal({ visible: false, escalationId: null });
    setProvisionSheet({ visible: false, fromRevokedModal: false });
    setDetailSheet({ visible: false, item: null });
    setRedTeamSheetVisible(false);
    setPolicyBaseline(null);
    setDraftPolicy(null);
    setExternalPolicyUpdateNotice(false);
    setVaultState(INITIAL_VAULT_STATE);
    setBridgeState(INITIAL_BRIDGE_STATE);
    setAuth({
      status: "disconnected",
      ownerPubkey: null,
      authToken: null,
      mwaError: null,
    });
  }, []);

  const refreshAll = useCallback(async () => {
    if (!auth.ownerPubkey) return;
    if (vaultState.vaultPda && vaultState.exists) {
      await runCatchUpSync(vaultState.vaultPda, auth.ownerPubkey);
    } else {
      await syncOnChainVault(auth.ownerPubkey);
    }
  }, [auth.ownerPubkey, vaultState.vaultPda, vaultState.exists, runCatchUpSync, syncOnChainVault]);

  const refreshSetupBalances = useCallback(async () => {
    if (!auth.ownerPubkey) return;
    await syncOnChainVault(auth.ownerPubkey);
  }, [auth.ownerPubkey, syncOnChainVault]);

  const createVaultOnChain = useCallback(
    async (params: {
      perTxCapAtomic: bigint;
      hourlyCapAtomic: bigint;
      initialDepositAtomic: bigint;
    }) => {
      if (!auth.ownerPubkey) throw new Error("Wallet not connected");
      const ownerPk = new PublicKey(auth.ownerPubkey);
      const instructions = [
        buildInitVaultInstruction({
          owner: ownerPk,
          perTxCapAtomic: params.perTxCapAtomic,
          hourlyCapAtomic: params.hourlyCapAtomic,
          initialAllowlist: [],
        }),
      ];
      if (params.initialDepositAtomic > 0n) {
        instructions.push(
          buildDepositUsdcInstruction({
            owner: ownerPk,
            amountAtomic: params.initialDepositAtomic,
          })
        );
      }

      const result = await signAndConfirmInstructionsViaMwa({
        ownerPubkey: auth.ownerPubkey,
        authToken: auth.authToken,
        instructions,
      });

      await savePersistedMwaSession({
        authToken: result.authToken,
        ownerPubkey: auth.ownerPubkey,
      });
      setAuth((prev) => ({ ...prev, authToken: result.authToken }));
      await syncOnChainVault(auth.ownerPubkey);
    },
    [auth.ownerPubkey, auth.authToken, syncOnChainVault]
  );

  const depositUsdcOnChain = useCallback(
    async (amountAtomic: bigint): Promise<string> => {
      if (!auth.ownerPubkey) throw new Error("Wallet not connected");
      const ownerPk = new PublicKey(auth.ownerPubkey);
      const ix = buildDepositUsdcInstruction({ owner: ownerPk, amountAtomic });
      const res = await signAndConfirmInstructionsViaMwa({
        ownerPubkey: auth.ownerPubkey,
        authToken: auth.authToken,
        instructions: [ix],
      });
      await savePersistedMwaSession({
        authToken: res.authToken,
        ownerPubkey: auth.ownerPubkey,
      });
      setAuth((prev) => ({ ...prev, authToken: res.authToken }));
      const snapshot = await syncOnChainVault(auth.ownerPubkey);
      if (snapshot?.vaultPda) {
        void syncVaultWithProxy(uiPrefs.proxyUrl, snapshot.vaultPda).catch(() => {
          // Best-effort wake for local proxy watcher
        });
      }
      return res.signature;
    },
    [auth.ownerPubkey, auth.authToken, syncOnChainVault, uiPrefs.proxyUrl]
  );

  const withdrawUsdcOnChain = useCallback(
    async (amountAtomic: bigint): Promise<string> => {
      if (!auth.ownerPubkey) throw new Error("Wallet not connected");
      const ownerPk = new PublicKey(auth.ownerPubkey);
      const instructions = buildWithdrawUsdcInstructions({ owner: ownerPk, amountAtomic });
      const res = await signAndConfirmInstructionsViaMwa({
        ownerPubkey: auth.ownerPubkey,
        authToken: auth.authToken,
        instructions,
      });
      await savePersistedMwaSession({
        authToken: res.authToken,
        ownerPubkey: auth.ownerPubkey,
      });
      setAuth((prev) => ({ ...prev, authToken: res.authToken }));
      const snapshot = await syncOnChainVault(auth.ownerPubkey);
      if (snapshot?.vaultPda) {
        void syncVaultWithProxy(uiPrefs.proxyUrl, snapshot.vaultPda).catch(() => {
          // Best-effort wake for local proxy watcher
        });
      }
      return res.signature;
    },
    [auth.ownerPubkey, auth.authToken, syncOnChainVault, uiPrefs.proxyUrl]
  );

  const fetchSessionPubkeyFromProxy = useCallback(
    async (proxyUrlOverride?: string): Promise<string> => {
      const targetUrl = proxyUrlOverride ?? uiPrefs.proxyUrl;
      const res = await requestNewProxySession(targetUrl);
      return res.sessionPubkey;
    },
    [uiPrefs.proxyUrl]
  );

  const registerSessionOnChain = useCallback(
    async (sessionPubkeyStr: string): Promise<string> => {
      if (!auth.ownerPubkey) throw new Error("Wallet not connected");
      const ownerPk = new PublicKey(auth.ownerPubkey);
      const sessionPk = assertValidSolanaBase58(sessionPubkeyStr, "sessionPubkey");
      const ix = buildRegisterSessionInstruction({
        owner: ownerPk,
        sessionPubkey: sessionPk,
        ttlSeconds: BigInt(DEFAULT_SESSION_TTL_SEC),
      });

      const res = await signAndConfirmInstructionsViaMwa({
        ownerPubkey: auth.ownerPubkey,
        authToken: auth.authToken,
        instructions: [ix],
      });

      await savePersistedMwaSession({
        authToken: res.authToken,
        ownerPubkey: auth.ownerPubkey,
      });
      setAuth((prev) => ({ ...prev, authToken: res.authToken }));
      const snapshot = await syncOnChainVault(auth.ownerPubkey);
      if (snapshot?.vaultPda) {
        void syncVaultWithProxy(uiPrefs.proxyUrl, snapshot.vaultPda).catch(() => {
          // Best-effort wake for local proxy watcher
        });
      }
      return res.signature;
    },
    [auth.ownerPubkey, auth.authToken, syncOnChainVault, uiPrefs.proxyUrl]
  );

  const killSessionOnChain = useCallback(
    async (source: SessionKillSource): Promise<RevokedProofData> => {
      if (!auth.ownerPubkey || !vaultState.activeSession || !vaultState.activeSessionPda) {
        throw new Error("No active session to revoke");
      }
      const ownerPk = new PublicKey(auth.ownerPubkey);
      const sessionPubkey = vaultState.activeSession.sessionPubkey;
      const sessionPdaStr = vaultState.activeSessionPda;

      const ix = buildKillSessionInstruction({
        owner: ownerPk,
        sessionPubkey,
      });

      const res = await signAndConfirmInstructionsViaMwa({
        ownerPubkey: auth.ownerPubkey,
        authToken: auth.authToken,
        instructions: [ix],
      });

      await savePersistedMwaSession({
        authToken: res.authToken,
        ownerPubkey: auth.ownerPubkey,
      });
      setAuth((prev) => ({ ...prev, authToken: res.authToken }));

      const [postKillSession, postKillVault] = await Promise.all([
        fetchSessionKeyAccount(sessionPdaStr),
        syncOnChainVault(auth.ownerPubkey),
      ]);

      const proof: RevokedProofData = {
        sessionPda: sessionPdaStr,
        revokedSessionPubkey: sessionPubkey.toBase58(),
        killTxSignature: res.signature,
        sweptDustAtomic: postKillSession?.sweptOnKill ?? vaultState.agentUsdcAtomic,
        protectedTreasuryAtomic: postKillVault.treasuryUsdcAtomic,
        killSource: source,
        killedAtIso: new Date().toISOString(),
        logs: res.logs,
      };

      setVaultState((prev) => ({ ...prev, lastRevokedProof: proof }));
      setReviewModal({ visible: false, escalationId: null });
      setKillModal({ visible: false, source: "manual_vault" });
      setSessionRevokedModal({ visible: true, proof });
      return proof;
    },
    [
      auth.ownerPubkey,
      auth.authToken,
      vaultState.activeSession,
      vaultState.activeSessionPda,
      vaultState.agentUsdcAtomic,
      syncOnChainVault,
    ]
  );

  const denyEscalation = useCallback(
    async (escalationId: string) => {
      if (!vaultState.vaultPda) return;
      await denyEscalationOffChain(escalationId, vaultState.vaultPda);
      setBridgeState((prev) => {
        const target = prev.pendingEscalations.find((e) => e.id === escalationId);
        const nextPending = prev.pendingEscalations.filter((e) => e.id !== escalationId);
        const nextPast = target
          ? [
              { ...target, status: "denied" as const, resolved_at: new Date().toISOString() },
              ...prev.pastEscalations,
            ]
          : prev.pastEscalations;
        return { ...prev, pendingEscalations: nextPending, pastEscalations: nextPast };
      });
      setReviewModal({ visible: false, escalationId: null });
    },
    [vaultState.vaultPda]
  );

  const approveOverrideOnChain = useCallback(
    async (escalationId: string): Promise<string> => {
      if (!auth.ownerPubkey || !vaultState.vaultPda) {
        throw new Error("Wallet not connected");
      }
      const escalation = bridgeState.pendingEscalations.find((e) => e.id === escalationId);
      if (!escalation) {
        throw new Error("Escalation not found or already resolved");
      }
      if (escalation.v12_exploit !== "none") {
        throw new Error("Override blocked: V12 exploit detected");
      }
      const activeSession = vaultState.activeSession;
      if (!activeSession) {
        throw new Error("No active session found on-chain");
      }

      const ownerPk = new PublicKey(auth.ownerPubkey);
      const nonce = BigInt(escalation.escalation_nonce);
      const ix = buildApproveOverrideInstruction({
        owner: ownerPk,
        sessionPubkey: activeSession.sessionPubkey,
        escalationNonce: nonce,
      });

      await setEscalationSigningInProgress(escalationId, vaultState.vaultPda, true);
      try {
        const res = await signAndConfirmInstructionsViaMwa({
          ownerPubkey: auth.ownerPubkey,
          authToken: auth.authToken,
          instructions: [ix],
        });
        await savePersistedMwaSession({
          authToken: res.authToken,
          ownerPubkey: auth.ownerPubkey,
        });
        setAuth((prev) => ({ ...prev, authToken: res.authToken }));
        await syncOnChainVault(auth.ownerPubkey);
        setOverrideModal({ visible: false, escalationId: null });
        setReviewModal({ visible: false, escalationId: null });
        return res.signature;
      } catch (err) {
        await setEscalationSigningInProgress(escalationId, vaultState.vaultPda, false).catch(
          () => {}
        );
        throw err;
      }
    },
    [
      auth.ownerPubkey,
      auth.authToken,
      vaultState.vaultPda,
      vaultState.activeSession,
      bridgeState.pendingEscalations,
      syncOnChainVault,
    ]
  );

  const discardPolicyDraft = useCallback(() => {
    if (!policyBaseline) return;
    setDraftPolicy(createDraftFromBaseline(policyBaseline));
    setExternalPolicyUpdateNotice(false);
  }, [policyBaseline]);

  const savePolicyOnChain = useCallback(async (): Promise<string> => {
    if (!auth.ownerPubkey || !vaultState.vaultPda || !draftPolicy) {
      throw new Error("Policy draft is unavailable");
    }
    const errors = validateDraftPolicy(draftPolicy);
    if (errors.length > 0 || !draftPolicy.perTxCapAtomic || !draftPolicy.hourlyCapAtomic) {
      throw new Error(errors[0] ?? "Invalid policy values");
    }

    const ownerPk = new PublicKey(auth.ownerPubkey);
    const effective = getEffectiveAllowlist(draftPolicy);
    const allowlist: MerchantEntry[] = effective.map((item) => ({
      payTo: assertValidSolanaBase58(item.payToPubkey, "payTo"),
      isEnabled: item.isEnabled,
    }));

    const ix = buildUpdatePolicyInstruction({
      owner: ownerPk,
      perTxCapAtomic: draftPolicy.perTxCapAtomic,
      hourlyCapAtomic: draftPolicy.hourlyCapAtomic,
      allowlist,
    });

    const res = await signAndConfirmInstructionsViaMwa({
      ownerPubkey: auth.ownerPubkey,
      authToken: auth.authToken,
      instructions: [ix],
    });

    await savePersistedMwaSession({
      authToken: res.authToken,
      ownerPubkey: auth.ownerPubkey,
    });
    setAuth((prev) => ({ ...prev, authToken: res.authToken }));

    // Sync merchant_labels to Supabase ONLY after confirmed update_policy finality (fe-09d)
    const labelUpserts: MerchantLabelUpsert[] = effective.map((item) => ({
      vault_pda: vaultState.vaultPda!,
      pay_to_pubkey: item.payToPubkey,
      domain_label: item.domainLabel,
      is_quick_add: item.isQuickAdd,
    }));

    const syncedLabels = await syncMerchantLabelsAfterPolicyUpdate(
      vaultState.vaultPda,
      labelUpserts
    ).catch(() => bridgeState.merchantLabels);

    setBridgeState((prev) => ({ ...prev, merchantLabels: syncedLabels }));
    // Clear dirty draft cleanly upon finality refresh
    const snapshot = await fetchPolicyVaultSnapshot(auth.ownerPubkey);
    setVaultState((prev) => ({
      ...prev,
      policyVault: snapshot.policyVault,
      treasuryUsdcAtomic: snapshot.treasuryUsdcAtomic,
      walletUsdcAtomic: snapshot.walletUsdcAtomic,
      walletSolLamports: snapshot.walletSolLamports,
      activeSession: snapshot.activeSession,
      activeSessionPda: snapshot.activeSessionPda,
      agentUsdcAtomic: snapshot.agentUsdcAtomic,
      agentSolLamports: snapshot.agentSolLamports,
    }));
    if (snapshot.policyVault) {
      const nextBase = buildPolicyBaseline(snapshot.policyVault, syncedLabels);
      setPolicyBaseline(nextBase);
      setDraftPolicy(createDraftFromBaseline(nextBase));
      setExternalPolicyUpdateNotice(false);
    }

    return res.signature;
  }, [
    auth.ownerPubkey,
    auth.authToken,
    vaultState.vaultPda,
    draftPolicy,
    bridgeState.merchantLabels,
  ]);

  const setDeveloperMode = useCallback((enabled: boolean) => {
    setUiPrefs((prev) => ({ ...prev, developerMode: enabled }));
  }, []);

  const toggleRedTeamMode = useCallback(
    async (enabled: boolean) => {
      const prevValue = uiPrefs.redTeamMode;
      setUiPrefs((prev) => ({ ...prev, redTeamMode: enabled }));
      if (!vaultState.vaultPda) return;
      try {
        await updateVaultDemoRedTeamMode(vaultState.vaultPda, enabled);
      } catch (err) {
        setUiPrefs((prev) => ({ ...prev, redTeamMode: prevValue }));
        throw err;
      }
    },
    [uiPrefs.redTeamMode, vaultState.vaultPda]
  );

  const updateProxyUrl = useCallback((url: string) => {
    setUiPrefs((prev) => ({ ...prev, proxyUrl: url }));
    void saveProxyUrl(url);
  }, []);

  const dismissFirstRunTour = useCallback(() => {
    setUiPrefs((prev) => ({ ...prev, tourDismissed: true }));
    void saveTourDismissed(true);
  }, []);

  const triggerDemoScenario = useCallback(
    async (scenario: DemoScenarioId): Promise<DemoSimulateResponse> => {
      return triggerDemoSimulation(
        uiPrefs.proxyUrl,
        scenario,
        vaultState.vaultPda ?? undefined
      );
    },
    [uiPrefs.proxyUrl, vaultState.vaultPda]
  );

  const openReviewModal = useCallback((escalationId: string) => {
    minimizedEscalationIdsRef.current.delete(escalationId);
    setReviewModal({ visible: true, escalationId });
  }, []);

  const minimizeReviewModal = useCallback(() => {
    setReviewModal((prev) => {
      if (prev.escalationId) {
        minimizedEscalationIdsRef.current.add(prev.escalationId);
      }
      return { visible: false, escalationId: null };
    });
  }, []);

  const closeReviewModal = useCallback(() => {
    setReviewModal({ visible: false, escalationId: null });
  }, []);

  const openSessionRevokedModal = useCallback(
    async (explicitProof?: RevokedProofData) => {
      const targetProof = explicitProof ?? vaultState.lastRevokedProof;
      if (!targetProof) return;
      let logs = targetProof.logs;
      if (logs.length === 0 && targetProof.killTxSignature) {
        logs = await fetchTransactionLogMessages(targetProof.killTxSignature);
      }
      // Verify on-chain is_active === false for historical View Proof (fe-08)
      if (targetProof.sessionPda) {
        await fetchSessionKeyAccount(targetProof.sessionPda).catch(() => null);
      }
      setSessionRevokedModal({
        visible: true,
        proof: { ...targetProof, logs },
      });
    },
    [vaultState.lastRevokedProof]
  );

  const closeSessionRevokedModal = useCallback(() => {
    setSessionRevokedModal({ visible: false, proof: null });
  }, []);

  const openTransferModal = useCallback((mode: "deposit" | "withdraw") => {
    setTransferModal({ visible: true, mode });
  }, []);

  const closeTransferModal = useCallback(() => {
    setTransferModal({ visible: false, mode: "deposit" });
  }, []);

  const openKillModal = useCallback((source: SessionKillSource) => {
    setKillModal({ visible: true, source });
  }, []);

  const closeKillModal = useCallback(() => {
    setKillModal({ visible: false, source: "manual_vault" });
  }, []);

  const openOverrideModal = useCallback((escalationId: string) => {
    setOverrideModal({ visible: true, escalationId });
  }, []);

  const closeOverrideModal = useCallback(() => {
    setOverrideModal({ visible: false, escalationId: null });
  }, []);

  const openProvisionSheet = useCallback((fromRevokedModal = false) => {
    setProvisionSheet({ visible: true, fromRevokedModal });
  }, []);

  const closeProvisionSheet = useCallback(() => {
    setProvisionSheet({ visible: false, fromRevokedModal: false });
  }, []);

  const openDetailSheet = useCallback((item: DetailSheetItem) => {
    setDetailSheet({ visible: true, item });
  }, []);

  const closeDetailSheet = useCallback(() => {
    setDetailSheet({ visible: false, item: null });
  }, []);

  const isDegraded =
    !bridgeState.rpcHealthy ||
    (vaultState.exists === true && bridgeState.realtimeStatus === "degraded");

  const value: AppContextValue = {
    auth,
    vaultState,
    bridgeState,
    uiPrefs,
    isDegraded,
    policyBaseline,
    draftPolicy,
    draftValidationErrors,
    hasUnsavedChanges,
    externalPolicyUpdateNotice,
    reviewModal,
    sessionRevokedModal,
    walletSheetVisible,
    transferModal,
    killModal,
    overrideModal,
    provisionSheet,
    detailSheet,
    redTeamSheetVisible,
    quickTourVisible,
    connectWallet,
    retryConnectOrLookup,
    disconnectWallet,
    refreshAll,
    refreshSetupBalances,
    createVaultOnChain,
    depositUsdcOnChain,
    withdrawUsdcOnChain,
    registerSessionOnChain,
    fetchSessionPubkeyFromProxy,
    killSessionOnChain,
    denyEscalation,
    approveOverrideOnChain,
    setDraftPolicy,
    discardPolicyDraft,
    savePolicyOnChain,
    setDeveloperMode,
    toggleRedTeamMode,
    updateProxyUrl,
    dismissFirstRunTour,
    triggerDemoScenario,
    openReviewModal,
    minimizeReviewModal,
    closeReviewModal,
    openSessionRevokedModal,
    closeSessionRevokedModal,
    setWalletSheetVisible,
    openTransferModal,
    closeTransferModal,
    openKillModal,
    closeKillModal,
    openOverrideModal,
    closeOverrideModal,
    openProvisionSheet,
    closeProvisionSheet,
    openDetailSheet,
    closeDetailSheet,
    setRedTeamSheetVisible,
    setQuickTourVisible,
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error("useApp must be used inside AppProvider");
  }
  return ctx;
}
