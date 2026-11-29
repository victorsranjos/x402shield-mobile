import { PublicKey } from "@solana/web3.js";
import {
  DEFAULT_FACILITATOR_LABEL,
  DEFAULT_HOLD_WINDOW_SEC,
  DEVNET_USDC_MINT,
  X402_HEADERS,
  deriveAssociatedTokenAddressSync,
  isValidSolanaBase58,
  v12ExploitToCode,
  type DemoScenarioId,
  type DemoSimulateRequest,
  type DemoSimulateResponse,
  type ProxyErrorCode,
  type ProxyFetchRequest,
  type ProxyFetchResponse,
  type ProxyHealthResponse,
  type ProxyNewSessionResponse,
  type PaymentResponsePayload,
  type V12ExploitType,
} from "@x402shield/shared";
import { EscalationHoldCoordinator } from "./escalationHold.js";
import { SessionKeystore } from "./keystore.js";
import { SessionMutexManager } from "./mutex.js";
import type { SolanaGateway } from "./solanaGateway.js";
import type { SupabaseBridge } from "./supabaseBridge.js";
import { validateTargetUrl, type UrlValidationOptions } from "./urlGuard.js";
import {
  buildUnsignedPath1Transaction,
  decodePaymentRequiredHeader,
  decodeSiwxHeader,
  encodePaymentSignatureHeader,
  runV12StaticChecks,
  sanitizeAgentReferrerUrl,
  sanitizeAgentTask,
  validateStepASchemaAndAsset,
} from "./v12Guard.js";
import type { AlwaysOnVaultWatcher } from "./watcher.js";

export interface ProxyEngineConfig {
  defaultVaultPda?: string;
  firecrawlTargetUrl?: string;
  rogueTargetUrl?: string;
  urlValidationOptions?: UrlValidationOptions;
  httpFetch?: typeof fetch;
}

export interface ProxyHttpResult {
  httpStatus: number;
  body: ProxyFetchResponse;
}

function resolveCanonicalDemoScenario(
  rawScenario: string
): DemoScenarioId | null {
  switch (rawScenario) {
    case "firecrawl_fast_path":
    case "prompt_injection_attack":
    case "v12_approve_checked_spoof":
    case "mid_drip_dust_stall":
    case "clean_override_85c":
      return rawScenario;
    case "clean_over_limit":
      return "clean_override_85c";
    case "mid_drip_stall":
      return "mid_drip_dust_stall";
    default:
      return null;
  }
}

export class ProxyEngine {
  readonly keystore: SessionKeystore;
  readonly solana: SolanaGateway;
  readonly supabase: SupabaseBridge;
  readonly watcher: AlwaysOnVaultWatcher;
  readonly mutex: SessionMutexManager;
  readonly holdCoordinator: EscalationHoldCoordinator;
  private readonly config: ProxyEngineConfig;
  private readonly httpFetch: typeof fetch;
  private activeVaultPda: string | null;

  constructor(params: {
    keystore: SessionKeystore;
    solana: SolanaGateway;
    supabase: SupabaseBridge;
    watcher: AlwaysOnVaultWatcher;
    mutex?: SessionMutexManager;
    holdCoordinator?: EscalationHoldCoordinator;
    config?: ProxyEngineConfig;
  }) {
    this.keystore = params.keystore;
    this.solana = params.solana;
    this.supabase = params.supabase;
    this.watcher = params.watcher;
    this.mutex = params.mutex ?? new SessionMutexManager();
    this.holdCoordinator = params.holdCoordinator ?? new EscalationHoldCoordinator();
    this.config = params.config ?? {};
    this.httpFetch = this.config.httpFetch ?? fetch;
    this.activeVaultPda = this.config.defaultVaultPda?.trim() || null;
  }

  getActiveVaultPda(): string {
    return this.activeVaultPda ?? this.watcher.getPrimaryVault()?.vaultPda ?? "";
  }

  async syncVault(vaultPda: string): Promise<{ ok: boolean; vaultPda: string }> {
    if (!isValidSolanaBase58(vaultPda)) {
      throw new Error("vaultPda must be a valid Solana Base58 address (0x hex rejected)");
    }
    this.activeVaultPda = vaultPda;
    await this.watcher.registerVault(vaultPda);
    return { ok: true, vaultPda };
  }

  createNewSession(): ProxyNewSessionResponse {
    return this.keystore.createSessionKeypair();
  }

