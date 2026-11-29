import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { StatusBadge } from "../primitives";
import { COLORS, FONTS, SPACING, TOUCH_TARGET } from "../../theme/tokens";
import { formatCountdownMmSs } from "../../utils/formatting";

export interface HoldTimerHeaderProps {
  remainingSeconds: number;
  isExpired: boolean;
  developerMode: boolean;
  onMinimize: () => void;
}

export const HoldTimerHeader: React.FC<HoldTimerHeaderProps> = ({
  remainingSeconds,
  isExpired,
  developerMode,
  onMinimize,
}) => {
  const isUrgent = !isExpired && remainingSeconds <= 15;
  const timerLabel = isExpired
    ? "EXPIRED · 00:00"
    : `HTTP HOLD · ${formatCountdownMmSs(remainingSeconds)}`;
  const timerTone = isExpired || isUrgent ? "crimson" : "amber";

  return (
    <View style={styles.header} testID="hold-timer-header">
      <Pressable
        testID="review-minimize-btn"
        accessibilityRole="button"
        accessibilityLabel="Minimize review modal"
        onPress={onMinimize}
        style={({ pressed }) => [styles.minimizeBtn, pressed && styles.pressed]}
      >
        <Text style={styles.chevron}>‹</Text>
      </Pressable>

      <View style={styles.centerCol}>
        <Text style={styles.title}>Review Payment</Text>
        <StatusBadge
          label={developerMode ? "HALTED ON-CHAIN" : "$0.00 LEFT YOUR WALLET"}
          tone="emerald"
          testID="zero-spend-reassurance-badge"
        />
      </View>

      <View style={styles.rightCol}>
        <StatusBadge
          label={timerLabel}
          tone={timerTone}
          testID="hold-countdown-pill"
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  header: {
    backgroundColor: COLORS.canvas,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  minimizeBtn: {
    minWidth: TOUCH_TARGET.minHeight,
    minHeight: TOUCH_TARGET.minHeight,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.7,
  },
  chevron: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 28,
    color: COLORS.textPrimary,
    lineHeight: 30,
  },
  centerCol: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  rightCol: {
    alignItems: "flex-end",
  },
});
