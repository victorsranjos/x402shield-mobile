import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { COLORS, FONTS, SPACING } from "../../theme/tokens";
import type { RealtimeStatus } from "../../types/app";

export interface DegradedConnectionBannerProps {
  rpcHealthy: boolean;
  realtimeStatus: RealtimeStatus;
}

export const DegradedConnectionBanner: React.FC<DegradedConnectionBannerProps> = ({
  rpcHealthy,
  realtimeStatus,
}) => {
  const isRealtimeDegraded = realtimeStatus === "degraded";
  if (rpcHealthy && !isRealtimeDegraded) {
    return null;
  }

  const isCritical = !rpcHealthy && isRealtimeDegraded;
  const message = !rpcHealthy
    ? "Solana Devnet RPC unreachable — balances may be stale"
    : "Realtime bridge disconnected — reconnecting for live alerts";

  return (
    <View
      testID="degraded-connection-banner"
      style={[
        styles.banner,
        {
          backgroundColor: isCritical ? COLORS.threatBannerBg : COLORS.amberBg,
          borderBottomColor: isCritical ? COLORS.crimson : COLORS.amberBorder,
        },
      ]}
    >
      <Text
        style={[
          styles.text,
          { color: isCritical ? COLORS.textWhite : COLORS.amber },
        ]}
      >
        {message}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  banner: {
    borderBottomWidth: 1,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.xs + 2,
  },
  text: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    textAlign: "center",
  },
});
