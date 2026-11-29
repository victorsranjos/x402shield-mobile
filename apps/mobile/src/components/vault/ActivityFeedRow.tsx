import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { PaymentEventRow } from "@x402shield/shared";
import { StatusBadge, type StatusBadgeTone } from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import {
  extractDomainFromUrl,
  formatAtomicUsdc,
  formatRelativeTimestamp,
} from "../../utils/formatting";

export interface ActivityFeedRowProps {
  row: PaymentEventRow;
  onPress: (row: PaymentEventRow) => void;
}

export const ActivityFeedRow: React.FC<ActivityFeedRowProps> = ({ row, onPress }) => {
  const isV12 = row.v12_exploit !== "none";
  const isPaid = row.status === "paid";
  const isOverridden = row.event_kind === "overridden";

  let badgeLabel = "BLOCKED";
  let badgeTone: StatusBadgeTone = "crimson";
  if (isOverridden) {
    badgeLabel = "OVERRIDDEN";
    badgeTone = "amber";
  } else if (isPaid) {
    badgeLabel = "PAID";
    badgeTone = "emerald";
  } else if (isV12) {
    badgeLabel = "V12 BLOCKED";
    badgeTone = "crimson";
  }

  const displayAmount = isPaid
    ? `-${formatAtomicUsdc(row.amount_atomic)}`
    : "$0.00 spent";

  const domain = row.merchant_label || extractDomainFromUrl(row.origin_url);

  return (
    <Pressable
      testID={`activity-row-${row.id}`}
      accessibilityRole="button"
      onPress={() => onPress(row)}
      style={({ pressed }) => [styles.rowCard, pressed && styles.rowPressed]}
    >
      <View style={styles.leftCol}>
        <Text style={styles.merchantText} numberOfLines={1}>
          {domain}
        </Text>
        <Text style={styles.timeText}>
          {formatRelativeTimestamp(row.created_at)}
        </Text>
      </View>

      <View style={styles.rightCol}>
        <Text
          style={[
            styles.amountText,
            isPaid ? styles.amountPaid : styles.amountBlocked,
          ]}
        >
          {displayAmount}
        </Text>
        <StatusBadge label={badgeLabel} tone={badgeTone} />
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  rowCard: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  rowPressed: {
    backgroundColor: COLORS.elevatedSurface,
  },
  leftCol: {
    flex: 1,
    gap: 3,
  },
  merchantText: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  timeText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  rightCol: {
    alignItems: "flex-end",
    gap: 4,
  },
  amountText: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 14,
  },
  amountPaid: {
    color: COLORS.textPrimary,
  },
  amountBlocked: {
    color: COLORS.textSecondary,
  },
});
