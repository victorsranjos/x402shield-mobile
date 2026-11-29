import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import {
  buildSolscanAccountUrl,
  buildSolscanTxUrl,
  truncateBase58,
} from "@x402shield/shared";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";

export interface Base58PillProps {
  value: string;
  kind?: "account" | "tx";
  showSolscanLink?: boolean;
  head?: number;
  tail?: number;
  labelPrefix?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const Base58Pill: React.FC<Base58PillProps> = ({
  value,
  kind = "account",
  showSolscanLink = false,
  head = 4,
  tail = 4,
  labelPrefix,
  style,
  testID,
}) => {
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    await Clipboard.setStringAsync(value);
    setCopied(true);
    if (timerRef.current) {
      clearTimeout(timerRef.current);
    }
    timerRef.current = setTimeout(() => {
      setCopied(false);
    }, 2000);
  };

  const handleOpenSolscan = async () => {
    try {
      const url =
        kind === "tx" ? buildSolscanTxUrl(value) : buildSolscanAccountUrl(value);
      await Linking.openURL(url);
    } catch {
      // Ignore malformed signature/pubkey links gracefully
    }
  };

  const displayStr = truncateBase58(value, head, tail);

  return (
    <View style={[styles.row, style]} testID={testID}>
      <Pressable
        onPress={handleCopy}
        accessibilityRole="button"
        accessibilityLabel={`Copy ${value}`}
        testID={testID ? `${testID}-copy` : "base58-copy-btn"}
        style={({ pressed }) => [
          styles.pill,
          pressed && styles.pillPressed,
        ]}
      >
        {labelPrefix ? (
          <Text style={styles.prefix}>{labelPrefix} </Text>
        ) : null}
        <Text style={styles.monoText} numberOfLines={1}>
          {displayStr}
        </Text>
        <Text style={[styles.copyLabel, copied && styles.copiedLabel]}>
          {copied ? "Copied" : "Copy"}
        </Text>
      </Pressable>

      {showSolscanLink ? (
        <Pressable
          onPress={handleOpenSolscan}
          accessibilityRole="link"
          accessibilityLabel="Open on Solscan Devnet"
          testID={testID ? `${testID}-solscan` : "base58-solscan-btn"}
          style={({ pressed }) => [
            styles.solscanBtn,
            pressed && styles.pillPressed,
          ]}
        >
          <Text style={styles.solscanText}>Solscan ↗</Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.xs,
    flexWrap: "wrap",
  },
  pill: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
    gap: 6,
  },
  pillPressed: {
    opacity: 0.78,
  },
  prefix: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  monoText: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  copyLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  copiedLabel: {
    color: COLORS.emerald,
  },
  solscanBtn: {
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 5,
  },
  solscanText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 11,
    color: COLORS.emerald,
  },
});
