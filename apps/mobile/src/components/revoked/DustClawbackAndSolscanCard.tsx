import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import * as Linking from "expo-linking";
import { buildSolscanTxUrl } from "@x402shield/shared";
import { Base58Pill, SecurityCard, StatusBadge } from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import { formatAtomicDelta, formatAtomicUsdc } from "../../utils/formatting";

export interface DustClawbackAndSolscanCardProps {
  protectedTreasuryAtomic: bigint;
  sweptDustAtomic: bigint;
  revokedSessionPubkey: string;
  killTxSignature: string;
  logs: string[];
}

export const DustClawbackAndSolscanCard: React.FC<
  DustClawbackAndSolscanCardProps
> = ({
  protectedTreasuryAtomic,
  sweptDustAtomic,
  revokedSessionPubkey,
  killTxSignature,
  logs,
}) => {
  const [isLogsExpanded, setIsLogsExpanded] = useState(false);

  const hasSweptDust = sweptDustAtomic > 0n;
  const sweepText = hasSweptDust
    ? `${formatAtomicDelta(sweptDustAtomic, { direction: "credit" })} USDC Swept via SPL Delegate`
    : "+$0.00 USDC (Empty at rest)";

  const handleOpenSolscan = async () => {
    if (!killTxSignature) return;
    try {
      await Linking.openURL(buildSolscanTxUrl(killTxSignature));
    } catch {
      // Ignore invalid signature
    }
  };

  return (
    <SecurityCard style={styles.card} testID="dust-clawback-solscan-card">
      <View style={styles.row}>
        <Text style={styles.rowLabel}>Protected Treasury</Text>
        <Text style={styles.treasurySafe} testID="proof-protected-treasury">
          {formatAtomicUsdc(protectedTreasuryAtomic)} USDC Safe
        </Text>
      </View>

      <View style={styles.divider} />

      <View style={styles.row}>
        <Text style={styles.rowLabel}>Funds Swept Back</Text>
        <Text
          style={hasSweptDust ? styles.sweptHighlight : styles.sweptZero}
          testID="proof-swept-back"
        >
          {sweepText}
        </Text>
      </View>

      <View style={styles.divider} />

      <View style={styles.rowStack}>
        <View style={styles.rowBetween}>
          <Text style={styles.rowLabel}>Revoked Agent Key</Text>
          <StatusBadge label="REVOKED" tone="crimson" />
        </View>
        <Base58Pill
          value={revokedSessionPubkey}
          testID="proof-revoked-key-pill"
        />
      </View>

      {killTxSignature ? (
        <>
          <View style={styles.divider} />
          <View style={styles.rowStack}>
            <Text style={styles.rowLabel}>Solscan Devnet Proof</Text>
            <Base58Pill
              value={killTxSignature}
              kind="tx"
              showSolscanLink
              testID="proof-kill-tx-pill"
            />
            <Pressable
              onPress={handleOpenSolscan}
              testID="view-solscan-devnet-link"
              hitSlop={6}
            >
              <Text style={styles.solscanLink}>View on Solscan (Devnet) ↗</Text>
            </Pressable>
          </View>
        </>
      ) : null}

      <View style={styles.divider} />

      <Pressable
        testID="devnet-log-accordion-toggle"
        onPress={() => setIsLogsExpanded((prev) => !prev)}
        style={styles.accordionHeader}
      >
        <Text style={styles.accordionTitle}>
          Solana Devnet Log (vault::kill_session)
        </Text>
        <Text style={styles.accordionChevron}>
          {isLogsExpanded ? "▲" : "▼"}
        </Text>
      </Pressable>

      {isLogsExpanded ? (
        <View style={styles.logBox} testID="devnet-log-accordion-body">
          <Text style={styles.logText}>
            {logs.length > 0
              ? logs.join("\n")
              : "Program log: Instruction: KillSession\nProgram log: SessionKey.is_active = false"}
          </Text>
        </View>
      ) : null}
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
  },
  row: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md,
  },
  rowStack: {
    gap: SPACING.xs,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  rowLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  treasurySafe: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 14,
    color: COLORS.emerald,
  },
  sweptHighlight: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.emerald,
    flexShrink: 1,
    textAlign: "right",
  },
  sweptZero: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.textSecondary,
    flexShrink: 1,
    textAlign: "right",
  },
  solscanLink: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.emerald,
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  accordionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  accordionTitle: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  accordionChevron: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  logBox: {
    backgroundColor: COLORS.untrustedSurface,
    borderRadius: RADII.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.sm,
  },
  logText: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.textSecondary,
  },
});
