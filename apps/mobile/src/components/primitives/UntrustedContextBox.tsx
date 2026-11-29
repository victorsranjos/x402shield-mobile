import React from "react";
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { AGENT_REFERRER_URL_MAX_LENGTH, AGENT_TASK_MAX_LENGTH } from "@x402shield/shared";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import { sanitizeAgentContext } from "../../utils/formatting";

export interface UntrustedContextBoxProps {
  agentTask?: string | null;
  agentReferrerUrl?: string | null;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export const UntrustedContextBox: React.FC<UntrustedContextBoxProps> = ({
  agentTask,
  agentReferrerUrl,
  style,
  testID,
}) => {
  const sanitized = sanitizeAgentContext(
    agentTask?.slice(0, AGENT_TASK_MAX_LENGTH),
    agentReferrerUrl?.slice(0, AGENT_REFERRER_URL_MAX_LENGTH)
  );
  const hasAny = Boolean(sanitized.task || sanitized.referrerUrl);

  return (
    <View testID={testID ?? "untrusted-context-box"} style={[styles.box, style]}>
      <View style={styles.headerRow}>
        <View style={styles.claimPill}>
          <Text style={styles.claimPillText}>UNVERIFIED AGENT CLAIM</Text>
        </View>
      </View>

      {!hasAny ? (
        <Text style={styles.emptyText}>No agent context provided</Text>
      ) : (
        <View style={styles.rows}>
          {sanitized.task ? (
            <View style={styles.row}>
              <Text style={styles.fieldLabel}>Agent Task</Text>
              <Text style={styles.fieldValue}>{sanitized.task}</Text>
            </View>
          ) : null}
          {sanitized.referrerUrl ? (
            <View style={styles.row}>
              <Text style={styles.fieldLabel}>Referring URL</Text>
              <Text style={styles.fieldMono}>{sanitized.referrerUrl}</Text>
            </View>
          ) : null}
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    backgroundColor: COLORS.untrustedSurface,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.untrustedBorder,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
  },
  claimPill: {
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.untrustedBorder,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 2,
  },
  claimPillText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 10,
    letterSpacing: 0.6,
    color: COLORS.textSecondary,
    textTransform: "uppercase",
  },
  emptyText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textMuted,
  },
  rows: {
    gap: SPACING.xs,
  },
  row: {
    gap: 2,
  },
  fieldLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 11,
    color: COLORS.textMuted,
    textTransform: "uppercase",
  },
  fieldValue: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  fieldMono: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textSecondary,
    lineHeight: 17,
  },
});
