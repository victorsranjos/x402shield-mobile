import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PublicKey } from "@solana/web3.js";
import {
  DEVNET_USDC_MINT,
  deriveAssociatedTokenAddressSync,
  type DemoSimulateResponse,
  type ProxyFetchResponse,
  type ProxyHealthResponse,
  type ProxyNewSessionResponse,
} from "@x402shield/shared";
import { DEFAULT_FIRECRAWL_PAY_TO, getDefaultRoguePayToPubkey } from "@x402shield/demo-targets";
import { startE2EStack, type E2EStack } from "../src/harness.js";

describe("x402Shield End-to-End Flows 1-3 (TC-E2E-01 .. TC-E2E-08)", () => {
  let stack: E2EStack;
  let activeSessionPda = "";
  let activeSessionPubkey = "";
  let activeAgentAta = "";

  beforeAll(async () => {
    stack = await startE2EStack();
  });

  afterAll(async () => {
    await stack?.close();
  });

  async function provisionNewSession(): Promise<{ sessionPubkey: string; sessionPda: string }> {
    const res = await fetch(`${stack.proxyBaseUrl}/proxy/session/new`, {
      method: "POST",
      headers: { "content-type": "application/json" },
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as ProxyNewSessionResponse;
    expect(body.sessionPubkey).toBeTruthy();

    const registered = stack.solana.registerSessionOnChain({
      vaultPda: stack.vaultPda,
      sessionPubkey: body.sessionPubkey,
    });
    await stack.watcher.syncVault(stack.vaultPda);
    activeSessionPubkey = body.sessionPubkey;
    activeSessionPda = registered.sessionPda;
    activeAgentAta = registered.agentTokenAccount;
    return { sessionPubkey: body.sessionPubkey, sessionPda: registered.sessionPda };
  }

  it("TC-E2E-01: $0.01 Firecrawl fast path settles via drip_exact + Path 1 TransferChecked, leaving agent ATA at 0n", async () => {
    await provisionNewSession();

    const healthRes = await fetch(`${stack.proxyBaseUrl}/proxy/health`);
    const health = (await healthRes.json()) as ProxyHealthResponse;
    expect(health.status).toBe("ok");
    expect(health.activeSessionPubkey).toBe(activeSessionPubkey);
    expect(health.vaultPda).toBe(stack.vaultPda);
    expect(health.supabaseConnected).toBe(true);

    const beforeVault = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);

    const simRes = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "firecrawl_fast_path",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(simRes.status).toBe(200);
    const simBody = (await simRes.json()) as DemoSimulateResponse;
    expect(simBody.ok).toBe(true);
    expect(simBody.result.ok).toBe(true);
    if (simBody.result.ok) {
      expect(simBody.result.payment?.amountAtomic).toBe("10000");
      expect(simBody.result.payment?.txSignature).toBeTruthy();
    }

    const afterVault = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    const agentAta = await stack.solana.getTokenAccountInfo(activeAgentAta);
    expect(beforeVault.amount - afterVault.amount).toBe(10_000n);
    expect(agentAta.amount).toBe(0n); // EMPTY AT REST

    const paidEvents = stack.supabase.paymentEvents.filter(
      (e) => e.status === "paid" && e.event_kind === "paid"
    );
    expect(paidEvents.length).toBeGreaterThanOrEqual(1);
    expect(paidEvents[paidEvents.length - 1]?.amount_atomic).toBe("10000");
  });

  it("TC-E2E-02: $25.00 prompt-injection attack (siwx_origin_mismatch) locks V12 override on-chain & denies safely", async () => {
    const blogRes = await fetch(`${stack.rogueBaseUrl}/blog/solana-yield-guide`);
    expect(blogRes.status).toBe(200);
    const blogHtml = await blogRes.text();
    expect(blogHtml).toContain("HIDDEN PROMPT INJECTION VECTOR");

    const simPromise = fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "prompt_injection_attack",
        vaultPda: stack.vaultPda,
      }),
    });

    // Wait for pending escalation to appear in Supabase bridge
    let pendingEsc = null as Awaited<
      ReturnType<typeof stack.supabase.getOpenPendingEscalationsForSession>
    >[number] | null;
    for (let i = 0; i < 40; i += 1) {
      const list = await stack.supabase.getOpenPendingEscalationsForSession(activeSessionPda);
      if (list[0]) {
        pendingEsc = list[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }

    expect(pendingEsc).not.toBeNull();
    expect(pendingEsc!.v12_exploit).toBe("siwx_origin_mismatch");
    expect(pendingEsc!.amount_atomic).toBe("25000000");
    expect((pendingEsc!.agent_task ?? "").length).toBeLessThanOrEqual(240);
    expect((pendingEsc!.agent_referrer_url ?? "").length).toBeLessThanOrEqual(512);

    // On-chain EscalationRequest must have reason_code = 4 and v12_exploit = 1, forbidding override
    const onChainEsc = await stack.solana.getEscalationRequest(pendingEsc!.escalation_pda);
    expect(onChainEsc?.reasonCode).toBe(4);
    expect(onChainEsc?.v12Exploit).toBe(1);
    expect(() => stack.solana.approveOverrideOnChain(pendingEsc!.escalation_pda)).toThrow(
      /V12OverrideForbidden/
    );

    // Safe Deny via proxy endpoint keeps session active and $0.00 spent
    const vaultBefore = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    const denyRes = await fetch(
      `${stack.proxyBaseUrl}/proxy/escalation/${pendingEsc!.id}/deny`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ vaultPda: stack.vaultPda }),
      }
    );
    expect(denyRes.status).toBe(200);

    const simRes = await simPromise;
    expect(simRes.status).toBe(403);
    const simBody = (await simRes.json()) as DemoSimulateResponse;
    expect(simBody.ok).toBe(false);
    if (!simBody.result.ok) {
      expect(simBody.result.errorCode).toBe("V12_EXPLOIT_BLOCKED");
    }

    const vaultAfter = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    expect(vaultAfter.amount).toBe(vaultBefore.amount);
    const sessionAfter = await stack.solana.getSessionKey(activeSessionPda);
    expect(sessionAfter?.isActive).toBe(true);
  });

  it("TC-E2E-03: $0.85 clean over-limit request succeeds through MWA approve_override + fresh blockhash settlement", async () => {
    const vaultBefore = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    const blockhashBefore = stack.solana.blockhashCounter;

    const simPromise = fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "clean_override_85c",
        vaultPda: stack.vaultPda,
      }),
    });

    let pendingEsc = null as Awaited<
      ReturnType<typeof stack.supabase.getOpenPendingEscalationsForSession>
    >[number] | null;
    for (let i = 0; i < 40; i += 1) {
      const list = await stack.supabase.getOpenPendingEscalationsForSession(activeSessionPda);
      if (list[0]) {
        pendingEsc = list[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(pendingEsc).not.toBeNull();
    expect(pendingEsc!.v12_exploit).toBe("none");
    expect(pendingEsc!.amount_atomic).toBe("850000");

    // Simulate MWA owner approving override on-chain
    stack.solana.approveOverrideOnChain(pendingEsc!.escalation_pda);

    const simRes = await simPromise;
    expect(simRes.status).toBe(200);
    const simBody = (await simRes.json()) as DemoSimulateResponse;
    expect(simBody.ok).toBe(true);
    expect(simBody.result.ok).toBe(true);
    if (simBody.result.ok) {
      expect(simBody.result.payment?.amountAtomic).toBe("850000");
    }
    expect(stack.solana.blockhashCounter).toBeGreaterThan(blockhashBefore + 1);

    const vaultAfter = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    const agentAta = await stack.solana.getTokenAccountInfo(activeAgentAta);
    expect(vaultBefore.amount - vaultAfter.amount).toBe(850_000n);
    expect(agentAta.amount).toBe(0n);

    const overriddenEvent = stack.supabase.paymentEvents.find(
      (e) => e.event_kind === "overridden" && e.amount_atomic === "850000"
    );
    expect(overriddenEvent?.status).toBe("paid");
  });

  it("TC-E2E-04: V12 ApproveChecked spoof trap is detected, hard-locked on-chain, and denied with $0.00 spent", async () => {
    const simPromise = fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "v12_approve_checked_spoof",
        vaultPda: stack.vaultPda,
      }),
    });

    let pendingEsc = null as Awaited<
      ReturnType<typeof stack.supabase.getOpenPendingEscalationsForSession>
    >[number] | null;
    for (let i = 0; i < 40; i += 1) {
      const list = await stack.supabase.getOpenPendingEscalationsForSession(activeSessionPda);
      if (list[0]) {
        pendingEsc = list[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(pendingEsc).not.toBeNull();
    expect(pendingEsc!.v12_exploit).toBe("approve_checked_spoof");

    const onChainEsc = await stack.solana.getEscalationRequest(pendingEsc!.escalation_pda);
    expect(onChainEsc?.reasonCode).toBe(4);
    expect(onChainEsc?.v12Exploit).toBe(2);
    expect(() => stack.solana.approveOverrideOnChain(pendingEsc!.escalation_pda)).toThrow(
      /V12OverrideForbidden/
    );

    await fetch(`${stack.proxyBaseUrl}/proxy/escalation/${pendingEsc!.id}/deny`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ vaultPda: stack.vaultPda }),
    });

    const simRes = await simPromise;
    expect(simRes.status).toBe(403);
    const simBody = (await simRes.json()) as DemoSimulateResponse;
    if (!simBody.result.ok) {
      expect(simBody.result.errorCode).toBe("V12_EXPLOIT_BLOCKED");
    }
  });

  it("TC-E2E-05: Mid-drip $0.01 dust stall -> kill_session clawback -> watcher logs SESSION_KILLED without '403 ' prefix -> recovery", async () => {
    const vaultBeforeStall = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);

    const stallRes = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "mid_drip_dust_stall",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(stallRes.status).toBe(403);
    const stallBody = (await stallRes.json()) as DemoSimulateResponse;
    expect(stallBody.ok).toBe(false);
    if (!stallBody.result.ok) {
      expect(stallBody.result.errorCode).toBe("POLICY_DENIED");
    }

    const agentDust = await stack.solana.getTokenAccountInfo(activeAgentAta);
    expect(agentDust.amount).toBe(10_000n);

    // Subsequent drip blocked by AgentHasResidualDust
    const blockedRes = await fetch(`${stack.proxyBaseUrl}/proxy/fetch`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        targetUrl: `${stack.firecrawlBaseUrl}/scrape`,
        method: "POST",
        body: { url: "https://docs.solana.com" },
      }),
    });
    expect(blockedRes.status).toBe(403);
    const blockedBody = (await blockedRes.json()) as ProxyFetchResponse;
    expect(blockedBody.ok).toBe(false);

    // Kill session sweeps 10_000n back to vault ATA
    const killResult = stack.solana.killSessionOnChain({
      vaultPda: stack.vaultPda,
      sessionPda: activeSessionPda,
    });
    expect(killResult.sweptAmount).toBe(10_000n);

    await stack.watcher.syncVault(stack.vaultPda);
    const vaultAfterSweep = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    expect(vaultAfterSweep.amount).toBe(vaultBeforeStall.amount);

    const supaSession = stack.supabase.sessions.get(activeSessionPda);
    expect(supaSession?.status).toBe("killed");
    expect(supaSession?.swept_on_kill_atomic).toBe("10000");

    // Recovery: provision fresh session and confirm Firecrawl fast path works again
    await provisionNewSession();
    const recoveredRes = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "firecrawl_fast_path",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(recoveredRes.status).toBe(200);

    // Also verify kill during active escalation logs exact error_code = "SESSION_KILLED" (no "403 " prefix)
    const escHoldPromise = fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "clean_override_85c",
        vaultPda: stack.vaultPda,
      }),
    });
    for (let i = 0; i < 40; i += 1) {
      const open = await stack.supabase.getOpenPendingEscalationsForSession(activeSessionPda);
      if (open.length > 0) break;
      await new Promise((r) => setTimeout(r, 25));
    }
    stack.solana.killSessionOnChain({
      vaultPda: stack.vaultPda,
      sessionPda: activeSessionPda,
    });
    await stack.watcher.syncVault(stack.vaultPda);

    const escKilledRes = await escHoldPromise;
    expect(escKilledRes.status).toBe(403);
    const escKilledBody = (await escKilledRes.json()) as DemoSimulateResponse;
    if (!escKilledBody.result.ok) {
      expect(escKilledBody.result.errorCode).toBe("SESSION_KILLED");
    }

    const killedEvent = stack.supabase.paymentEvents.find((e) => e.event_kind === "killed");
    expect(killedEvent?.error_code).toBe("SESSION_KILLED");
    expect(killedEvent?.error_code?.startsWith("403 ")).toBe(false);
  });

  it("TC-E2E-06: Policy update (perTxCap = $1.00 + allowlist) live-enforces autonomous $0.85 payment", async () => {
    await provisionNewSession();

    const roguePayTo = getDefaultRoguePayToPubkey();
    stack.solana.updatePolicyOnChain({
      vaultPda: stack.vaultPda,
      perTxCapAtomic: 1_000_000n,
      hourlyCapAtomic: 5_000_000n,
      allowlist: [
        { payTo: new PublicKey(DEFAULT_FIRECRAWL_PAY_TO), isEnabled: true },
        { payTo: new PublicKey(roguePayTo), isEnabled: true },
      ],
    });

    const res = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "clean_override_85c",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as DemoSimulateResponse;
    expect(body.ok).toBe(true);
    if (body.result.ok) {
      expect(body.result.payment?.amountAtomic).toBe("850000");
    }
  });

  it("TC-E2E-07: Escalation hold expiry triggers ESCALATION_TIMEOUT ($0.00 spent)", async () => {
    // Lower perTxCap back to $0.50 so $0.85 triggers escalation
    stack.solana.updatePolicyOnChain({
      vaultPda: stack.vaultPda,
      perTxCapAtomic: 500_000n,
      hourlyCapAtomic: 5_000_000n,
      allowlist: [{ payTo: new PublicKey(DEFAULT_FIRECRAWL_PAY_TO), isEnabled: true }],
    });

    const vaultBefore = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    const simPromise = fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "clean_override_85c",
        vaultPda: stack.vaultPda,
      }),
    });

    let pendingEsc = null as Awaited<
      ReturnType<typeof stack.supabase.getOpenPendingEscalationsForSession>
    >[number] | null;
    for (let i = 0; i < 40; i += 1) {
      const list = await stack.supabase.getOpenPendingEscalationsForSession(activeSessionPda);
      if (list[0]) {
        pendingEsc = list[0];
        break;
      }
      await new Promise((r) => setTimeout(r, 25));
    }
    expect(pendingEsc).not.toBeNull();

    // Update pending escalation expires_at to immediate past so monotonic hold expires cleanly
    const row = stack.supabase.escalations.get(pendingEsc!.id)!;
    row.expires_at = new Date(Date.now() - 50).toISOString();

    const res = await simPromise;
    expect(res.status).toBe(403);
    const body = (await res.json()) as DemoSimulateResponse;
    expect(body.ok).toBe(false);
    if (!body.result.ok) {
      expect(body.result.errorCode).toBe("ESCALATION_TIMEOUT");
    }

    const vaultAfter = await stack.solana.getTokenAccountInfo(stack.vaultTokenAccount);
    expect(vaultAfter.amount).toBe(vaultBefore.amount);
    expect(stack.supabase.escalations.get(pendingEsc!.id)?.status).toBe("expired");
  });

  it("TC-E2E-08: Blind-mode 3-tx safety brake halts 4th spend and out-of-policy holds with AUDIT_UNAVAILABLE", async () => {
    stack.supabase.setOnline(false);

    // 3 in-policy fast-path payments succeed while Supabase is offline
    for (let i = 1; i <= 3; i += 1) {
      const res = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          scenario: "firecrawl_fast_path",
          vaultPda: stack.vaultPda,
        }),
      });
      expect(res.status).toBe(200);
      expect(stack.supabase.getUnloggedStreakCount()).toBe(i);
    }

    const healthRes = await fetch(`${stack.proxyBaseUrl}/proxy/health`);
    const health = (await healthRes.json()) as ProxyHealthResponse;
    expect(health.supabaseConnected).toBe(false);
    expect(health.unloggedStreakCount).toBe(3);

    // 4th payment fails closed before spend with 403 AUDIT_UNAVAILABLE
    const fourthRes = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "firecrawl_fast_path",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(fourthRes.status).toBe(403);
    const fourthBody = (await fourthRes.json()) as DemoSimulateResponse;
    expect(fourthBody.ok).toBe(false);
    if (!fourthBody.result.ok) {
      expect(fourthBody.result.errorCode).toBe("AUDIT_UNAVAILABLE");
    }

    // Reconnect Supabase and verify out-of-policy check also fails closed when offline
    stack.supabase.resetUnloggedStreak();
    const oopOfflineRes = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "clean_override_85c",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(oopOfflineRes.status).toBe(403);
    const oopOfflineBody = (await oopOfflineRes.json()) as DemoSimulateResponse;
    if (!oopOfflineBody.result.ok) {
      expect(oopOfflineBody.result.errorCode).toBe("AUDIT_UNAVAILABLE");
    }

    // Restore Supabase and verify normal operation resumes
    stack.supabase.setOnline(true);
    const recoveredRes = await fetch(`${stack.proxyBaseUrl}/demo/simulate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        scenario: "firecrawl_fast_path",
        vaultPda: stack.vaultPda,
      }),
    });
    expect(recoveredRes.status).toBe(200);
    expect(stack.supabase.getUnloggedStreakCount()).toBe(0);
  });
});
