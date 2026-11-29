import React from "react";
import { StyleSheet, Text } from "react-native";
import type { V12ExploitType } from "@x402shield/shared";
import { SecurityCard, StatusBadge } from "../primitives";
import { COLORS, FONTS, SPACING } from "../../theme/tokens";
import {
  buildPlainEnglishThreatSummary,
  getProtocolThreatCode,
} from "../../utils/formatting";

export interface ThreatSummaryBannerProps {
  v12Exploit: V12ExploitType;
  simErrorCode: string;
  amountAtomic: bigint | string;
  perTxCapAtomic?: bigint;
  originUrl: string;
  isAllowlisted: boolean;
  isExpired: boolean;
  developerMode: boolean;
}

export const ThreatSummaryBanner: React.FC<ThreatSummaryBannerProps> = ({
  v12Exploit,
  simErrorCode,
  amountAtomic,
  perTxCapAtomic,
  originUrl,
  isAllowlisted,
  isExpired,
  developerMode,
}) => {
  if (isExpired) {
    return (
      <SecurityCard
        variant="threat"
        style={styles.card}
        testID="threat-summary-banner"
      >
        <StatusBadge label="EXPIRED" tone="crimson" />
        <Text style={styles.expiredTitle}>
          90s Hold Expired — Auto-Blocked ($0.00 Spent)
        </Text>
      </SecurityCard>
    );
  }

  const isV12 = v12Exploit !== "none";
  const summary = buildPlainEnglishThreatSummary({
    v12Exploit,
    amountAtomic,
    perTxCapAtomic,
    originUrl,
    isAllowlisted,
    simErrorCode,
  });
  const protocolCode = getProtocolThreatCode(v12Exploit, simErrorCode);

  return (
    <SecurityCard
      variant={isV12 ? "bannerThreat" : "warning"}
      style={styles.card}
      testID="threat-summary-banner"
    >
      <StatusBadge
        label={isV12 ? "V12 LOCKED" : "POLICY BREACH"}
        tone={isV12 ? "crimson" : "amber"}
        solid={isV12}
      />
      <Text style={isV12 ? styles.v12Summary : styles.policySummary}>
        {summary}
      </Text>
      {developerMode ? (
        <Text style={styles.devCode} testID="threat-dev-code">
          {protocolCode}
        </Text>
      ) : null}
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.sm,
  },
  v12Summary: {
    fontFamily: FONTS.uiMedium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textWhite,
  },
  policySummary: {
    fontFamily: FONTS.uiMedium,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textPrimary,
  },
  expiredTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  devCode: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textPrimary,
    marginTop: 2,
  },
});
