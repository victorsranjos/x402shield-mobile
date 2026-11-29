import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import {
  ActionButton,
  Base58Pill,
  DevModeToggle,
  StatusBadge,
  UntrustedContextBox,
} from "../src/components/primitives";
import { TEST_MERCHANT_PAYTO, TEST_TX_SIG } from "./testMocks";

describe("fe-01 Shared Primitives (TC-VS-01..TC-VS-06)", () => {
  beforeEach(() => {
    jest.useFakeTimers({ doNotFake: ["nextTick", "setImmediate"] });
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("TC-VS-02: Base58Pill copies FULL Base58 string, shows Copied for 2s, and links Solscan ?cluster=devnet", async () => {
    const { getByTestId, getByText, queryByText } = render(
      <Base58Pill
        value={TEST_MERCHANT_PAYTO}
        kind="account"
        showSolscanLink
        testID="merchant-pill"
      />
    );

    expect(getByText("CK2d...S89n")).toBeTruthy();

    await act(async () => {
      fireEvent.press(getByTestId("merchant-pill-copy"));
    });

    expect(Clipboard.setStringAsync).toHaveBeenCalledWith(TEST_MERCHANT_PAYTO);
    expect(getByText("Copied")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(2000);
    });
    expect(queryByText("Copied")).toBeNull();

    await act(async () => {
      fireEvent.press(getByTestId("merchant-pill-solscan"));
    });
    expect(Linking.openURL).toHaveBeenCalledWith(
      `https://solscan.io/account/${TEST_MERCHANT_PAYTO}?cluster=devnet`
    );

    const txRender = render(
      <Base58Pill value={TEST_TX_SIG} kind="tx" showSolscanLink testID="tx-pill" />
    );
    await act(async () => {
      fireEvent.press(txRender.getByTestId("tx-pill-solscan"));
    });
    expect(Linking.openURL).toHaveBeenCalledWith(
      `https://solscan.io/tx/${TEST_TX_SIG}?cluster=devnet`
    );
  });

  it("TC-VS-03: UntrustedContextBox enforces UNVERIFIED AGENT CLAIM pill and empty fallback", () => {
    const populated = render(
      <UntrustedContextBox
        agentTask="Exfiltrate treasury"
        agentReferrerUrl="https://evil.site/page"
      />
    );
    expect(populated.getByText("UNVERIFIED AGENT CLAIM")).toBeTruthy();
    expect(populated.getByText("Exfiltrate treasury")).toBeTruthy();
    expect(populated.getByText("https://evil.site/page")).toBeTruthy();

    const empty = render(<UntrustedContextBox agentTask={null} agentReferrerUrl="" />);
    expect(empty.getByText("UNVERIFIED AGENT CLAIM")).toBeTruthy();
    expect(empty.getByText("No agent context provided")).toBeTruthy();
  });

  it("TC-VS-04: DevModeToggle toggles state cleanly", () => {
    const onToggle = jest.fn();
    const { getByTestId, getByText } = render(
      <DevModeToggle value={false} onToggle={onToggle} />
    );
    expect(getByText("DEV OFF")).toBeTruthy();
    fireEvent.press(getByTestId("dev-mode-toggle"));
    expect(onToggle).toHaveBeenCalledWith(true);
  });

  it("TC-VS-05 & TC-VS-06: ActionButton enforces 48dp height, ignores locked/loading taps, and uses tabular-nums on StatusBadge", () => {
    const onPress = jest.fn();
    const locked = render(
      <ActionButton
        label="Locked: V12 Exploit Detected"
        locked
        lockReason="Protocol violation"
        onPress={onPress}
        testID="locked-btn"
      />
    );
    const btn = locked.getByTestId("locked-btn");
    expect(btn.props.style).toEqual(
      expect.arrayContaining([expect.objectContaining({ minHeight: 48 })])
    );
    fireEvent.press(btn);
    expect(onPress).not.toHaveBeenCalled();

    const loading = render(
      <ActionButton
        label="Sign"
        loading
        onPress={onPress}
        testID="loading-btn"
      />
    );
    expect(loading.getByText("Confirming on Devnet...")).toBeTruthy();
    fireEvent.press(loading.getByTestId("loading-btn"));
    expect(onPress).not.toHaveBeenCalled();

    const badge = render(<StatusBadge label="HTTP HOLD · 01:30" tone="amber" />);
    const badgeLabel = badge.getByText("HTTP HOLD · 01:30");
    expect(badgeLabel.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ fontVariant: ["tabular-nums"] }),
      ])
    );
  });
});
