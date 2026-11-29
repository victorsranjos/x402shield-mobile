import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";

export type StatusBadgeTone = "emerald" | "amber" | "crimson" | "neutral";

export interface StatusBadgeProps {
  label: string;
  tone?: StatusBadgeTone;
  solid?: boolean;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

const TONE_MAP: Record<
  StatusBadgeTone,
  { color: string; bg: string; border: string }
> = {
  emerald: {
    color: COLORS.emerald,
    bg: COLORS.emeraldBg,
    border: COLORS.emeraldBorder,
  },
  amber: {
    color: COLORS.amber,
    bg: COLORS.amberBg,
    border: COLORS.amberBorder,
  },
  crimson: {
    color: COLORS.crimson,
    bg: COLORS.crimsonBg,
    border: COLORS.crimsonBorder,
  },
  neutral: {
    color: COLORS.textSecondary,
    bg: COLORS.elevatedSurface,
    border: COLORS.border,
  },
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  label,
  tone = "neutral",
  solid = false,
  style,
  testID,
}) => {
  const palette = TONE_MAP[tone];

  return (
    <View
      testID={testID}
      style={[
        styles.badge,
        solid
          ? {
              backgroundColor:
                tone === "crimson" ? COLORS.threatBannerBg : palette.color,
              borderColor: palette.color,
            }
          : {
              backgroundColor: palette.bg,
              borderColor: palette.border,
            },
        style,
      ]}
    >
      <View
        style={[
          styles.dot,
          { backgroundColor: solid ? COLORS.textWhite : palette.color },
        ]}
      />
      <Text
        style={[
          styles.label,
          { color: solid ? COLORS.textWhite : palette.color },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "flex-start",
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  label: {
    fontFamily: FONTS.uiMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.4,
    textTransform: "uppercase",
    fontVariant: ["tabular-nums"],
  },
});
