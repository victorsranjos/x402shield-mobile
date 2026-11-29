import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { SessionKeyAccount } from "@x402shield/shared";
import {
  ActionButton,
  Base58Pill,
  SecurityCard,
  StatusBadge,
} from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import { formatAtomicUsdc } from "../../utils/formatting";

export interface SessionStatusCardProps {
  activeSession: SessionKeyAccount | null;
  rolling1hSpendAtomic: bigint;
  rolling1hCapAtomic: bigint;
  agentUsdcAtomic: bigint;
  developerMode: boolean;
  hasRevokedProof: boolean;
  isConfirmingMwa?: boolean;
  onPressKill: () => void;
  onPressPair: () => void;
  onPressViewProof: () => void;
}

export const SessionStatusCard: React.FC<SessionStatusCardProps> = ({
  activeSession,
  rolling1hSpendAtomic,
  rolling1hCapAtomic,
  agentUsdcAtomic,
  developerMode,
  hasRevokedProof,
  isConfirmingMwa = false,
  onPressKill,
  onPressPair,
  onPressViewProof,
}) => {
  const isSessionActive = Boolean(activeSession && activeSession.isActive);

  if (!isSessionActive) {
    return (
      <SecurityCard style={styles.card} testID="session-status-card-inactive">
        <View style={styles.headerRow}>
          <Text style={styles.cardTitle}>
            {developerMode ? "SessionKey PDA" : "AI Agent Session"}
          </Text>
          <StatusBadge
            label={hasRevokedProof ? "REVOKED" : "NO ACTIVE SESSION"}
            tone={hasRevokedProof ? "crimson" : "neutral"}
          />
        </View>

        <Text style={styles.noSessionTitle}>
          No Active Proxy Session — Pair Ephemeral Key
        </Text>
        <Text style={styles.noSessionCopy}>
          No AI agent can spend from your vault right now.
        </Text>

        {hasRevokedProof ? (
          <Pressable
            onPress={onPressViewProof}
            testID="view-revoked-proof-link"
            hitSlop={6}
          >
            <Text style={styles.viewProofLink}>View Proof →</Text>
          </Pressable>
        ) : null}

        <ActionButton
          label="Pair Ephemeral Key"
          variant="emerald"
          onPress={onPressPair}
          loading={isConfirmingMwa}
          testID="pair-ephemeral-key-btn"
        />
      </SecurityCard>
    );
  }

  // Exact integer percentage (0..100+) using bigint math
  const ratioPct =
    rolling1hCapAtomic > 0n
      ? Number((rolling1hSpendAtomic * 100n) / rolling1hCapAtomic)
      : 0;
  const barPct = Math.min(100, Math.max(0, ratioPct));
  const meterColor =
    ratioPct >= 100
      ? COLORS.crimson
      : ratioPct >= 80
        ? COLORS.amber
        : COLORS.emerald;

  const killLabel = agentUsdcAtomic > 0n ? "Kill & Sweep" : "Kill";

  return (
    <SecurityCard style={styles.card} testID="session-status-card-active">
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>
          {developerMode ? "SessionKey PDA" : "AI Agent Session"}
        </Text>
        <StatusBadge label="ACTIVE" tone="emerald" />
      </View>

      {activeSession ? (
        <Base58Pill
          value={activeSession.sessionPubkey.toBase58()}
          testID="session-pubkey-pill"
        />
      ) : null}

      <View style={styles.velocityBlock}>
        <View style={styles.velocityHeader}>
          <Text style={styles.velocityLabel}>Rolling 1h Velocity</Text>
          <Text style={styles.velocityValue} testID="velocity-meter-readout">
            {formatAtomicUsdc(rolling1hSpendAtomic)} /{" "}
            {formatAtomicUsdc(rolling1hCapAtomic)}
          </Text>
        </View>
        <View style={styles.progressTrack}>
          <View
            testID="velocity-progress-fill"
            style={[
              styles.progressFill,
              { width: `${barPct}%`, backgroundColor: meterColor },
            ]}
          />
        </View>
      </View>

      <ActionButton
        label={killLabel}
        variant="crimson"
        onPress={onPressKill}
        loading={isConfirmingMwa}
        testID="session-kill-btn"
      />
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  cardTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  noSessionTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  noSessionCopy: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  viewProofLink: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.emerald,
  },
  velocityBlock: {
    gap: SPACING.xs,
  },
  velocityHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  velocityLabel: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  velocityValue: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  progressTrack: {
    height: 8,
    borderRadius: RADII.pill,
    backgroundColor: COLORS.elevatedSurface,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: RADII.pill,
  },
});
