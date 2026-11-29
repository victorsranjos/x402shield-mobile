import React from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import * as Linking from "expo-linking";
import { buildSolscanTxUrl } from "@x402shield/shared";
import {
  ActionButton,
  Base58Pill,
  SecurityCard,
  StatusBadge,
  UntrustedContextBox,
} from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import { extractDomainFromUrl, formatAtomicUsdc } from "../utils/formatting";

export const TransactionDetailSheet: React.FC = () => {
  const { detailSheet, uiPrefs, closeDetailSheet } = useApp();

  if (!detailSheet.visible || !detailSheet.item) {
    return null;
  }

  const item = detailSheet.item;
  const isEvent = item.kind === "payment_event";

  const amountAtomic = isEvent
    ? item.row.amount_atomic
    : item.row.amount_atomic;
  const isPaidOrOverridden = isEvent
    ? item.row.status === "paid"
    : item.row.status === "overridden";
  const txSignature = isEvent ? item.row.tx_sig : item.row.resolution_tx_sig;
  const payToPubkey = item.row.pay_to_pubkey;
  const originUrl = item.row.origin_url;
  const domain = isEvent
    ? item.row.merchant_label || extractDomainFromUrl(originUrl)
    : extractDomainFromUrl(originUrl);
  const agentTask = item.row.agent_task;
  const agentReferrerUrl = item.row.agent_referrer_url;
  const errorCode = isEvent ? item.row.error_code : item.row.sim_error_code;
  const rawPayload = item.row.raw_payment_required;

  const statusLabel = isEvent
    ? item.row.status === "paid"
      ? "PAID"
      : item.row.v12_exploit !== "none"
        ? "V12 BLOCKED"
        : "BLOCKED"
    : item.row.status.toUpperCase();

  const handleOpenSolscan = async () => {
    if (!txSignature) return;
    try {
      await Linking.openURL(buildSolscanTxUrl(txSignature));
    } catch {
      // Ignore malformed signature
    }
  };

  return (
    <Modal
      visible={detailSheet.visible}
      transparent
      animationType="slide"
      onRequestClose={closeDetailSheet}
      testID="transaction-detail-sheet"
    >
      <Pressable style={styles.backdrop} onPress={closeDetailSheet}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <ScrollView contentContainerStyle={styles.scrollContent}>
            <View style={styles.headerRow}>
              <Text style={styles.title}>{domain}</Text>
              <StatusBadge
                label={statusLabel}
                tone={
                  isPaidOrOverridden
                    ? item.kind === "past_escalation" || item.row.event_kind === "overridden"
                      ? "amber"
                      : "emerald"
                    : "crimson"
                }
              />
            </View>

            <SecurityCard style={styles.card}>
              <View style={styles.rowBetween}>
                <Text style={styles.label}>
                  {isPaidOrOverridden ? "Verified Amount" : "Amount Requested"}
                </Text>
                <Text style={styles.amountVal} testID="detail-amount">
                  {isPaidOrOverridden
                    ? `${formatAtomicUsdc(amountAtomic)} USDC`
                    : `$0.00 spent (${formatAtomicUsdc(amountAtomic)} blocked)`}
                </Text>
              </View>

              <View style={styles.rowStack}>
                <Text style={styles.label}>Destination payTo Pubkey</Text>
                <Base58Pill value={payToPubkey} />
              </View>

              <View style={styles.rowStack}>
                <Text style={styles.label}>Origin URL</Text>
                <Text style={styles.monoText}>{originUrl}</Text>
              </View>

              {txSignature ? (
                <View style={styles.rowStack} testID="detail-solscan-section">
                  <Text style={styles.label}>Solscan Devnet Proof</Text>
                  <Base58Pill
                    value={txSignature}
                    kind="tx"
                    showSolscanLink
                  />
                  <Pressable onPress={handleOpenSolscan}>
                    <Text style={styles.solscanLink}>
                      View on Solscan (Devnet) ↗
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </SecurityCard>

            <UntrustedContextBox
              agentTask={agentTask}
              agentReferrerUrl={agentReferrerUrl}
            />

            {uiPrefs.developerMode ? (
              <SecurityCard style={styles.card} testID="detail-dev-technical-block">
                <Text style={styles.devHeader}>DEVELOPER DIAGNOSTICS</Text>
                {errorCode ? (
                  <View style={styles.rowStack}>
                    <Text style={styles.label}>Error / Policy Code</Text>
                    <Text style={styles.monoText}>{errorCode}</Text>
                  </View>
                ) : null}
                {rawPayload ? (
                  <View style={styles.rowStack}>
                    <Text style={styles.label}>Raw PAYMENT-REQUIRED</Text>
                    <Text style={styles.rawJson}>
                      {JSON.stringify(rawPayload, null, 2)}
                    </Text>
                  </View>
                ) : null}
              </SecurityCard>
            ) : null}
          </ScrollView>

          <ActionButton
            label="Close"
            variant="outline"
            onPress={closeDetailSheet}
            testID="detail-sheet-close-btn"
          />
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  sheet: {
    maxHeight: "88%",
    backgroundColor: COLORS.cardSurface,
    borderTopLeftRadius: RADII.md,
    borderTopRightRadius: RADII.md,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  scrollContent: {
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 17,
    color: COLORS.textPrimary,
    flex: 1,
  },
  card: {
    gap: SPACING.md,
    backgroundColor: COLORS.canvas,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  rowStack: {
    gap: 4,
  },
  label: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  amountVal: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  monoText: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  solscanLink: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.emerald,
  },
  devHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.amber,
  },
  rawJson: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.untrustedSurface,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
  },
});
