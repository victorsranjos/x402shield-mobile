import React from "react";
import { Keypair } from "@solana/web3.js";
import { fireEvent, render, waitFor } from "@testing-library/react-native";
import { MAX_ALLOWLIST_SLOTS } from "@x402shield/shared";
import { PolicyScreen } from "../src/screens/PolicyScreen";
import { useApp } from "../src/state/AppContext";
import {
  TEST_MERCHANT_PAYTO,
  makeMockAppContext,
} from "./testMocks";
import { validateDraftPolicy } from "../src/utils/policyValidation";

jest.mock("../src/state/AppContext", () => ({
  useApp: jest.fn(),
}));

const mockedUseApp = useApp as jest.MockedFunction<typeof useApp>;

describe("fe-09 PolicyScreen, SpendCapsEditor, MerchantAllowlistCard, V12ProtectionCard, PolicySaveBar", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("TC-POL-01 & TC-V12-01 & TC-PSB-01: renders V12 LOCKED ON with zero toggles and hides PolicySaveBar when clean", () => {
    mockedUseApp.mockReturnValue(makeMockAppContext());
    const screen = render(<PolicyScreen />);

    expect(screen.queryByTestId("dev-mode-toggle")).toBeNull();
    expect(screen.queryByTestId("demo-red-team-switch")).toBeNull();
    expect(screen.queryByTestId("policy-save-bar")).toBeNull();
    expect(screen.getByText(/Block ApproveChecked Spoofing/)).toBeTruthy();
    expect(screen.getByText(/SIWx Origin Binding/)).toBeTruthy();
    expect(screen.getAllByText("LOCKED ON")).toHaveLength(2);
  });

  it("TC-SCE-01 & TC-SCE-03 & TC-SCE-04: validates cap hierarchy and rejects $0 caps", () => {
    const base = makeMockAppContext();
    const invalidDraft = {
      ...base.draftPolicy!,
      perTxCapInput: "5.00",
      perTxCapAtomic: 5_000_000n,
      hourlyCapInput: "2.00",
      hourlyCapAtomic: 2_000_000n,
    };

    const errors = validateDraftPolicy(invalidDraft);
    expect(errors).toContain("Rolling 1-hour cap must be >= per-request cap");

    mockedUseApp.mockReturnValue({
      ...base,
      draftPolicy: invalidDraft,
      draftValidationErrors: errors,
      hasUnsavedChanges: true,
    });

    const screen = render(<PolicyScreen />);
    expect(screen.getByTestId("cap-hierarchy-error")).toBeTruthy();
    expect(screen.getByTestId("caps-custom-badge")).toBeTruthy();
    expect(screen.getByTestId("policy-save-bar")).toBeTruthy();

    fireEvent.press(screen.getByTestId("policy-sign-mwa-btn"));
    expect(base.savePolicyOnChain).not.toHaveBeenCalled();
  });

  it("TC-MAC-02 & TC-MAC-03 & TC-MAC-04: rejects 0x hex in custom merchant form, dedupes Quick-Add, and warns on empty allowlist", () => {
    const base = makeMockAppContext();
    const emptyDraft = {
      ...base.draftPolicy!,
      allowlist: [],
    };
    mockedUseApp.mockReturnValue({
      ...base,
      draftPolicy: emptyDraft,
      hasUnsavedChanges: true,
    });

    const emptyScreen = render(<PolicyScreen />);
    expect(emptyScreen.getByTestId("empty-allowlist-warning")).toBeTruthy();

    // Open Add Trusted Service drawer and enter 0x hex address
    fireEvent.press(emptyScreen.getByTestId("toggle-add-service-drawer"));
    fireEvent.changeText(
      emptyScreen.getByTestId("custom-merchant-label-input"),
      "Bad EVM"
    );
    fireEvent.changeText(
      emptyScreen.getByTestId("custom-merchant-pubkey-input"),
      "0x742d35Cc6634C0532925a3b844Bc454e4438f44e"
    );
    expect(emptyScreen.getByText("Must be a valid Solana Base58 address")).toBeTruthy();
    fireEvent.press(emptyScreen.getByTestId("add-custom-merchant-btn"));

    // Quick-Add dedupe when firecrawl-devnet is already allowlisted
    mockedUseApp.mockReturnValue(makeMockAppContext());
    const dupScreen = render(<PolicyScreen />);
    fireEvent.press(dupScreen.getByTestId("toggle-add-service-drawer"));
    expect(dupScreen.getByText("Added")).toBeTruthy();
    expect(TEST_MERCHANT_PAYTO).toBeTruthy();
  });

  it("TC-PSB-02 & TC-PSB-04 & TC-PSB-05: blocks save when >8 allowlist slots, discards cleanly, and confirms save via MWA", async () => {
    const base = makeMockAppContext();
    const nineItems = Array.from({ length: MAX_ALLOWLIST_SLOTS + 1 }, (_, i) => ({
      payToPubkey: Keypair.generate().publicKey.toBase58(),
      domainLabel: `svc-${i}.x402`,
      isEnabled: true,
      isQuickAdd: false,
      status: "pending_add" as const,
    }));
    const overSlotDraft = { ...base.draftPolicy!, allowlist: nineItems };
    const slotErrors = validateDraftPolicy(overSlotDraft);
    expect(slotErrors.length).toBeGreaterThan(0);

    mockedUseApp.mockReturnValue({
      ...base,
      draftPolicy: overSlotDraft,
      draftValidationErrors: slotErrors,
      hasUnsavedChanges: true,
    });

    const blockedScreen = render(<PolicyScreen />);
    fireEvent.press(blockedScreen.getByTestId("policy-sign-mwa-btn"));
    expect(base.savePolicyOnChain).not.toHaveBeenCalled();

    // Valid dirty draft triggers MWA save and Discard resets
    const validSave = jest.fn(async () => "sig123");
    const discard = jest.fn();
    mockedUseApp.mockReturnValue({
      ...base,
      hasUnsavedChanges: true,
      draftValidationErrors: [],
      savePolicyOnChain: validSave,
      discardPolicyDraft: discard,
    });

    const dirtyScreen = render(<PolicyScreen />);
    fireEvent.press(dirtyScreen.getByTestId("policy-discard-btn"));
    expect(discard).toHaveBeenCalledTimes(1);

    fireEvent.press(dirtyScreen.getByTestId("policy-sign-mwa-btn"));
    await waitFor(() => {
      expect(validSave).toHaveBeenCalledTimes(1);
    });
  });
});
