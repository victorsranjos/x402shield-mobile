import React from "react";
import { StyleSheet, Text, View } from "react-native";
import type { SessionKillSource } from "@x402shield/shared";
import { SecurityCard, StatusBadge } from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";

export interface RevocationProofHeaderProps {
  killSource: SessionKillSource;
  developerMode: boolean;
}

export const RevocationProofHeader: React.FC<RevocationProofHeaderProps> = ({
  killSource,
  developerMode,
}) => {
  const step01Label =
    killSource === "escalation" ? "Threat Blocked" : "Session Halted";

  return (
    <View style={styles.container} testID="revocation-proof-header">
      <View style={styles.topRow}>
        <View style={styles.shieldMark}>
          <Text style={styles.shieldText}>🛡</Text>
        </View>
        <StatusBadge
          label={developerMode ? "REVOKED · is_active = false" : "REVOKED"}
          tone="crimson"
          testID="revoked-status-badge"
        />
      </View>

      <Text style={styles.headline}>Agent Stopped · Funds Safe</Text>

      <SecurityCard style={styles.traceCard}>
        <Text style={styles.traceHeader}>EXECUTION TRACE</Text>

        <View style={styles.stepRow}>
          <Text style={styles.stepIndex}>01</Text>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle} testID="trace-step-01">
              {step01Label}
            </Text>
            <Text style={styles.stepSub}>
              Agent spending path halted immediately
            </Text>
          </View>
        </View>

        <View style={styles.stepRow}>
          <Text style={styles.stepIndex}>02</Text>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Key Revoked</Text>
            <Text style={styles.stepSub}>
              is_active = false confirmed on Solana Devnet
            </Text>
          </View>
        </View>

        <View style={styles.stepRow}>
          <Text style={styles.stepIndex}>03</Text>
          <View style={styles.stepContent}>
            <Text style={styles.stepTitle}>Treasury Safe</Text>
            <Text style={styles.stepSub}>
              SPL Delegate clawback/sweep verified
            </Text>
          </View>
        </View>
      </SecurityCard>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    gap: SPACING.md,
  },
  topRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  shieldMark: {
    width: 40,
    height: 40,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.emeraldBg,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  shieldText: {
    fontSize: 18,
  },
  headline: {
    fontFamily: FONTS.uiBold,
    fontSize: 22,
    color: COLORS.textPrimary,
  },
  traceCard: {
    gap: SPACING.md,
  },
  traceHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.textSecondary,
  },
  stepRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: SPACING.md,
  },
  stepIndex: {
    fontFamily: FONTS.monoBold,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.emerald,
    paddingTop: 1,
  },
  stepContent: {
    flex: 1,
    gap: 2,
  },
  stepTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  stepSub: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
});
