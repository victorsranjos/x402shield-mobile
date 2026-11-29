import React, { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { ActionButton, SecurityCard } from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import { formatAtomicUsdc } from "../utils/formatting";

export const KillSessionConfirmModal: React.FC = () => {
  const {
    killModal,
    vaultState,
    closeKillModal,
    killSessionOnChain,
  } = useApp();

  const [inFlightTx, setInFlightTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const sessionStillActive = Boolean(
    vaultState.activeSession && vaultState.activeSession.isActive
  );

  // Close safely without sending duplicate tx if external RPC/Realtime already killed session
  useEffect(() => {
    if (killModal.visible && !sessionStillActive && !inFlightTx) {
      closeKillModal();
    }
  }, [killModal.visible, sessionStillActive, inFlightTx, closeKillModal]);

  if (!killModal.visible) {
    return null;
  }

  const hasDust = vaultState.agentUsdcAtomic > 0n;

  const handleConfirm = async () => {
    if (inFlightTx || !sessionStillActive) return;
    setTxError(null);
    setInFlightTx(true);
    try {
      await killSessionOnChain(killModal.source);
    } catch (err) {
      setTxError(
        err instanceof Error ? err.message : "Failed to execute kill_session"
      );
    } finally {
      setInFlightTx(false);
    }
  };

  const handleDismiss = () => {
    if (inFlightTx) return;
    closeKillModal();
  };

  return (
    <Modal
      visible={killModal.visible}
      transparent
      animationType="fade"
      onRequestClose={handleDismiss}
      testID="kill-session-confirm-modal"
    >
      <Pressable style={styles.backdrop} onPress={handleDismiss}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.title}>Kill Agent Session?</Text>
          <Text style={styles.body}>
            This permanently revokes the active SessionKey (is_active = false) on
            Solana Devnet.
          </Text>

          <SecurityCard
            variant={hasDust ? "warning" : "default"}
            style={styles.dustCard}
          >
            <Text style={styles.dustText} testID="kill-sweep-warning">
              {hasDust
                ? `Residual ${formatAtomicUsdc(vaultState.agentUsdcAtomic)} USDC in the agent wallet will be swept back into your PolicyVault via SPL Delegate.`
                : "Agent wallet holds $0.00 USDC at rest — zero funds need sweeping."}
            </Text>
          </SecurityCard>

          {txError ? (
            <SecurityCard variant="threat" testID="kill-tx-error">
              <Text style={styles.errorText}>{txError}</Text>
            </SecurityCard>
          ) : null}

          <View style={styles.actions}>
            <ActionButton
              label="Confirm & Sign Kill via MWA"
              variant="crimson"
              onPress={() => {
                void handleConfirm();
              }}
              loading={inFlightTx}
              disabled={!sessionStillActive}
              testID="confirm-kill-mwa-btn"
            />
            <ActionButton
              label="Cancel"
              variant="outline"
              onPress={handleDismiss}
              disabled={inFlightTx}
              testID="cancel-kill-btn"
            />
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
  title: {
    fontFamily: FONTS.uiBold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  body: {
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  dustCard: {
    padding: SPACING.md,
  },
  dustText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    lineHeight: 19,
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