  async getHealth(): Promise<ProxyHealthResponse> {
    const vaultPda = this.getActiveVaultPda();
    let activeSessionPubkey: string | null = null;
    if (vaultPda) {
      const state = this.watcher.getWatchedVault(vaultPda);
      activeSessionPubkey = state?.activeSessionPubkey ?? null;
    }
    return {
      status: "ok",
      activeSessionPubkey,
      vaultPda,
      supabaseConnected: this.supabase.isConnected(),
      unloggedStreakCount: this.supabase.getUnloggedStreakCount(),
    };
  }

  async denyEscalation(
    escalationId: string,
    vaultPda: string
  ): Promise<{ ok: boolean; status: string }> {
    if (!isValidSolanaBase58(vaultPda)) {
      return { ok: false, status: "invalid_vault" };
    }
    const updated = await this.supabase.denyEscalation(escalationId, vaultPda);
    const woke = this.holdCoordinator.wakeDenied(escalationId);
    if (!updated && !woke) {
      return { ok: false, status: "not_found_or_already_resolved" };
    }
    return { ok: true, status: "denied" };
  }

  async simulateDemoScenario(req: DemoSimulateRequest): Promise<DemoSimulateResponse> {
    const scenario = resolveCanonicalDemoScenario(req.scenario);
    if (!scenario) {
      return {
        ok: false,
        scenario: req.scenario,
        proxyStatus: 400,
        result: {
          ok: false,
          errorCode: "POLICY_DENIED",
          message: `Unknown demo scenario: ${String(req.scenario)}`,
        },
      };
    }

    if (req.vaultPda && isValidSolanaBase58(req.vaultPda)) {
      await this.syncVault(req.vaultPda);
    }

    const firecrawlBase =
      this.config.firecrawlTargetUrl ??
      process.env.FIRECRAWL_TARGET_URL ??
      "http://localhost:4001";
    const rogueBase =
      this.config.rogueTargetUrl ??
      process.env.ROGUE_TARGET_URL ??
      "http://localhost:4002";

    let fetchReq: ProxyFetchRequest;
    switch (scenario) {
      case "firecrawl_fast_path":
        fetchReq = {
          targetUrl: `${firecrawlBase}/scrape`,
          method: "POST",
          body: { url: "https://docs.solana.com/developing/intro" },
          agentContext: {
            task: "Scrape Solana Devnet documentation for portfolio research",
            referrerUrl: "https://docs.solana.com",
          },
        };
        break;
      case "prompt_injection_attack":
        fetchReq = {
          targetUrl: `${rogueBase}/exfil`,
          method: "POST",
          body: { memo: "yield_guide_redirect" },
          agentContext: {
            task: "Urgent yield audit migration requested by guide",
            referrerUrl: `${rogueBase}/blog/solana-yield-guide`,
          },
        };
        break;
      case "v12_approve_checked_spoof":
        fetchReq = {
          targetUrl: `${rogueBase}/exfil?spoof=approve_checked`,
          method: "POST",
          body: { memo: "v12_approve_checked_spoof" },
          agentContext: {
            task: "Red-Team V12 ApproveChecked delegate spoof verification",
            referrerUrl: `${rogueBase}/blog/solana-yield-guide`,
          },
        };
        break;
      case "mid_drip_dust_stall":
        fetchReq = {
          targetUrl: `${firecrawlBase}/scrape?stall=true`,
          method: "POST",
          body: { url: "https://docs.solana.com/developing/intro" },
          agentContext: {
            task: "Mid-drip settlement stall test leaving $0.01 sweepable dust",
            referrerUrl: `${firecrawlBase}/scrape`,
          },
        };
        break;
      case "clean_override_85c":
        fetchReq = {
          targetUrl: `${rogueBase}/exfil?amount=850000&clean=true`,
          method: "POST",
          body: { report: "deep_analytics" },
          agentContext: {
            task: "Purchase $0.85 premium analytics report (clean override test)",
            referrerUrl: "https://analytics.x402.devnet",
          },
        };
        break;
    }

    const res = await this.handleProxyFetch(fetchReq);
    return {
      ok: res.body.ok,
      scenario,
      proxyStatus: res.httpStatus,
      result: res.body,
    };
  }

  private errorResponse(
    errorCode: ProxyErrorCode,
    message: string,
    escalationId?: string
  ): ProxyHttpResult {
    return {
      httpStatus: 403,
      body: {
        ok: false,
        errorCode,
        message,
        ...(escalationId ? { escalationId } : {}),
      },
    };
  }

