import React from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { COLORS, RADII, SPACING } from "../../theme/tokens";

export type SecurityCardVariant = "default" | "threat" | "warning" | "safe" | "bannerThreat";

export interface SecurityCardProps {
  children: React.ReactNode;
  variant?: SecurityCardVariant;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const SecurityCard: React.FC<SecurityCardProps> = ({
  children,
  variant = "default",
  style,
  testID,
}) => {
  const borderColor =
    variant === "threat" || variant === "bannerThreat"
      ? COLORS.crimson
      : variant === "warning"
        ? COLORS.amber
        : variant === "safe"
          ? COLORS.emerald
          : COLORS.border;

  const backgroundColor =
    variant === "bannerThreat" ? COLORS.threatBannerBg : COLORS.cardSurface;

  return (
    <View
      testID={testID}
      style={[
        styles.card,
        { borderColor, backgroundColor },
        style,
      ]}
    >
      {children}
    </View>
  );
};

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: RADII.md,
    padding: SPACING.lg,
  },
});
