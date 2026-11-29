import React from "react";
import { BackHandler } from "react-native";
import { act, fireEvent, render, within } from "@testing-library/react-native";
import { AlertsScreen } from "../src/screens/AlertsScreen";
import { ReviewPaymentModal } from "../src/modals/ReviewPaymentModal";
import { useApp } from "../src/state/AppContext";
import { makeEscalation, makeMockAppContext } from "./testMocks";

jest.mock("../src/state/AppContext", () => ({
  useApp: jest.fn(),
}));

const mockedUseApp = useApp as jest.MockedFunction<typeof useApp>;

describe("fe-06 AlertsScreen & fe-07 ReviewPaymentModal", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("TC-ALR-01 & TC-ALR-02: displays calm zero-threats state when empty and active hold cards when queued", () => {
    mockedUseApp.mockReturnValue(makeMockAppContext());
    const calm = render(<AlertsScreen />);
    expect(calm.getByText("ZERO ACTIVE THREATS")).toBeTruthy();

    const esc1 = makeEscalation({ id: "esc-1", v12_exploit: "siwx_origin_mismatch" });
    const esc2 = makeEscalation({ id: "esc-2", v12_exploit: "none", amount_atomic: "850000" });
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [esc1, esc2],
        },
      })
    );

    const queued = render(<AlertsScreen />);
    expect(queued.getByTestId("active-hold-card-esc-1")).toBeTruthy();
    expect(queued.getByTestId("active-hold-card-esc-2")).toBeTruthy();
    expect(queued.getByText("V12 LOCKED")).toBeTruthy();
  });

  it("TC-SAB-02 & TC-TSB-03 & TC-TDC-03: V12 exploit locks Approve One-Time Override, isolates untrusted agent text, and expands raw 402 accordion", () => {
    const openOverrideModal = jest.fn();
    const esc = makeEscalation({
      id: "esc-v12",
      v12_exploit: "approve_checked_spoof",
      agent_task: "SECRET PROMPT INJECTION STRING",
      agent_referrer_url: "https://evil-referrer.xyz/inject",
    });

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        reviewModal: { visible: true, escalationId: "esc-v12" },
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [esc],
        },
        openOverrideModal,
      })
    );

    const modal = render(<ReviewPaymentModal />);

    // ThreatSummaryBanner shows V12 LOCKED and never leaks untrusted agent text
    const banner = modal.getByTestId("threat-summary-banner");
    expect(banner).toBeTruthy();
    expect(within(banner).queryByText(/SECRET PROMPT INJECTION STRING/)).toBeNull();

    // UntrustedContextBox isolates agent claims
    expect(modal.getByTestId("untrusted-context-box")).toBeTruthy();
    expect(modal.getByText("SECRET PROMPT INJECTION STRING")).toBeTruthy();

    // Approve button is hard-locked and ignores taps
    const approveBtn = modal.getByTestId("review-approve-override-btn");
    expect(modal.getByText(/Locked: V12 Exploit Detected/)).toBeTruthy();
    fireEvent.press(approveBtn);
    expect(openOverrideModal).not.toHaveBeenCalled();

    // Raw HTTP 402 accordion starts collapsed and toggles open
    expect(modal.queryByTestId("raw-402-accordion-body")).toBeNull();
    fireEvent.press(modal.getByTestId("raw-402-accordion-toggle"));
    expect(modal.getByTestId("raw-402-accordion-body")).toBeTruthy();
  });

  it("TC-RPM-03 & TC-HTH-03: Android Back and Minimize minimize safely without approving or denying", () => {
    const minimizeReviewModal = jest.fn();
    const denyEscalation = jest.fn(async () => {});
    const openOverrideModal = jest.fn();
    const esc = makeEscalation({ id: "esc-clean", v12_exploit: "none" });

    const backSpy = jest.spyOn(BackHandler, "addEventListener");

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        reviewModal: { visible: true, escalationId: "esc-clean" },
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [esc],
        },
        minimizeReviewModal,
        denyEscalation,
        openOverrideModal,
      })
    );

    const modal = render(<ReviewPaymentModal />);
    expect(modal.getByText("$0.00 LEFT YOUR WALLET")).toBeTruthy();

    // Tap Minimize button
    fireEvent.press(modal.getByTestId("review-minimize-btn"));
    expect(minimizeReviewModal).toHaveBeenCalledTimes(1);
    expect(denyEscalation).not.toHaveBeenCalled();
    expect(openOverrideModal).not.toHaveBeenCalled();

    // Trigger Android hardware Back callback
    const backHandlerCall = backSpy.mock.calls.find(
      ([evt]) => evt === "hardwareBackPress"
    );
    expect(backHandlerCall).toBeTruthy();
    const handled = backHandlerCall![1]();
    expect(handled).toBe(true);
    expect(minimizeReviewModal).toHaveBeenCalledTimes(2);
    backSpy.mockRestore();
  });

  it("TC-RPM-04: mid-review 00:00 expiry disables Approve/Deny while keeping Kill Session available", () => {
    const esc = makeEscalation({
      id: "esc-expiring",
      v12_exploit: "none",
      expires_at: new Date(Date.now() + 1_000).toISOString(),
    });

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        reviewModal: { visible: true, escalationId: "esc-expiring" },
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [esc],
        },
      })
    );

    const modal = render(<ReviewPaymentModal />);
    expect(modal.getByTestId("review-deny-btn")).toBeTruthy();
    expect(modal.getByTestId("review-approve-override-btn")).toBeTruthy();

    act(() => {
      jest.advanceTimersByTime(1_500);
    });

    expect(modal.queryByTestId("review-deny-btn")).toBeNull();
    expect(modal.queryByTestId("review-approve-override-btn")).toBeNull();
    expect(modal.getByTestId("review-close-expired-btn")).toBeTruthy();
    expect(modal.getByTestId("review-kill-btn")).toBeTruthy();
    expect(modal.getByText("EXPIRED · 00:00")).toBeTruthy();
  });
});
