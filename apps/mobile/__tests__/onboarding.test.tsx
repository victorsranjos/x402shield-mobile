import React from "react";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { ConnectWalletScreen } from "../src/screens/ConnectWalletScreen";
import { VaultSetupScreen } from "../src/screens/VaultSetupScreen";
import { useApp } from "../src/state/AppContext";
import { TEST_OWNER, makeMockAppContext } from "./testMocks";

jest.mock("../src/state/AppContext", () => ({
  useApp: jest.fn(),
}));

const mockedUseApp = useApp as jest.MockedFunction<typeof useApp>;

describe("fe-03 ConnectWalletScreen & fe-04 VaultSetupScreen", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("TC-CW-03 & TC-CW-04 & TC-CW-06: handles cold-launch restore, missing MWA wallet notice, and double-tap guard", async () => {
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        auth: {
          status: "restoring",
          ownerPubkey: null,
          authToken: null,
          mwaError: null,
        },
      })
    );
    const restoring = render(<ConnectWalletScreen />);
    expect(restoring.getByTestId("restoring-session-indicator")).toBeTruthy();

    let resolveConnect!: () => void;
    const connectWallet = jest.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveConnect = resolve;
        })
    );
    const retryConnectOrLookup = jest.fn(async () => {});

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        auth: {
          status: "disconnected",
          ownerPubkey: null,
          authToken: null,
          mwaError: "No Solana MWA wallet found. Install Phantom or Solflare.",
        },
        connectWallet,
        retryConnectOrLookup,
      })
    );

    const screen = render(<ConnectWalletScreen />);
    expect(screen.getByTestId("mwa-missing-wallet-notice")).toBeTruthy();
    expect(screen.getByTestId("trust-summary-strip")).toBeTruthy();

    // Double tap should invoke connectWallet only once while pending
    fireEvent.press(screen.getByTestId("connect-mwa-btn"));
    fireEvent.press(screen.getByTestId("connect-mwa-btn"));
    expect(connectWallet).toHaveBeenCalledTimes(1);

    resolveConnect();
    await waitFor(() => {
      expect(screen.getByTestId("mwa-retry-btn")).toBeTruthy();
    });
  });

  it("TC-VSUP-02 & TC-VSUP-03 & TC-VSUP-04: enforces low SOL guard, over-balance USDC guard, and allows $0 empty vault", async () => {
    const createVaultOnChain = jest.fn(async () => {});

    // Zero SOL disables Create Vault via MWA
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        auth: {
          status: "connected",
          ownerPubkey: TEST_OWNER,
          authToken: "tok",
          mwaError: null,
        },
        vaultState: {
          ...makeMockAppContext().vaultState,
          exists: false,
          policyVault: null,
          walletSolLamports: 0n,
          walletUsdcAtomic: 50_000_000n,
        },
        createVaultOnChain,
      })
    );

    const zeroSol = render(<VaultSetupScreen />);
    expect(zeroSol.getByTestId("low-balance-guard-notice")).toBeTruthy();
    fireEvent.press(zeroSol.getByTestId("create-vault-mwa-btn"));
    expect(createVaultOnChain).not.toHaveBeenCalled();

    // Over-balance deposit disables Create Vault via MWA
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        auth: {
          status: "connected",
          ownerPubkey: TEST_OWNER,
          authToken: "tok",
          mwaError: null,
        },
        vaultState: {
          ...makeMockAppContext().vaultState,
          exists: false,
          policyVault: null,
          walletSolLamports: 500_000_000n,
          walletUsdcAtomic: 15_000_000n, // $15
        },
        createVaultOnChain,
      })
    );

    const overBal = render(<VaultSetupScreen />);
    fireEvent.changeText(overBal.getByTestId("setup-deposit-input"), "100");
    expect(overBal.getByTestId("low-balance-guard-notice")).toBeTruthy();
    fireEvent.press(overBal.getByTestId("create-vault-mwa-btn"));
    expect(createVaultOnChain).not.toHaveBeenCalled();

    // Empty $0 vault creation allowed with sufficient SOL and $0 wallet USDC
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        auth: {
          status: "connected",
          ownerPubkey: TEST_OWNER,
          authToken: "tok",
          mwaError: null,
        },
        vaultState: {
          ...makeMockAppContext().vaultState,
          exists: false,
          policyVault: null,
          walletSolLamports: 500_000_000n,
          walletUsdcAtomic: 0n,
        },
        createVaultOnChain,
      })
    );

    const emptyVault = render(<VaultSetupScreen />);
    fireEvent.press(emptyVault.getByTestId("setup-deposit-chip-$0"));
    expect(emptyVault.getByTestId("zero-usdc-soft-notice")).toBeTruthy();
    fireEvent.press(emptyVault.getByTestId("create-vault-mwa-btn"));
    await waitFor(() => {
      expect(createVaultOnChain).toHaveBeenCalledWith({
        perTxCapAtomic: 500_000n,
        hourlyCapAtomic: 5_000_000n,
        initialDepositAtomic: 0n,
      });
    });
  });
});
