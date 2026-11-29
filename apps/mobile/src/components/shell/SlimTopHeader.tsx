import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { truncateBase58 } from "@x402shield/shared";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";

export interface SlimTopHeaderProps {
  ownerPubkey: string;
  onPressWalletChip: () => void;
}

export const SlimTopHeader: React.FC<SlimTopHeaderProps> = ({
  ownerPubkey,
  onPressWalletChip,
}) => {
  return (
    <View style={styles.header} testID="slim-top-header">
      <View style={styles.brandRow}>
        <View style={styles.shieldMark}>
          <Text style={styles.shieldIcon}>🛡</Text>
        </View>
        <Text style={styles.brandText}>x402Shield</Text>
      </View>

      <Pressable
        testID="header-wallet-chip"
        accessibilityRole="button"
        accessibilityLabel="Open wallet account sheet"
        onPress={onPressWalletChip}
        style={({ pressed }) => [styles.walletChip, pressed && styles.chipPressed]}
      >
        <View style={styles.devnetDot} />
        <Text style={styles.walletText}>
          Devnet · {truncateBase58(ownerPubkey)}
        </Text>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.canvas,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  brandRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  shieldMark: {
    width: 28,
    height: 28,
    borderRadius: RADII.sm,
    backgroundColor: COLORS.emeraldBg,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  shieldIcon: {
    fontSize: 14,
  },
  brandText: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 17,
    color: COLORS.textPrimary,
  },
  walletChip: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    gap: 6,
  },
  chipPressed: {
    backgroundColor: COLORS.elevatedSurface,
  },
  devnetDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: COLORS.emerald,
  },
  walletText: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textPrimary,
  },
});
