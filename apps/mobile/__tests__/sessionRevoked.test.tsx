import React from "react";
import { fireEvent, render } from "@testing-library/react-native";
import * as Linking from "expo-linking";
import { SessionRevokedModal } from "../src/modals/SessionRevokedModal";
import { useApp } from "../src/state/AppContext";
import {
  TEST_SESSION_PDA,
  TEST_SESSION_PUBKEY,
  TEST_TX_SIG,
  makeMockAppContext,
  makeSessionKey,
} from "./testMocks";

jest.mock("../src/state/AppContext", () => ({
  useApp: jest.fn(),
}));

const mockedUseApp = useApp as jest.MockedFunction<typeof useApp>;

describe("fe-08 SessionRevokedModal & Proof Components", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("TC-RPH-01 & TC-RPH-02 & TC-DCS-01..04: renders context trace, mid-drip sweep highlight, Solscan link, and collapsed Devnet logs", () => {
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        uiPrefs: {
          ...makeMockAppContext().uiPrefs,
          developerMode: true,
        },
        vaultState: {
          ...makeMockAppContext().vaultState,
          activeSession: null,
          activeSessionPda: null,
        },
        sessionRevokedModal: {
          visible: true,
          proof: {
            sessionPda: TEST_SESSION_PDA,
            revokedSessionPubkey: TEST_SESSION_PUBKEY,
            killTxSignature: TEST_TX_SIG,
            sweptDustAtomic: 10_000n,
            protectedTreasuryAtomic: 49_980_000n,
            killSource: "escalation",
            killedAtIso: new Date().toISOString(),
            logs: ["Program log: Instruction: KillSession", "Program log: Swept 10000"],
          },
        },
      })
    );

    const modal = render(<SessionRevokedModal />);
    expect(modal.getByText("REVOKED · is_active = false")).toBeTruthy();
    expect(modal.getByTestId("trace-step-01").props.children).toBe("Threat Blocked");
    expect(modal.getByTestId("proof-swept-back").props.children).toContain(
      "+$0.01 USDC Swept via SPL Delegate"
    );

    // Log accordion starts collapsed
    expect(modal.queryByTestId("devnet-log-accordion-body")).toBeNull();
    fireEvent.press(modal.getByTestId("devnet-log-accordion-toggle"));
    expect(modal.getByTestId("devnet-log-accordion-body")).toBeTruthy();

    fireEvent.press(modal.getByTestId("view-solscan-devnet-link"));
    expect(Linking.openURL).toHaveBeenCalledWith(
      `https://solscan.io/tx/${TEST_TX_SIG}?cluster=devnet`
    );
  });

  it("TC-SRA-03: prevents duplicate session provisioning when newer active session already exists", () => {
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        vaultState: {
          ...makeMockAppContext().vaultState,
          activeSession: makeSessionKey({ isActive: true }),
        },
        sessionRevokedModal: {
          visible: true,
          proof: {
            sessionPda: TEST_SESSION_PDA,
            revokedSessionPubkey: TEST_SESSION_PUBKEY,
            killTxSignature: TEST_TX_SIG,
            sweptDustAtomic: 0n,
            protectedTreasuryAtomic: 49_980_000n,
            killSource: "manual_vault",
            killedAtIso: new Date().toISOString(),
            logs: [],
          },
        },
      })
    );

    const modal = render(<SessionRevokedModal />);
    expect(modal.getByTestId("trace-step-01").props.children).toBe("Session Halted");
    expect(modal.getByText("+$0.00 USDC (Empty at rest)")).toBeTruthy();
    expect(modal.queryByTestId("provision-new-session-btn")).toBeNull();
    expect(modal.getByTestId("newer-session-active-note")).toBeTruthy();
  });
});
