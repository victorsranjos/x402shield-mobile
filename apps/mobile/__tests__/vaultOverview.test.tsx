import React from "react";
import { act, fireEvent, render } from "@testing-library/react-native";
import { VaultOverviewScreen } from "../src/screens/VaultOverviewScreen";
import { useApp } from "../src/state/AppContext";
import { COLORS } from "../src/theme/tokens";
import {
  makeEscalation,
  makeMockAppContext,
  makePaymentEvent,
  makePolicyVault,
} from "./testMocks";

jest.mock("../src/state/AppContext", () => ({
  useApp: jest.fn(),
}));

const mockedUseApp = useApp as jest.MockedFunction<typeof useApp>;

describe("fe-05 VaultOverviewScreen & Child Components", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.clearAllMocks();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it("TC-VAULT-01 & TC-VAULT-03: renders skeletons on initial load, RPC retry on error, and hides RedTeamTriggerBar by default", () => {
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        vaultState: {
          ...makeMockAppContext().vaultState,
          loading: true,
          policyVault: null,
        },
      })
    );
    const loadingView = render(<VaultOverviewScreen />);
    expect(loadingView.getByTestId("vault-loading-skeletons")).toBeTruthy();

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        vaultState: {
          ...makeMockAppContext().vaultState,
          loading: false,
          error: "Network request failed",
          policyVault: null,
        },
      })
    );
    const errView = render(<VaultOverviewScreen />);
    expect(errView.getByTestId("vault-rpc-error-card")).toBeTruthy();
    expect(errView.queryByTestId("red-team-trigger-bar")).toBeNull();
  });

  it("TC-VBC-02 & TC-VBC-03 & TC-SSC-01 & TC-SSC-05: handles $0 Withdraw guard, mid-drip sweepable badge, Kill & Sweep label, and velocity colors", () => {
    const openTransferModal = jest.fn();
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        vaultState: {
          ...makeMockAppContext().vaultState,
          treasuryUsdcAtomic: 0n,
          agentUsdcAtomic: 10_000n, // $0.01 dust in flight
          policyVault: makePolicyVault({
            hourlySpent: 4_200_000n, // 84% -> Amber
            hourlyCap: 5_000_000n,
          }),
        },
        openTransferModal,
      })
    );

    const view = render(<VaultOverviewScreen />);
    fireEvent.press(view.getByTestId("vault-withdraw-btn"));
    expect(openTransferModal).not.toHaveBeenCalled();

    expect(view.getByText("MID-PAYMENT · SWEEPABLE")).toBeTruthy();
    expect(view.getByText("Kill & Sweep")).toBeTruthy();

    const fill = view.getByTestId("velocity-progress-fill");
    expect(fill.props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ backgroundColor: COLORS.amber }),
      ])
    );

    // >= 100% flips to Crimson
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        vaultState: {
          ...makeMockAppContext().vaultState,
          policyVault: makePolicyVault({
            hourlySpent: 5_000_000n,
            hourlyCap: 5_000_000n,
          }),
        },
      })
    );
    const view100 = render(<VaultOverviewScreen />);
    expect(view100.getByTestId("velocity-progress-fill").props.style).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ backgroundColor: COLORS.crimson }),
      ])
    );
  });

  it("TC-VAULT-05: shows Pair Ephemeral Key instead of disabled Kill when no session active", () => {
    const openProvisionSheet = jest.fn();
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        vaultState: {
          ...makeMockAppContext().vaultState,
          activeSession: null,
          activeSessionPda: null,
        },
        openProvisionSheet,
      })
    );

    const view = render(<VaultOverviewScreen />);
    expect(view.queryByTestId("session-kill-btn")).toBeNull();
    fireEvent.press(view.getByTestId("pair-ephemeral-key-btn"));
    expect(openProvisionSheet).toHaveBeenCalledWith(false);
  });

  it("TC-PEB-02 & TC-PEB-04: shows 1 of 2 queue pill on multiple holds and expiry flash on 00:00", () => {
    const openReviewModal = jest.fn();
    const soon = new Date(Date.now() + 2_000).toISOString();
    const later = new Date(Date.now() + 80_000).toISOString();

    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          pendingEscalations: [
            makeEscalation({ id: "esc-later", expires_at: later }),
            makeEscalation({ id: "esc-soon", expires_at: soon }),
          ],
        },
        openReviewModal,
      })
    );

    const view = render(<VaultOverviewScreen />);
    expect(view.getByText("1 of 2")).toBeTruthy();

    fireEvent.press(view.getByTestId("pending-escalation-banner"));
    expect(openReviewModal).toHaveBeenCalledWith("esc-soon");

    act(() => {
      jest.advanceTimersByTime(2500);
    });
    expect(view.getByTestId("pending-escalation-expired-flash")).toBeTruthy();
  });

  it("TC-LAF-01 & TC-LAF-02: filters LiveActivityFeed by Paid/Blocked and search query", () => {
    mockedUseApp.mockReturnValue(
      makeMockAppContext({
        bridgeState: {
          ...makeMockAppContext().bridgeState,
          paymentEvents: [
            makePaymentEvent({
              id: "evt-paid",
              status: "paid",
              merchant_label: "firecrawl-devnet.x402",
            }),
            makePaymentEvent({
              id: "evt-blocked",
              status: "blocked",
              event_kind: "v12_blocked",
              v12_exploit: "siwx_origin_mismatch",
              merchant_label: "rogue-api.xyz",
            }),
          ],
        },
      })
    );

    const view = render(<VaultOverviewScreen />);
    expect(view.getByTestId("activity-row-evt-paid")).toBeTruthy();
    expect(view.getByTestId("activity-row-evt-blocked")).toBeTruthy();

    fireEvent.press(view.getByTestId("feed-filter-blocked"));
    expect(view.queryByTestId("activity-row-evt-paid")).toBeNull();
    expect(view.getByTestId("activity-row-evt-blocked")).toBeTruthy();

    fireEvent.changeText(view.getByTestId("activity-search-input"), "nonexistent");
    expect(view.getByTestId("feed-filtered-empty-card")).toBeTruthy();
    fireEvent.press(view.getByTestId("clear-feed-filters-btn"));
    expect(view.getByTestId("activity-row-evt-paid")).toBeTruthy();
  });
});
