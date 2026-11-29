import React, { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import type { EscalationRow } from "@x402shield/shared";
import { StatusBadge } from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import {
  computeRemainingSeconds,
  extractDomainFromUrl,
  formatAtomicUsdc,
  formatCountdownMmSs,
} from "../../utils/formatting";

export interface PendingEscalationBannerProps {
  pendingEscalations: EscalationRow[];
  onPressReview: (escalationId: string) => void;
}

export const PendingEscalationBanner: React.FC<PendingEscalationBannerProps> = ({
  pendingEscalations,
  onPressReview,
}) => {
  const sorted = [...pendingEscalations].sort(
    (a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at)
  );
  const top = sorted[0] ?? null;

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showExpiredFlash, setShowExpiredFlash] = useState(false);
  const prevTopIdRef = useRef<string | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const remainingSeconds = top ? computeRemainingSeconds(top.expires_at, nowMs) : 0;

  useEffect(() => {
    if (!top) return;
    setNowMs(Date.now());
    const interval = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [top?.id, top?.expires_at]);

  useEffect(() => {
    if (top && remainingSeconds === 0 && prevTopIdRef.current === top.id) {
      setShowExpiredFlash(true);
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      flashTimerRef.current = setTimeout(() => {
        setShowExpiredFlash(false);
      }, 3500);
    }
    prevTopIdRef.current = top?.id ?? null;
  }, [top, remainingSeconds]);

  useEffect(() => {
    return () => {
      if (flashTimerRef.current) {
        clearTimeout(flashTimerRef.current);
      }
    };
  }, []);

  if (!top && !showExpiredFlash) {
    return null;
  }

  if (showExpiredFlash || (top && remainingSeconds === 0)) {
    return (
      <View style={styles.banner} testID="pending-escalation-expired-flash">
        <Text style={styles.expiredFlashText}>
          Hold Expired — Auto-Blocked ($0.00 spent)
        </Text>
      </View>
    );
  }

  if (!top) return null;

  const domain = extractDomainFromUrl(top.origin_url);
  const count = sorted.length;

  return (
    <Pressable
      testID="pending-escalation-banner"
      accessibilityRole="button"
      onPress={() => onPressReview(top.id)}
      style={({ pressed }) => [styles.banner, pressed && styles.bannerPressed]}
    >
      <View style={styles.topRow}>
        <StatusBadge
          label={`HTTP HOLD · ${formatCountdownMmSs(remainingSeconds)}`}
          tone="amber"
          solid
        />
        {count > 1 ? (
          <View style={styles.queuePill} testID="pending-queue-pill">
            <Text style={styles.queueText}>1 of {count}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.bottomRow}>
        <View style={styles.summaryCol}>
          <Text style={styles.amountText}>
            {formatAtomicUsdc(top.amount_atomic)} USDC · {domain}
          </Text>
          <Text style={styles.subText}>
            {top.v12_exploit !== "none"
              ? "V12 protocol exploit blocked — tap to inspect"
              : "Exceeds policy — biometric review required"}
          </Text>
        </View>
        <Text style={styles.reviewCta}>Review →</Text>
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  banner: {
    backgroundColor: COLORS.threatBannerBg,
    borderWidth: 1,
    borderColor: COLORS.crimson,
    borderRadius: RADII.md,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  bannerPressed: {
    opacity: 0.9,
  },
  topRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  queuePill: {
    backgroundColor: "rgba(0,0,0,0.35)",
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  queueText: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 11,
    color: COLORS.textWhite,
  },
  bottomRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.md,
  },
  summaryCol: {
    flex: 1,
    gap: 2,
  },
  amountText: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 15,
    color: COLORS.textWhite,
  },
  subText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: "rgba(255,255,255,0.88)",
  },
  reviewCta: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textWhite,
  },
  expiredFlashText: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textWhite,
    textAlign: "center",
  },
});
