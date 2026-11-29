import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { EscalationRow } from "@x402shield/shared";
import { parseAtomicBigInt } from "@x402shield/shared";
import {
  Base58Pill,
  SecurityCard,
  StatusBadge,
  UntrustedContextBox,
} from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import { formatAtomicUsdc } from "../../utils/formatting";

export interface TransactionDiffCardProps {
  escalation: EscalationRow;
  treasuryUsdcAtomic: bigint;
  sessionPubkey: string;
}

export const TransactionDiffCard: React.FC<TransactionDiffCardProps> = ({
  escalation,
  treasuryUsdcAtomic,
  sessionPubkey,
}) => {
  const [isRawExpanded, setIsRawExpanded] = useState(false);

  const requestedAtomic = parseAtomicBigInt(escalation.amount_atomic);
  const afterAtomic =
    treasuryUsdcAtomic >= requestedAtomic
      ? treasuryUsdcAtomic - requestedAtomic
      : 0n;

  const isSiwxMismatch = escalation.v12_exploit === "siwx_origin_mismatch";
  const isApproveSpoof = escalation.v12_exploit === "approve_checked_spoof";

  return (
    <View style={styles.stack} testID="transaction-diff-card">
      <SecurityCard style={styles.zone1Card} testID="diff-zone-1-verified">
        <Text style={styles.zoneHeader}>VERIFIED FIREWALL DIFF</Text>

        <View style={styles.diffRow}>
          <Text style={styles.rowLabel}>Vault Impact</Text>
          <View style={styles.rightAlign}>
            <Text style={styles.impactDelta} testID="diff-vault-delta">
              -{formatAtomicUsdc(requestedAtomic)} USDC
            </Text>
            <Text style={styles.impactRange}>
              {formatAtomicUsdc(treasuryUsdcAtomic)} → {formatAtomicUsdc(afterAtomic)}
            </Text>
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.diffRow}>
          <Text style={styles.rowLabel}>Paywall Origin</Text>
          <View style={styles.rightAlign}>
            <Text style={styles.monoValue} numberOfLines={2}>
              {escalation.origin_url}
            </Text>
            <StatusBadge
              label={isSiwxMismatch ? "MISMATCH" : "MATCH"}
              tone={isSiwxMismatch ? "crimson" : "emerald"}
              testID="siwx-status-badge"
            />
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.diffRow}>
          <Text style={styles.rowLabel}>Instruction Check</Text>
          <StatusBadge
            label={isApproveSpoof ? "ApproveChecked spoof" : "TransferChecked"}
            tone={isApproveSpoof ? "crimson" : "emerald"}
            testID="instruction-check-badge"
          />
        </View>

        <View style={styles.divider} />

        <View style={styles.diffRow}>
          <Text style={styles.rowLabel}>Destination payTo ATA</Text>
          <View style={styles.rightAlign}>
            <Base58Pill
              value={escalation.pay_to_pubkey}
              testID="diff-payto-pill"
            />
            <StatusBadge
              label={escalation.is_allowlisted ? "ALLOWLISTED" : "UNRECOGNIZED"}
              tone={escalation.is_allowlisted ? "emerald" : "amber"}
            />
          </View>
        </View>

        <View style={styles.divider} />

        <View style={styles.diffRow}>
          <Text style={styles.rowLabel}>Facilitator & Session</Text>
          <View style={styles.rightAlign}>
            <Text style={styles.monoValue}>{escalation.facilitator_label}</Text>
            <Base58Pill value={sessionPubkey} testID="diff-session-pill" />
          </View>
        </View>
      </SecurityCard>

      <UntrustedContextBox
        agentTask={escalation.agent_task}
        agentReferrerUrl={escalation.agent_referrer_url}
      />

      <SecurityCard style={styles.accordionCard}>
        <Pressable
          testID="raw-402-accordion-toggle"
          onPress={() => setIsRawExpanded((prev) => !prev)}
          style={styles.accordionHeader}
        >
          <Text style={styles.accordionTitle}>
            Raw HTTP 402 & Technical Details
          </Text>
          <Text style={styles.accordionChevron}>
            {isRawExpanded ? "▲" : "▼"}
          </Text>
        </Pressable>

        {isRawExpanded ? (
          <View style={styles.rawBody} testID="raw-402-accordion-body">
            {escalation.prompt_injection_vector ? (
              <View style={styles.rawSection}>
                <Text style={styles.rawLabel}>Prompt-Injection Vector</Text>
                <Text style={styles.rawMono}>
                  {escalation.prompt_injection_vector}
                </Text>
              </View>
            ) : null}
            {escalation.preflight_sim_log ? (
              <View style={styles.rawSection}>
                <Text style={styles.rawLabel}>Preflight Simulation</Text>
                <Text style={styles.rawMono}>{escalation.preflight_sim_log}</Text>
              </View>
            ) : null}
            <View style={styles.rawSection}>
              <Text style={styles.rawLabel}>PAYMENT-REQUIRED</Text>
              <Text style={styles.rawMono}>
                {JSON.stringify(escalation.raw_payment_required, null, 2)}
              </Text>
            </View>
          </View>
        ) : null}
      </SecurityCard>
    </View>
  );
};

const styles = StyleSheet.create({
  stack: {
    gap: SPACING.md,
  },
  zone1Card: {
    gap: SPACING.md,
  },
  zoneHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 11,
    letterSpacing: 0.8,
    color: COLORS.textSecondary,
    textTransform: "uppercase",
  },
  diffRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: SPACING.md,
  },
  rowLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
    minWidth: 110,
  },
  rightAlign: {
    flex: 1,
    alignItems: "flex-end",
    gap: 4,
  },
  impactDelta: {
    fontFamily: FONTS.monoBold,
    fontVariant: ["tabular-nums"],
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  impactRange: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  monoValue: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textPrimary,
    textAlign: "right",
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  accordionCard: {
    padding: 0,
    overflow: "hidden",
  },
  accordionHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: SPACING.lg,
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
  rawBody: {
    backgroundColor: COLORS.untrustedSurface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  rawSection: {
    gap: 4,
  },
  rawLabel: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 11,
    color: COLORS.textSecondary,
    textTransform: "uppercase",
  },
  rawMono: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 11,
    lineHeight: 16,
    color: COLORS.textSecondary,
    backgroundColor: COLORS.canvas,
    borderRadius: RADII.sm,
    padding: SPACING.sm,
  },
});
