import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { SecurityCard, StatusBadge } from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";

export interface V12ProtectionCardProps {
  developerMode: boolean;
}

export const V12ProtectionCard: React.FC<V12ProtectionCardProps> = ({
  developerMode,
}) => {
  return (
    <SecurityCard style={styles.card} testID="v12-protection-card">
      <View style={styles.headerRow}>
        <Text style={styles.title}>
          {developerMode
            ? "V12 Protocol Firewall"
            : "Built-In Scam & Exploit Shield"}
        </Text>
        <StatusBadge label="ALWAYS ON" tone="emerald" />
      </View>

      <View style={styles.ruleRow}>
        <Text style={styles.ruleLabel}>
          {developerMode
            ? "🔒 TransferChecked-only framing"
            : "🔒 Block ApproveChecked Spoofing"}
        </Text>
        <StatusBadge label="LOCKED ON" tone="emerald" />
      </View>

      <View style={styles.ruleRow}>
        <Text style={styles.ruleLabel}>
          {developerMode
            ? "🔒 Verify HTTP 402 domain signature"
            : "🔒 SIWx Origin Binding"}
        </Text>
        <StatusBadge label="LOCKED ON" tone="emerald" />
      </View>

      <Text style={styles.footerText}>
        Enforced deterministically — cannot be disabled, and overrides are hard-locked when violated.
      </Text>
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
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
    fontFamily: FONTS.uiSemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
    flexShrink: 1,
  },
  ruleRow: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  ruleLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textPrimary,
    flex: 1,
  },
  footerText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
});
