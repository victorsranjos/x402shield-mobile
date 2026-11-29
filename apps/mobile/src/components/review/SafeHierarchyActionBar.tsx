import React from "react";
import { StyleSheet, View } from "react-native";
import type { V12ExploitType } from "@x402shield/shared";
import { ActionButton } from "../primitives";
import { COLORS, SPACING } from "../../theme/tokens";

export type ReviewInFlightAction = "deny" | "kill" | "approve" | null;

export interface SafeHierarchyActionBarProps {
  v12Exploit: V12ExploitType;
  isExpired: boolean;
  sessionIsActive: boolean;
  inFlightAction: ReviewInFlightAction;
  onDeny: () => void;
  onKill: () => void;
  onApprove: () => void;
  onCloseExpired: () => void;
}

export const SafeHierarchyActionBar: React.FC<SafeHierarchyActionBarProps> = ({
  v12Exploit,
  isExpired,
  sessionIsActive,
  inFlightAction,
  onDeny,
  onKill,
  onApprove,
  onCloseExpired,
}) => {
  const isV12Locked = v12Exploit !== "none";
  const isBusy = inFlightAction !== null;

  return (
    <View style={styles.footer} testID="safe-hierarchy-action-bar">
      {!isExpired ? (
        <ActionButton
          label="Deny Payment (Safe Default)"
          variant="emerald"
          onPress={onDeny}
          disabled={isBusy}
          loading={inFlightAction === "deny"}
          loadingLabel="Aborting hold..."
          testID="review-deny-btn"
        />
      ) : (
        <ActionButton
          label="Close"
          variant="outline"
          onPress={onCloseExpired}
          disabled={isBusy}
          testID="review-close-expired-btn"
        />
      )}

      {sessionIsActive ? (
        <ActionButton
          label="Kill Session & Revoke Key"
          variant="crimson"
          onPress={onKill}
          disabled={isBusy}
          loading={inFlightAction === "kill"}
          testID="review-kill-btn"
        />
      ) : null}

      {!isExpired ? (
        <ActionButton
          label={
            isV12Locked
              ? "Locked: V12 Exploit Detected"
              : "Approve One-Time Override"
          }
          variant="amber"
          locked={isV12Locked}
          lockReason={
            isV12Locked ? "Protocol safety rule — cannot override" : undefined
          }
          onPress={isV12Locked ? () => {} : onApprove}
          disabled={isBusy}
          loading={inFlightAction === "approve"}
          testID="review-approve-override-btn"
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  footer: {
    backgroundColor: COLORS.canvas,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
});
