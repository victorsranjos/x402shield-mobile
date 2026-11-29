import React from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from "react-native";
import { COLORS, FONTS, RADII, SPACING, TOUCH_TARGET } from "../../theme/tokens";

export type ActionButtonVariant = "emerald" | "amber" | "crimson" | "outline";

export interface ActionButtonProps {
  label: string;
  onPress: () => void;
  variant?: ActionButtonVariant;
  disabled?: boolean;
  locked?: boolean;
  lockReason?: string;
  loading?: boolean;
  loadingLabel?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const ActionButton: React.FC<ActionButtonProps> = ({
  label,
  onPress,
  variant = "emerald",
  disabled = false,
  locked = false,
  lockReason,
  loading = false,
  loadingLabel = "Confirming on Devnet...",
  style,
  testID,
}) => {
  const isBlocked = disabled || locked || loading;

  const containerStyle = locked
    ? styles.lockedContainer
    : variant === "emerald"
      ? styles.emeraldContainer
      : variant === "amber"
        ? styles.amberContainer
        : variant === "crimson"
          ? styles.crimsonContainer
          : styles.outlineContainer;

  const textColor = locked
    ? COLORS.textMuted
    : variant === "emerald" || variant === "amber"
      ? COLORS.canvas
      : COLORS.textWhite;

  const handlePress = () => {
    if (isBlocked) {
      return;
    }
    onPress();
  };

  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ disabled: isBlocked, busy: loading }}
      disabled={isBlocked}
      onPress={handlePress}
      style={({ pressed }) => [
        styles.base,
        containerStyle,
        disabled && !locked && !loading && styles.disabledOpacity,
        pressed && !isBlocked && styles.pressedOpacity,
        style,
      ]}
    >
      {loading ? (
        <View style={styles.row}>
          <ActivityIndicator
            size="small"
            color={variant === "emerald" || variant === "amber" ? COLORS.canvas : COLORS.textWhite}
          />
          <Text style={[styles.label, { color: textColor }]}>{loadingLabel}</Text>
        </View>
      ) : locked ? (
        <View style={styles.lockedContent}>
          <Text style={[styles.label, { color: COLORS.textSecondary }]}>
            🔒 {label}
          </Text>
          {lockReason ? (
            <Text style={styles.lockReasonText}>{lockReason}</Text>
          ) : null}
        </View>
      ) : (
        <Text style={[styles.label, { color: textColor }]}>{label}</Text>
      )}
    </Pressable>
  );
};

const styles = StyleSheet.create({
  base: {
    minHeight: TOUCH_TARGET.minHeight,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
  },
  emeraldContainer: {
    backgroundColor: COLORS.emerald,
    borderColor: COLORS.emerald,
  },
  amberContainer: {
    backgroundColor: COLORS.amber,
    borderColor: COLORS.amber,
  },
  crimsonContainer: {
    backgroundColor: COLORS.threatBannerBg,
    borderColor: COLORS.crimson,
  },
  outlineContainer: {
    backgroundColor: COLORS.cardSurface,
    borderColor: COLORS.border,
  },
  lockedContainer: {
    backgroundColor: COLORS.lockedBg,
    borderColor: COLORS.border,
  },
  disabledOpacity: {
    opacity: 0.45,
  },
  pressedOpacity: {
    opacity: 0.85,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  lockedContent: {
    alignItems: "center",
    gap: 2,
  },
  label: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    textAlign: "center",
  },
  lockReasonText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 11,
    color: COLORS.crimson,
    textAlign: "center",
  },
});
