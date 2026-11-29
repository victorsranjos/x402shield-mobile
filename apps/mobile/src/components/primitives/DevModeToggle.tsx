import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";

export interface DevModeToggleProps {
  value: boolean;
  onToggle: (next: boolean) => void;
  testID?: string;
}

export const DevModeToggle: React.FC<DevModeToggleProps> = ({
  value,
  onToggle,
  testID = "dev-mode-toggle",
}) => {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value }}
      accessibilityLabel="Toggle Developer View"
      onPress={() => onToggle(!value)}
      style={({ pressed }) => [
        styles.pill,
        value ? styles.pillActive : styles.pillInactive,
        pressed && styles.pressed,
      ]}
    >
      <View style={[styles.dot, value ? styles.dotActive : styles.dotInactive]} />
      <Text style={[styles.label, value ? styles.labelActive : styles.labelInactive]}>
        DEV {value ? "ON" : "OFF"}
      </Text>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  pill: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
    gap: 6,
  },
  pillActive: {
    backgroundColor: COLORS.emeraldBg,
    borderColor: COLORS.emeraldBorder,
  },
  pillInactive: {
    backgroundColor: COLORS.elevatedSurface,
    borderColor: COLORS.border,
  },
  pressed: {
    opacity: 0.8,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  dotActive: {
    backgroundColor: COLORS.emerald,
  },
  dotInactive: {
    backgroundColor: COLORS.textMuted,
  },
  label: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 11,
  },
  labelActive: {
    color: COLORS.emerald,
  },
  labelInactive: {
    color: COLORS.textSecondary,
  },
});
