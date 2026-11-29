import type { TextStyle } from "react-native";

export const COLORS = {
  canvas: "#090B0E",
  cardSurface: "#12161C",
  elevatedSurface: "#1A2029",
  untrustedSurface: "#0E1217",
  border: "#232A35",
  untrustedBorder: "#334155",
  textPrimary: "#F8FAFC",
  textWhite: "#FFFFFF",
  textSecondary: "#94A3B8",
  textMuted: "#64748B",
  emerald: "#10B981",
  emeraldBg: "rgba(16, 185, 129, 0.14)",
  emeraldBorder: "rgba(16, 185, 129, 0.45)",
  amber: "#F59E0B",
  amberBg: "rgba(245, 158, 11, 0.14)",
  amberBorder: "rgba(245, 158, 11, 0.45)",
  crimson: "#EF4444",
  crimsonBg: "rgba(239, 68, 68, 0.14)",
  crimsonBorder: "rgba(239, 68, 68, 0.55)",
  threatBannerBg: "#991B1B",
  lockedBg: "#1A2029",
} as const;

export const FONTS = {
  uiRegular: "Inter_400Regular",
  uiMedium: "Inter_500Medium",
  uiSemiBold: "Inter_600SemiBold",
  uiBold: "Inter_700Bold",
  monoRegular: "JetBrainsMono_400Regular",
  monoMedium: "JetBrainsMono_500Medium",
  monoSemiBold: "JetBrainsMono_600SemiBold",
  monoBold: "JetBrainsMono_700Bold",
} as const;

export const RADII = {
  sm: 8,
  md: 12,
  pill: 999,
} as const;

export const SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const TOUCH_TARGET = {
  minHeight: 48,
} as const;

export const TYPOGRAPHY: Record<string, TextStyle> = {
  screenTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 19,
    lineHeight: 26,
    color: COLORS.textPrimary,
  },
  sectionHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 12,
    lineHeight: 16,
    letterSpacing: 0.9,
    textTransform: "uppercase",
    color: COLORS.textSecondary,
  },
  body: {
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  bodySecondary: {
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  microBadge: {
    fontFamily: FONTS.uiMedium,
    fontSize: 11,
    lineHeight: 14,
    letterSpacing: 0.5,
    textTransform: "uppercase",
  },
  monoData: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    color: COLORS.textPrimary,
  },
  monoHero: {
    fontFamily: FONTS.monoBold,
    fontSize: 32,
    lineHeight: 38,
    fontVariant: ["tabular-nums"],
    color: COLORS.textPrimary,
  },
};
