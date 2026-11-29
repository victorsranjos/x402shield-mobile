import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import {
  ActionButton,
  Base58Pill,
  SecurityCard,
  StatusBadge,
} from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import {
  computeRemainingSeconds,
  formatAtomicUsdc,
  formatCountdownMmSs,
} from "../utils/formatting";

export const OverrideConfirmModal: React.FC = () => {
  const {
    overrideModal,
    bridgeState,
    closeOverrideModal,
    approveOverrideOnChain,
  } = useApp();

  const escalation = bridgeState.pendingEscalations.find(
    (e) => e.id === overrideModal.escalationId
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [inFlightTx, setInFlightTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  useEffect(() => {
    if (!overrideModal.visible || !escalation) return;
    setNowMs(Date.now());
    setTxError(null);
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [overrideModal.visible, escalation?.id, escalation?.expires_at]);

  // Defense-in-depth V12 guard: never render if V12 exploit is present
  if (
    !overrideModal.visible ||
    !escalation ||
    escalation.v12_exploit !== "none"
  ) {
    return null;
  }

  const remainingSeconds = computeRemainingSeconds(escalation.expires_at, nowMs);
  const isExpired = remainingSeconds === 0;

  const handleConfirm = async () => {
    if (inFlightTx || isExpired || escalation.v12_exploit !== "none") return;
    setTxError(null);
    setInFlightTx(true);
    try {
      await approveOverrideOnChain(escalation.id);
    } catch (err) {
      setTxError(
        err instanceof Error ? err.message : "Override failed on Devnet"
      );
    } finally {
      setInFlightTx(false);
    }
  };

  const handleDismiss = () => {
    if (inFlightTx) return;
    closeOverrideModal();
  };

  return (
    <Modal
      visible={overrideModal.visible}
      transparent
      animationType="fade"
      onRequestClose={handleDismiss}
      testID="override-confirm-modal"
    >
      <Pressable style={styles.backdrop} onPress={handleDismiss}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Confirm One-Time Override</Text>
            <StatusBadge
              label={
                isExpired
                  ? "EXPIRED · 00:00"
                  : `HTTP HOLD · ${formatCountdownMmSs(remainingSeconds)}`
              }
              tone={isExpired || remainingSeconds <= 15 ? "crimson" : "amber"}
              testID="override-countdown-badge"
            />
          </View>

          <SecurityCard style={styles.summaryCard}>
            <View style={styles.rowBetween}>
              <Text style={styles.label}>Verified Amount</Text>
              <Text style={styles.amountValue} testID="override-verified-amount">
                {formatAtomicUsdc(escalation.amount_atomic)} USDC
              </Text>
            </View>
            <View style={styles.rowStack}>
              <Text style={styles.label}>Verified Destination payTo</Text>
              <Base58Pill value={escalation.pay_to_pubkey} />
            </View>
          </SecurityCard>

          {isExpired ? (
            <SecurityCard variant="threat" testID="override-expired-notice">
              <Text style={styles.expiredText}>
                Hold Expired ($0.00 spent)
              </Text>
            </SecurityCard>
          ) : null}

          {txError ? (
            <SecurityCard variant="threat" testID="override-tx-error">
              <Text style={styles.errorText}>{txError}</Text>
            </SecurityCard>
          ) : null}

          <View style={styles.actions}>
            {isExpired ? (
              <ActionButton
                label="Close"
                variant="outline"
                onPress={handleDismiss}
                disabled={inFlightTx}
                testID="override-close-expired-btn"
              />
            ) : (
              <>
                <ActionButton
                  label="Confirm One-Time Override via MWA"
                  variant="amber"
                  onPress={() => {
                    void handleConfirm();
                  }}
                  disabled={inFlightTx || isExpired}
                  loading={inFlightTx}
                  testID="confirm-override-mwa-btn"
                />
                <ActionButton
                  label="Cancel"
                  variant="outline"
                  onPress={handleDismiss}
                  disabled={inFlightTx}
                  testID="cancel-override-btn"
                />
              </>
            )}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  sheet: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.xs,
  },
  title: {
    fontFamily: FONTS.uiBold,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  summaryCard: {
    gap: SPACING.md,
    backgroundColor: COLORS.canvas,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rowStack: {
    gap: SPACING.xs,
  },
  label: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  amountValue: {
    fontFamily: FONTS.monoBold,
    fontVariant: ["tabular-nums"],
    fontSize: 16,
    color: COLORS.amber,
  },
  expiredText: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  errorText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  actions: {
    gap: SPACING.sm,
  },
});
