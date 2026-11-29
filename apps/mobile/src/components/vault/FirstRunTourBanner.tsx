import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { ActionButton, SecurityCard } from "../primitives";
import { COLORS, FONTS, SPACING } from "../../theme/tokens";

export interface FirstRunTourBannerProps {
  visible: boolean;
  onOpenTour: () => void;
  onDismiss: () => void;
}

export const FirstRunTourBanner: React.FC<FirstRunTourBannerProps> = ({
  visible,
  onOpenTour,
  onDismiss,
}) => {
  if (!visible) {
    return null;
  }

  return (
    <SecurityCard style={styles.card} testID="first-run-tour-banner">
      <View style={styles.headerRow}>
        <Text style={styles.title}>How x402Shield Protects Your USDC</Text>
        <Pressable onPress={onDismiss} testID="dismiss-tour-banner-btn" hitSlop={8}>
          <Text style={styles.dismissText}>Dismiss</Text>
        </Pressable>
      </View>
      <Text style={styles.copy}>
        Treasury funds stay in your on-chain PolicyVault PDA while agents run with $0.00 at rest.
      </Text>
      <ActionButton
        label="Take 30s Quick Tour"
        variant="outline"
        onPress={onOpenTour}
        testID="open-quick-tour-btn"
      />
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.sm,
    borderColor: COLORS.emeraldBorder,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
    flex: 1,
  },
  dismissText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  copy: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
});