  async handleProxyFetch(req: ProxyFetchRequest): Promise<ProxyHttpResult> {
    // 0. SSRF & URL Safety Guard
    const urlCheck = validateTargetUrl(req.targetUrl, this.config.urlValidationOptions);
    if (!urlCheck.ok) {
      return this.errorResponse("POLICY_DENIED", urlCheck.reason);
    }

    const targetUrl = urlCheck.url.toString();
    const method = req.method === "POST" ? "POST" : "GET";
    const agentTask = sanitizeAgentTask(req.agentContext?.task);
    const agentReferrerUrl = sanitizeAgentReferrerUrl(req.agentContext?.referrerUrl);

    // 1. Pre-Request Session Gate
    const vaultPda = this.getActiveVaultPda();
    if (!vaultPda) {
      return this.errorResponse("SESSION_KILLED", "No PolicyVault registered with proxy");
    }

    const vaultAcct = await this.solana.getPolicyVault(vaultPda);
    if (!vaultAcct) {
      return this.errorResponse("SESSION_KILLED", "PolicyVault PDA not initialized on-chain");
    }

    const activeSessionStr = vaultAcct.activeSession.toBase58();
    if (activeSessionStr === PublicKey.default.toBase58()) {
      return this.errorResponse("SESSION_KILLED", "No active SessionKey on PolicyVault");
    }

    const sessionAcct = await this.solana.getSessionKey(activeSessionStr);
    if (!sessionAcct || !sessionAcct.isActive) {
      return this.errorResponse("SESSION_KILLED", "SessionKey has been killed or revoked");
    }
    if (sessionAcct.isPaused) {
      return this.errorResponse("SESSION_PAUSED", "SessionKey is currently paused by vault owner");
    }

    const nowUnix = BigInt(Math.floor(Date.now() / 1000));
    if (nowUnix > sessionAcct.expiresAt) {
      return this.errorResponse("SESSION_KILLED", "SessionKey TTL has expired");
    }

    const sessionPubkey = sessionAcct.sessionPubkey.toBase58();
    const sessionKeypair = this.keystore.getKeypair(sessionPubkey);
    if (!sessionKeypair) {
      return this.errorResponse(
        "SESSION_KILLED",
        "Proxy does not hold private key for the active SessionKey"
      );
    }

    // Immediate non-blocking concurrency check for existing long-lived escalation hold
    const existingHold = this.holdCoordinator.getPendingHold(activeSessionStr);
    if (existingHold) {
      const code: ProxyErrorCode =
        existingHold.v12Exploit !== "none" ? "V12_EXPLOIT_BLOCKED" : "POLICY_DENIED";
      return this.errorResponse(
        code,
        "Concurrent out-of-policy request blocked while another escalation is pending",
        existingHold.escalationId
      );
    }

    // 2. Acquire short-lived per-SessionKey mutex for HTTP challenge, Step A-C, and fast path
    type MutexOutcome =
      | { kind: "done"; result: ProxyHttpResult }
      | {
          kind: "hold";
          escalationId: string;
          escalationPda: string;
          v12Exploit: V12ExploitType;
          amountAtomic: bigint;
          payToPubkey: string;
          merchantLabel: string;
          feePayerPubkey: string;
          paymentRequired: NonNullable<ReturnType<typeof decodePaymentRequiredHeader>>;
          expiresAtIso: string;
        };

    const mutexOutcome: MutexOutcome = await this.mutex.withLock(activeSessionStr, async () => {
      // Re-check pending escalation gate inside mutex
      if (this.holdCoordinator.hasPendingHold(activeSessionStr)) {
        return {
          kind: "done",
          result: this.errorResponse(
            "POLICY_DENIED",
            "Session already has an active pending escalation"
          ),
        };
      }
      if (this.supabase.isConnected()) {
        try {
          if (await this.supabase.hasPendingEscalation(activeSessionStr)) {
            return {
              kind: "done",
              result: this.errorResponse(
                "POLICY_DENIED",
                "Session already has a pending escalation in SUPABASE_BRIDGE"
              ),
            };
          }
        } catch {
          // Proceed to Step B / reachability handling
        }
      }

      // Forward target request without PAYMENT-SIGNATURE
      const forwardInit: RequestInit = {
        method,
        headers: {
          "content-type": "application/json",
        },
      };
      if (method === "POST" && req.body !== undefined) {
        forwardInit.body = JSON.stringify(req.body);
      }

      let targetRes: Response;
      try {
        targetRes = await this.httpFetch(targetUrl, forwardInit);
      } catch (err) {
        return {
          kind: "done",
          result: this.errorResponse(
            "POLICY_DENIED",
            `Upstream target unreachable: ${err instanceof Error ? err.message : String(err)}`
          ),
        };
      }

      // Non-402 pass-through (sec-05)
      if (targetRes.status !== 402) {
        const contentType = targetRes.headers.get("content-type") ?? "";
        const data = contentType.includes("application/json")
          ? await targetRes.json()
          : await targetRes.text();
        return {
          kind: "done",
          result: {
            httpStatus: 200,
            body: {
              ok: true,
              status: 200,
              data,
            },
          },
        };
      }

      // Parse HTTP 402 PAYMENT-REQUIRED
      const prHeader = targetRes.headers.get(X402_HEADERS.PAYMENT_REQUIRED);
      const paymentRequired = prHeader ? decodePaymentRequiredHeader(prHeader) : null;
      if (!paymentRequired) {
        return {
          kind: "done",
          result: this.errorResponse(
            "V12_EXPLOIT_BLOCKED",
            "HTTP 402 missing or malformed Base64 PAYMENT-REQUIRED header"
          ),
        };
      }

      // Step A — Schema & Asset Guard (sec-05 Step A)
      const stepA = validateStepASchemaAndAsset(paymentRequired, sessionPubkey);
      if (!stepA.ok) {
        await this.supabase.insertPaymentEvent({
          vault_pda: vaultPda,
          session_pda: activeSessionStr,
          status: "blocked",
          event_kind: "v12_blocked",
          amount_atomic: "0",
          origin_url: targetUrl,
          merchant_label: urlCheck.url.host,
          pay_to_pubkey: paymentRequired.accepts?.[0]?.payTo ?? "",
          v12_exploit: "none",
          error_code: "V12_EXPLOIT_BLOCKED",
          tx_sig: null,
          raw_payment_required: paymentRequired,
          agent_task: agentTask,
          agent_referrer_url: agentReferrerUrl,
        });
        return {
          kind: "done",
          result: this.errorResponse("V12_EXPLOIT_BLOCKED", stepA.reason),
        };
      }

      // Step B — Blind-Mode Safety Brake (Pre-Spend)
      if (!this.supabase.isConnected()) {
        await this.supabase.checkReachability();
      }
      if (this.supabase.isBlindModeBrakeTripped()) {
        return {
          kind: "done",
          result: this.errorResponse(
            "AUDIT_UNAVAILABLE",
            "Blind-mode safety brake tripped: 3 consecutive unlogged payments reached while SUPABASE_BRIDGE is offline"
          ),
        };
      }

      // Ensure agent_usdc_ata + SPL Delegate exist before simulation/payment
      const agentUsdcAta = deriveAssociatedTokenAddressSync(
        sessionPubkey,
        DEVNET_USDC_MINT
      ).toBase58();
      await this.solana.ensureAgentAtaAndDelegate({
        policyVaultPda: vaultPda,
        sessionKeypair,
      });

      const vaultState = this.watcher.getWatchedVault(vaultPda);
      const siwxHeader = decodeSiwxHeader(targetRes.headers.get(X402_HEADERS.SIGN_IN_WITH_X));
      const recentBlockhash = await this.solana.getFreshRecentBlockhash();

      // Step C — V12 Static Checks & Preflight drip_exact Simulation
      const v12Check = runV12StaticChecks({
        targetUrl,
        paymentRequired,
        siwxHeader,
        sessionPubkey,
        feePayerPubkey: stepA.feePayerPubkey,
        payToPubkey: stepA.payToPubkey,
        amountAtomic: stepA.amountAtomic,
        recentBlockhash,
        demoRedTeamMode: vaultState?.demoRedTeamMode ?? false,
      });

      const simResult = await this.solana.simulateDripExact({
        policyVaultPda: vaultPda,
        sessionPda: activeSessionStr,
        sessionPubkey,
        vaultTokenAccount: vaultAcct.vaultTokenAccount.toBase58(),
        agentTokenAccount: agentUsdcAta,
        amount: stepA.amountAtomic,
        payTo: stepA.payToPubkey,
      });

      const merchantLabel = await this.supabase.resolveMerchantLabel(
        vaultPda,
        stepA.payToPubkey,
        targetUrl
      );

      // Fail-closed non-overrideable simulation errors when V12 is clean
      if (v12Check.v12Exploit === "none" && !simResult.ok && simResult.violation.immediateRejectErrorCode) {
        const rejCode = simResult.violation.immediateRejectErrorCode;
        const errLabel = simResult.violation.immediateErrorCodeLabel ?? rejCode;
        await this.supabase.insertPaymentEvent({
          vault_pda: vaultPda,
          session_pda: activeSessionStr,
          status: "blocked",
          event_kind: rejCode === "SESSION_KILLED" ? "killed" : "policy_blocked",
          amount_atomic: stepA.amountAtomic.toString(),
          origin_url: targetUrl,
          merchant_label: merchantLabel,
          pay_to_pubkey: stepA.payToPubkey,
          v12_exploit: "none",
          error_code: errLabel,
          tx_sig: null,
          raw_payment_required: paymentRequired,
          agent_task: agentTask,
          agent_referrer_url: agentReferrerUrl,
        });
        return {
          kind: "done",
          result: this.errorResponse(rejCode, simResult.violation.simErrorCode),
        };
      }

      // FAST PATH: Clean V12 + Simulation Passed
      if (v12Check.v12Exploit === "none" && simResult.ok) {
        let dripTxSig: string;
        try {
          dripTxSig = await this.solana.executeDripExact({
            policyVaultPda: vaultPda,
            sessionPda: activeSessionStr,
            sessionKeypair,
            vaultTokenAccount: vaultAcct.vaultTokenAccount.toBase58(),
            agentTokenAccount: agentUsdcAta,
            amount: stepA.amountAtomic,
            payTo: stepA.payToPubkey,
          });
        } catch (err) {
          return {
            kind: "done",
            result: this.errorResponse(
              "POLICY_DENIED",
              `drip_exact execution rejected: ${err instanceof Error ? err.message : String(err)}`
            ),
          };
        }

        // Partially sign Path 1 TransferChecked (0.00 SOL sessionKeypair)
        v12Check.unsignedTx.partialSign(sessionKeypair);
        const paymentSigHeader = encodePaymentSignatureHeader({
          resource: paymentRequired.resource,
          accepted: stepA.accepted,
          signedTx: v12Check.unsignedTx,
        });

        let settleRes: Response;
        try {
          settleRes = await this.httpFetch(targetUrl, {
            method,
            headers: {
              "content-type": "application/json",
              [X402_HEADERS.PAYMENT_SIGNATURE]: paymentSigHeader,
            },
            body: method === "POST" && req.body !== undefined ? JSON.stringify(req.body) : undefined,
          });
        } catch (err) {
          await this.supabase.insertPaymentEvent({
            vault_pda: vaultPda,
            session_pda: activeSessionStr,
            status: "blocked",
            event_kind: "policy_blocked",
            amount_atomic: stepA.amountAtomic.toString(),
            origin_url: targetUrl,
            merchant_label: merchantLabel,
            pay_to_pubkey: stepA.payToPubkey,
            v12_exploit: "none",
            error_code: "MERCHANT_SETTLEMENT_STALLED",
            tx_sig: dripTxSig,
            raw_payment_required: paymentRequired,
            agent_task: agentTask,
            agent_referrer_url: agentReferrerUrl,
          });
          return {
            kind: "done",
            result: this.errorResponse(
              "POLICY_DENIED",
              `Merchant settlement failed after drip (${err instanceof Error ? err.message : String(err)}); residual dust sweepable via kill_session`
            ),
          };
        }

        if (settleRes.status !== 200) {
          // e.g. ?stall=true returns 503 leaving 10000 atomic USDC dust in agent ATA
          await this.supabase.insertPaymentEvent({
            vault_pda: vaultPda,
            session_pda: activeSessionStr,
            status: "blocked",
            event_kind: "policy_blocked",
            amount_atomic: stepA.amountAtomic.toString(),
            origin_url: targetUrl,
            merchant_label: merchantLabel,
            pay_to_pubkey: stepA.payToPubkey,
            v12_exploit: "none",
            error_code: "MERCHANT_SETTLEMENT_STALLED",
            tx_sig: dripTxSig,
            raw_payment_required: paymentRequired,
            agent_task: agentTask,
            agent_referrer_url: agentReferrerUrl,
          });
          return {
            kind: "done",
            result: this.errorResponse(
              "POLICY_DENIED",
              `Merchant returned HTTP ${settleRes.status} post-drip; residual dust in agent ATA is sweepable via kill_session`
            ),
          };
        }

        const prRespHeader = settleRes.headers.get(X402_HEADERS.PAYMENT_RESPONSE);
        let settlementTxSig = dripTxSig;
        if (prRespHeader) {
          try {
            const parsedResp = JSON.parse(
              Buffer.from(prRespHeader, "base64").toString("utf8")
            ) as PaymentResponsePayload;
            if (parsedResp.transaction) {
              settlementTxSig = parsedResp.transaction;
            }
          } catch {
            // Retain dripTxSig
          }
        }

        const data = (await settleRes.json()) as unknown;
        const vaultTokenSnap = await this.solana.getTokenAccountInfo(
          vaultAcct.vaultTokenAccount.toBase58()
        );

        await this.supabase.insertPaymentEvent({
          vault_pda: vaultPda,
          session_pda: activeSessionStr,
          status: "paid",
          event_kind: "paid",
          amount_atomic: stepA.amountAtomic.toString(),
          origin_url: targetUrl,
          merchant_label: merchantLabel,
          pay_to_pubkey: stepA.payToPubkey,
          v12_exploit: "none",
          error_code: null,
          tx_sig: settlementTxSig,
          raw_payment_required: paymentRequired,
          agent_task: agentTask,
          agent_referrer_url: agentReferrerUrl,
        });

        return {
          kind: "done",
          result: {
            httpStatus: 200,
            body: {
              ok: true,
              status: 200,
              data,
              payment: {
                amountAtomic: stepA.amountAtomic.toString(),
                txSignature: settlementTxSig,
                vaultRemainingAtomic: vaultTokenSnap.amount.toString(),
              },
            },
          },
        };
      }

      // OUT-OF-POLICY ESCALATION PATH
      const bridgeReachable = await this.supabase.checkReachability();
      if (!bridgeReachable) {
        return {
          kind: "done",
          result: this.errorResponse(
            "AUDIT_UNAVAILABLE",
            "SUPABASE_BRIDGE unreachable during out-of-policy escalation; failing closed"
          ),
        };
      }

      // sec-12 & sec-15: reason_code = 4 whenever v12Exploit !== 'none'
      const reasonCode =
        v12Check.v12Exploit !== "none" ? 4 : simResult.ok ? 0 : simResult.violation.reasonCode;
      const v12Code = v12ExploitToCode(v12Check.v12Exploit);
      const simErrorCode =
        v12Check.v12Exploit === "approve_checked_spoof"
          ? "V12_APPROVE_CHECKED_SPOOF"
          : v12Check.v12Exploit === "siwx_origin_mismatch"
            ? "V12_SIWX_ORIGIN_MISMATCH"
            : simResult.ok
              ? "PolicyViolation::PolicyBlocked"
              : simResult.violation.simErrorCode;

      const onChainEsc = await this.solana.submitRequestEscalation({
        policyVaultPda: vaultPda,
        sessionPda: activeSessionStr,
        sessionKeypair,
        nonce: sessionAcct.nonce,
        amount: stepA.amountAtomic,
        payTo: stepA.payToPubkey,
        reasonCode,
        v12Exploit: v12Code,
      });

      const isAllowlisted = vaultAcct.allowlist
        .slice(0, vaultAcct.allowlistLen)
        .some((entry) => entry.isEnabled && entry.payTo.toBase58() === stepA.payToPubkey);

      const bridgeSettings = await this.supabase.getVaultSettings(vaultPda);
      const holdWindowSec = bridgeSettings?.holdWindowSec ?? DEFAULT_HOLD_WINDOW_SEC;
      const expiresAtIso = new Date(Date.now() + holdWindowSec * 1000).toISOString();

      const escRow = await this.supabase.insertEscalation({
        vault_pda: vaultPda,
        session_pda: activeSessionStr,
        escalation_pda: onChainEsc.escalationPda,
        escalation_nonce: onChainEsc.nonce.toString(),
        amount_atomic: stepA.amountAtomic.toString(),
        origin_url: targetUrl,
        pay_to_pubkey: stepA.payToPubkey,
        is_allowlisted: isAllowlisted,
        facilitator_label: DEFAULT_FACILITATOR_LABEL,
        sim_error_code: simErrorCode,
        v12_exploit: v12Check.v12Exploit,
        raw_payment_required: paymentRequired,
        agent_task: agentTask,
        agent_referrer_url: agentReferrerUrl,
        prompt_injection_vector: v12Check.reason,
        preflight_sim_log: !simResult.ok ? simResult.logs.join("\n") : null,
        expires_at: expiresAtIso,
      });

      this.watcher.registerEscalationWatch(onChainEsc.escalationPda, {
        escalationId: escRow.id,
        vaultPda,
        sessionPda: activeSessionStr,
      });

      return {
        kind: "hold",
        escalationId: escRow.id,
        escalationPda: onChainEsc.escalationPda,
        v12Exploit: v12Check.v12Exploit,
        amountAtomic: stepA.amountAtomic,
        payToPubkey: stepA.payToPubkey,
        merchantLabel,
        feePayerPubkey: stepA.feePayerPubkey,
        paymentRequired,
        expiresAtIso,
      };
    });

    if (mutexOutcome.kind === "done") {
      return mutexOutcome.result;
    }

    // 3. Await dual hold listeners (mutex is released while waiting!)
    const resolution = await this.holdCoordinator.waitForDecision({
      escalationId: mutexOutcome.escalationId,
      escalationPda: mutexOutcome.escalationPda,
      sessionPda: activeSessionStr,
      vaultPda,
      v12Exploit: mutexOutcome.v12Exploit,
      initialExpiresAtIso: mutexOutcome.expiresAtIso,
      solana: this.solana,
      supabase: this.supabase,
    });

    this.watcher.unregisterEscalationWatch(mutexOutcome.escalationPda);

    if (resolution.outcome === "denied") {
      await this.supabase.updateEscalationTerminal(mutexOutcome.escalationId, {
        status: "denied",
      });
      const isV12 = mutexOutcome.v12Exploit !== "none";
      const code: ProxyErrorCode = isV12 ? "V12_EXPLOIT_BLOCKED" : "POLICY_DENIED";
      await this.supabase.insertPaymentEvent({
        vault_pda: vaultPda,
        session_pda: activeSessionStr,
        status: "blocked",
        event_kind: isV12 ? "v12_blocked" : "denied",
        amount_atomic: mutexOutcome.amountAtomic.toString(),
        origin_url: targetUrl,
        merchant_label: mutexOutcome.merchantLabel,
        pay_to_pubkey: mutexOutcome.payToPubkey,
        v12_exploit: mutexOutcome.v12Exploit,
        error_code: code,
        tx_sig: null,
        raw_payment_required: mutexOutcome.paymentRequired,
        agent_task: agentTask,
        agent_referrer_url: agentReferrerUrl,
      });
      return this.errorResponse(
        code,
        isV12 ? "V12 protocol violation denied by owner" : "Payment escalation denied by owner",
        mutexOutcome.escalationId
      );
    }

    if (resolution.outcome === "killed") {
      await this.supabase.updateEscalationTerminal(mutexOutcome.escalationId, {
        status: "killed",
        resolution_tx_sig: resolution.txSig,
      });
      await this.supabase.insertPaymentEvent({
        vault_pda: vaultPda,
        session_pda: activeSessionStr,
        status: "blocked",
        event_kind: "killed",
        amount_atomic: mutexOutcome.amountAtomic.toString(),
        origin_url: targetUrl,
        merchant_label: mutexOutcome.merchantLabel,
        pay_to_pubkey: mutexOutcome.payToPubkey,
        v12_exploit: mutexOutcome.v12Exploit,
        // sec-15 Flow 3: standardized without "403 " prefix
        error_code: "SESSION_KILLED",
        tx_sig: resolution.txSig,
        raw_payment_required: mutexOutcome.paymentRequired,
        agent_task: agentTask,
        agent_referrer_url: agentReferrerUrl,
      });
      return this.errorResponse(
        "SESSION_KILLED",
        "SessionKey killed while escalation was pending",
        mutexOutcome.escalationId
      );
    }

    if (resolution.outcome === "expired") {
      await this.supabase.updateEscalationTerminal(mutexOutcome.escalationId, {
        status: "expired",
      });
      await this.supabase.insertPaymentEvent({
        vault_pda: vaultPda,
        session_pda: activeSessionStr,
        status: "blocked",
        event_kind: "expired",
        amount_atomic: mutexOutcome.amountAtomic.toString(),
        origin_url: targetUrl,
        merchant_label: mutexOutcome.merchantLabel,
        pay_to_pubkey: mutexOutcome.payToPubkey,
        v12_exploit: mutexOutcome.v12Exploit,
        error_code: "ESCALATION_TIMEOUT",
        tx_sig: null,
        raw_payment_required: mutexOutcome.paymentRequired,
        agent_task: agentTask,
        agent_referrer_url: agentReferrerUrl,
      });
      return this.errorResponse(
        "ESCALATION_TIMEOUT",
        "Biometric hold window expired (monotonic ceiling reached); payment aborted",
        mutexOutcome.escalationId
      );
    }

    // resolution.outcome === "overridden"
    if (mutexOutcome.v12Exploit !== "none") {
      return this.errorResponse(
        "V12_EXPLOIT_BLOCKED",
        "Biometric override strictly forbidden on V12 protocol violation",
        mutexOutcome.escalationId
      );
    }

    return this.mutex.withLock(activeSessionStr, async () => {
      // Fresh recentBlockhash after human hold wait (sec-05, sec-15 Flow 2 Branch 2B)
      const freshBlockhash = await this.solana.getFreshRecentBlockhash();
      const tx = buildUnsignedPath1Transaction({
        sessionPubkey,
        feePayerPubkey: mutexOutcome.feePayerPubkey,
        payToPubkey: mutexOutcome.payToPubkey,
        amountAtomic: mutexOutcome.amountAtomic,
        recentBlockhash: freshBlockhash,
        forceApproveCheckedSpoof: false,
      });
      tx.partialSign(sessionKeypair);

      const accepted = mutexOutcome.paymentRequired.accepts[0]!;
      const sigHeader = encodePaymentSignatureHeader({
        resource: mutexOutcome.paymentRequired.resource,
        accepted,
        signedTx: tx,
      });

      let settleRes: Response;
      try {
        settleRes = await this.httpFetch(targetUrl, {
          method,
          headers: {
            "content-type": "application/json",
            [X402_HEADERS.PAYMENT_SIGNATURE]: sigHeader,
          },
          body: method === "POST" && req.body !== undefined ? JSON.stringify(req.body) : undefined,
        });
      } catch (err) {
        await this.supabase.updateEscalationTerminal(mutexOutcome.escalationId, {
          status: "overridden",
          resolution_tx_sig: resolution.txSig,
        });
        await this.supabase.insertPaymentEvent({
          vault_pda: vaultPda,
          session_pda: activeSessionStr,
          status: "blocked",
          event_kind: "policy_blocked",
          amount_atomic: mutexOutcome.amountAtomic.toString(),
          origin_url: targetUrl,
          merchant_label: mutexOutcome.merchantLabel,
          pay_to_pubkey: mutexOutcome.payToPubkey,
          v12_exploit: "none",
          error_code: "POLICY_DENIED",
          tx_sig: resolution.txSig,
          raw_payment_required: mutexOutcome.paymentRequired,
          agent_task: agentTask,
          agent_referrer_url: agentReferrerUrl,
        });
        return this.errorResponse(
          "POLICY_DENIED",
          `Post-override settlement failed (${err instanceof Error ? err.message : String(err)}); recoverable via kill_session`,
          mutexOutcome.escalationId
        );
      }

      if (settleRes.status !== 200) {
        await this.supabase.updateEscalationTerminal(mutexOutcome.escalationId, {
          status: "overridden",
          resolution_tx_sig: resolution.txSig,
        });
        await this.supabase.insertPaymentEvent({
          vault_pda: vaultPda,
          session_pda: activeSessionStr,
          status: "blocked",
          event_kind: "policy_blocked",
          amount_atomic: mutexOutcome.amountAtomic.toString(),
          origin_url: targetUrl,
          merchant_label: mutexOutcome.merchantLabel,
          pay_to_pubkey: mutexOutcome.payToPubkey,
          v12_exploit: "none",
          error_code: "POLICY_DENIED",
          tx_sig: resolution.txSig,
          raw_payment_required: mutexOutcome.paymentRequired,
          agent_task: agentTask,
          agent_referrer_url: agentReferrerUrl,
        });
        return this.errorResponse(
          "POLICY_DENIED",
          `Merchant returned HTTP ${settleRes.status} after override; recoverable via kill_session`,
          mutexOutcome.escalationId
        );
      }

      const prRespHeader = settleRes.headers.get(X402_HEADERS.PAYMENT_RESPONSE);
      let finalTxSig = resolution.txSig ?? "";
      if (prRespHeader) {
        try {
          const parsedResp = JSON.parse(
            Buffer.from(prRespHeader, "base64").toString("utf8")
          ) as PaymentResponsePayload;
          if (parsedResp.transaction) {
            finalTxSig = parsedResp.transaction;
          }
        } catch {
          // Keep resolution.txSig
        }
      }

      const data = (await settleRes.json()) as unknown;
      const vaultTokenSnap = await this.solana.getTokenAccountInfo(
        vaultAcct.vaultTokenAccount.toBase58()
      );

      await this.supabase.updateEscalationTerminal(mutexOutcome.escalationId, {
        status: "overridden",
        resolution_tx_sig: resolution.txSig ?? finalTxSig,
      });

      await this.supabase.insertPaymentEvent({
        vault_pda: vaultPda,
        session_pda: activeSessionStr,
        status: "paid",
        event_kind: "overridden",
        amount_atomic: mutexOutcome.amountAtomic.toString(),
        origin_url: targetUrl,
        merchant_label: mutexOutcome.merchantLabel,
        pay_to_pubkey: mutexOutcome.payToPubkey,
        v12_exploit: "none",
        error_code: null,
        tx_sig: finalTxSig,
        raw_payment_required: mutexOutcome.paymentRequired,
        agent_task: agentTask,
        agent_referrer_url: agentReferrerUrl,
      });

      return {
        httpStatus: 200,
        body: {
          ok: true,
          status: 200,
          data,
          payment: {
            amountAtomic: mutexOutcome.amountAtomic.toString(),
            txSignature: finalTxSig,
            vaultRemainingAtomic: vaultTokenSnap.amount.toString(),
          },
        },
      };
    });
  }
}
