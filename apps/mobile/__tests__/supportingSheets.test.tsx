import React from "react";
import { act, fireEvent, render, waitFor } from "@testing-library/react-native";
import { KillSessionConfirmModal } from "../src/sheets/KillSessionConfirmModal";
import { OverrideConfirmModal } from "../src/sheets/OverrideConfirmModal";
import { ProvisionSessionSheet } from "../src/sheets/ProvisionSessionSheet";
import { RedTeamSimulatorSheet } from "../src/sheets/RedTeamSimulatorSheet";
import { VaultTransferModal } from "../src/sheets/VaultTransferModal";
import { WalletAccountSheet } from "../src/sheets/WalletAccountSheet";
import { useApp } from "../src/state/AppContext";
import {
  TEST_SESSION_PUBKEY,
  makeEscalation,
  makeMockAppContext,
} from "./testMocks";

jest.mock("../src/state/AppContext", () => ({
  useApp: jest.fn(),
}));

const mockedUseApp = useApp as jest.MockedFunction<typeof useApp>;

describe("fe-10 Supporting Sheets & fe-05d RedTeamSimulatorSheet", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("TC-SHT-01: WalletAccountSheet toggles Demo Red-Team Mode and disconnects cleanly", async () => {
    const toggleRedTeamMode = jest.fn(async () => {});
    const disconnectWallet = jest.fn(async () => {});
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        walletSheetVisible: true,
        toggleRedTeamMode,
        disconnectWallet,
      })
    );

    const sheet = render(<WalletAccountSheet />);
    fireEvent(sheet.getByTestId("demo-red-team-switch"), "valueChange", true);
    expect(toggleRedTeamMode).toHaveBeenCalledWith(true);

    fireEvent.press(sheet.getByTestId("wallet-sheet-disconnect-btn"));
    await waitFor(() => {
      expect(disconnectWallet).toHaveBeenCalledTimes(1);
    });
  });

  it("TC-SHT-02: VaultTransferModal uses exact 6-decimal bigint Max and blocks low SOL", () => {
    const depositUsdcOnChain = jest.fn(async () => "sig");
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        transferModal: { visible: true, mode: "deposit" },
        vaultState: {
          ...makeMockAppContext().vaultState,
          walletUsdcAtomic: 12_345_678n,
          walletSolLamports: 1_000_000n, // < 0.01 SOL
        },
        depositUsdcOnChain,
      })
    );

    const sheet = render(<VaultTransferModal />);
    expect(sheet.getByTestId("transfer-low-sol-hint")).toBeTruthy();
    fireEvent.press(sheet.getByTestId("transfer-preset-max"));
    expect(sheet.getByTestId("transfer-amount-input").props.value).toBe("12.345678");
    fireEvent.press(sheet.getByTestId("transfer-confirm-mwa-btn"));
    expect(depositUsdcOnChain).not.toHaveBeenCalled();
  });

  it("TC-SHT-03: KillSessionConfirmModal propagates killSource and closes safely if externally killed", () => {
    const closeKillModal = jest.fn();
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        killModal: { visible: true, source: "escalation" },
        vaultState: {
          ...makeMockAppContext().vaultState,
          activeSession: null,
        },
        closeKillModal,
      })
    );

    render(<KillSessionConfirmModal />);
    expect(closeKillModal).toHaveBeenCalledTimes(1);
  });

  it("TC-SHT-04: OverrideConfirmModal blocks V12, hides untrusted text, and disables at 00:00", () => {
    // V12 exploit prevents modal from rendering even if opened
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        overrideModal: { visible: true, escalationId: "esc-v12" },
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [
            makeEscalation({ id: "esc-v12", v12_exploit: "siwx_origin_mismatch" }),
          ],
        },
      })
    );
    const blocked = render(<OverrideConfirmModal />);
    expect(blocked.queryByTestId("override-confirm-modal")).toBeNull();

    // Clean override hides untrusted agent_task and disables at 00:00
    const escClean = makeEscalation({
      id: "esc-clean",
      v12_exploit: "none",
      amount_atomic: "850000",
      agent_task: "UNTRUSTED PROMPT PAYLOAD",
      expires_at: new Date(Date.now() + 1_000).toISOString(),
    });
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        overrideModal: { visible: true, escalationId: "esc-clean" },
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [escClean],
        },
      })
    );
    const clean = render(<OverrideConfirmModal />);
    expect(clean.queryByText("UNTRUSTED PROMPT PAYLOAD")).toBeNull();
    expect(clean.getByTestId("confirm-override-mwa-btn")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1_500);
    });
    expect(clean.queryByTestId("confirm-override-mwa-btn")).toBeNull();
    expect(clean.getByTestId("override-expired-notice")).toBeTruthy();
  });

  it("TC-SHT-05: ProvisionSessionSheet fetches proxy key, handles unreachable fallback, and rejects 0x hex", async () => {
    const fetchSessionPubkeyFromProxy = jest
      .fn()
      .mockRejectedValueOnce(new Error("ECONNREFUSED"))
      .mockResolvedValueOnce(TEST_SESSION_PUBKEY);
    const registerSessionOnChain = jest.fn(async () => "sig");

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        provisionSheet: { visible: true, fromRevokedModal: false },
        vaultState: {
          ...makeMockAppContext().vaultState,
          activeSession: null,
        },
        fetchSessionPubkeyFromProxy,
        registerSessionOnChain,
      })
    );

    const sheet = render(<ProvisionSessionSheet />);

    // Unreachable proxy fallback notice
    await act(async () => {
      fireEvent.press(sheet.getByTestId("fetch-proxy-session-btn"));
    });
    expect(sheet.getByTestId("provision-proxy-fallback-notice")).toBeTruthy();

    // 0x hex rejection
    fireEvent.changeText(
      sheet.getByTestId("provision-pubkey-input"),
      "0x1234567890abcdef"
    );
    expect(sheet.getByTestId("provision-pubkey-error")).toBeTruthy();
    fireEvent.press(sheet.getByTestId("register-session-mwa-btn"));
    expect(registerSessionOnChain).not.toHaveBeenCalled();

    // Proxy fetch succeeds & registers
    await act(async () => {
      fireEvent.press(sheet.getByTestId("fetch-proxy-session-btn"));
    });
    await act(async () => {
      fireEvent.press(sheet.getByTestId("register-session-mwa-btn"));
    });
    expect(registerSessionOnChain).toHaveBeenCalledWith(TEST_SESSION_PUBKEY);
  });

  it("TC-RTT-04: RedTeamSimulatorSheet displays inline error when proxy is unreachable", async () => {
    const triggerDemoScenario = jest.fn(async () => {
      throw new Error("Network Error");
    });

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        redTeamSheetVisible: true,
        triggerDemoScenario,
      })
    );

    const sheet = render(<RedTeamSimulatorSheet />);
    await act(async () => {
      fireEvent.press(sheet.getByTestId("simulate-prompt_injection_attack"));
    });

    expect(sheet.getByTestId("simulator-error-banner")).toBeTruthy();
  });
});
