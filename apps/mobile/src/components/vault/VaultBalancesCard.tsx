import React from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  ActionButton,
  Base58Pill,
  SecurityCard,
  StatusBadge,
} from "../primitives";
import { COLORS, FONTS, RADII, SPACING, TYPOGRAPHY } from "../../theme/tokens";
import { formatAtomicUsdc, formatLamportsToSol } from "../../utils/formatting";

export interface VaultBalancesCardProps {
  vaultPda: string;
  treasuryUsdcAtomic: bigint;
  perTxCapAtomic: bigint;
  agentUsdcAtomic: bigint;
  agentSolLamports: bigint;
  developerMode: boolean;
  loading: boolean;
  hasError: boolean;
  onPressDeposit: () => void;
  onPressWithdraw: () => void;
}

export const VaultBalancesCard: React.FC<VaultBalancesCardProps> = ({
  vaultPda,
  treasuryUsdcAtomic,
  perTxCapAtomic,
  agentUsdcAtomic,
  agentSolLamports,
  developerMode,
  loading,
  hasError,
  onPressDeposit,
  onPressWithdraw,
}) => {
  const canDeposit = !loading && !hasError;
  const canWithdraw = !loading && !hasError && treasuryUsdcAtomic > 0n;
  const hasDust = agentUsdcAtomic > 0n;

  return (
    <View style={styles.stack} testID="vault-balances-card">
      <SecurityCard style={styles.heroCard}>
        <View style={styles.headerRow}>
          <Text style={styles.cardLabel}>
            {developerMode ? "PolicyVault PDA" : "Protected Treasury"}
          </Text>
          {developerMode ? (
            <Base58Pill
              value={vaultPda}
              showSolscanLink
              testID="vault-pda-pill"
            />
          ) : null}
        </View>

        <Text style={TYPOGRAPHY.monoHero} testID="treasury-usdc-balance">
          {formatAtomicUsdc(treasuryUsdcAtomic)}
        </Text>

        <Text style={styles.capSubline}>
          Max{" "}
          <Text style={styles.capMono}>{formatAtomicUsdc(perTxCapAtomic)}</Text> /
          request
        </Text>

        <View style={styles.actionRow}>
          <ActionButton
            label="Deposit"
            variant="emerald"
            onPress={onPressDeposit}
            disabled={!canDeposit}
            style={styles.actionBtn}
            testID="vault-deposit-btn"
          />
          <ActionButton
            label="Withdraw"
            variant="outline"
            onPress={onPressWithdraw}
            disabled={!canWithdraw}
            style={styles.actionBtn}
            testID="vault-withdraw-btn"
          />
        </View>
      </SecurityCard>

      <View style={styles.agentStrip} testID="agent-wallet-strip">
        <View style={styles.agentTopRow}>
          <Text style={styles.agentLabel}>
            {developerMode ? "Agent Hot Key" : "Agent Wallet"}
          </Text>
          <StatusBadge
            label={hasDust ? "MID-PAYMENT · SWEEPABLE" : "EMPTY AT REST"}
            tone={hasDust ? "amber" : "emerald"}
            testID="agent-rest-badge"
          />
        </View>
        <Text style={styles.agentBalanceLine} numberOfLines={1} testID="agent-balance-readout">
          {formatAtomicUsdc(agentUsdcAtomic, { includeSymbol: false })} USDC ·{" "}
          {formatLamportsToSol(agentSolLamports)} SOL
        </Text>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.sm,
  },
  heroCard: {
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.sm,
  },
  cardLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  capSubline: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  capMono: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    color: COLORS.textPrimary,
  },
  actionRow: {
    flexDirection: "row",
    gap: SPACING.md,
  },
  actionBtn: {
    flex: 1,
  },
  agentStrip: {
    backgroundColor: COLORS.untrustedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    gap: SPACING.xs,
  },
  agentTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  agentLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  agentBalanceLine: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
