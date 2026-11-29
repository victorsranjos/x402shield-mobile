import React, { useEffect, useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from "react-native";
import type { EscalationRow } from "@x402shield/shared";
import {
  ActionButton,
  SecurityCard,
  StatusBadge,
  type StatusBadgeTone,
} from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import {
  computeRemainingSeconds,
  extractDomainFromUrl,
  formatAtomicUsdc,
  formatCountdownMmSs,
  formatRelativeTimestamp,
} from "../utils/formatting";

export const AlertsScreen: React.FC = () => {
  const { bridgeState, refreshAll, openReviewModal, openDetailSheet } = useApp();
  const [refreshing, setRefreshing] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const { activeHolds, expiredFromPending } = useMemo(() => {
    const active: EscalationRow[] = [];
    const expired: EscalationRow[] = [];
    for (const row of bridgeState.pendingEscalations) {
      if (computeRemainingSeconds(row.expires_at, nowMs) > 0) {
        active.push(row);
      } else {
        expired.push({ ...row, status: "expired" });
      }
    }
    active.sort((a, b) => Date.parse(a.expires_at) - Date.parse(b.expires_at));
    return { activeHolds: active, expiredFromPending: expired };
  }, [bridgeState.pendingEscalations, nowMs]);

  useEffect(() => {
    if (activeHolds.length === 0) return;
    setNowMs(Date.now());
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [activeHolds.length]);

  const pastLog = useMemo(() => {
    const combined = [...expiredFromPending, ...bridgeState.pastEscalations];
    const seen = new Set<string>();
    return combined.filter((row) => {
      if (seen.has(row.id)) return false;
      seen.add(row.id);
      return true;
    });
  }, [expiredFromPending, bridgeState.pastEscalations]);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const renderHeader = () => (
    <View style={styles.headerStack}>
      <Text style={styles.sectionHeader}>ACTIVE HOLDS QUEUE</Text>

      {activeHolds.length === 0 ? (
        <SecurityCard testID="alerts-calm-empty-state" style={styles.calmCard}>
          <StatusBadge label="ZERO ACTIVE THREATS" tone="emerald" />
          <Text style={styles.calmCopy}>
            All agent payments are currently within policy.
          </Text>
        </SecurityCard>
      ) : (
        <View style={styles.queueStack} testID="alerts-active-queue">
          {activeHolds.map((item) => {
            const rem = computeRemainingSeconds(item.expires_at, nowMs);
            const domain = extractDomainFromUrl(item.origin_url);
            const isV12 = item.v12_exploit !== "none";
            return (
              <SecurityCard
                key={item.id}
                variant="bannerThreat"
                style={styles.activeHoldCard}
                testID={`active-hold-card-${item.id}`}
              >
                <View style={styles.rowBetween}>
                  <StatusBadge
                    label={`HTTP HOLD · ${formatCountdownMmSs(rem)}`}
                    tone="amber"
                    solid
                  />
                  {isV12 ? (
                    <StatusBadge label="V12 LOCKED" tone="crimson" solid />
                  ) : null}
                </View>

                <Text style={styles.holdAmount}>
                  {formatAtomicUsdc(item.amount_atomic)} USDC
                </Text>
                <Text style={styles.holdDomain}>{domain}</Text>

                <ActionButton
                  label="Review Payment →"
                  variant="outline"
                  onPress={() => openReviewModal(item.id)}
                  testID={`review-hold-btn-${item.id}`}
                />
              </SecurityCard>
            );
          })}
        </View>
      )}

      <Text style={[styles.sectionHeader, styles.historyTitle]}>
        PAST ESCALATIONS LOG
      </Text>
    </View>
  );

  const renderPastRow = ({ item }: { item: EscalationRow }) => {
    const statusUpper = item.status.toUpperCase();
    let tone: StatusBadgeTone = "neutral";
    if (item.status === "overridden") tone = "amber";
    if (item.status === "killed" || item.status === "expired") tone = "crimson";

    return (
      <Pressable
        testID={`past-escalation-row-${item.id}`}
        onPress={() => openDetailSheet({ kind: "past_escalation", row: item })}
        style={({ pressed }) => [styles.pastRow, pressed && styles.pastRowPressed]}
      >
        <View style={styles.pastLeft}>
          <Text style={styles.pastDomain} numberOfLines={1}>
            {extractDomainFromUrl(item.origin_url)}
          </Text>
          <Text style={styles.pastTime}>
            {formatRelativeTimestamp(item.created_at, nowMs)}
          </Text>
        </View>
        <View style={styles.pastRight}>
          <Text style={styles.pastAmount}>
            {formatAtomicUsdc(item.amount_atomic)}
          </Text>
          <StatusBadge label={statusUpper} tone={tone} />
        </View>
      </Pressable>
    );
  };

  return (
    <View style={styles.container} testID="alerts-screen">
      <FlatList<EscalationRow>
        data={pastLog}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={renderHeader}
        ListEmptyComponent={
          <SecurityCard testID="alerts-no-history-card">
            <Text style={styles.emptyHistory}>No past escalations recorded</Text>
          </SecurityCard>
        }
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        contentContainerStyle={styles.listContent}
        renderItem={renderPastRow}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.emerald}
            colors={[COLORS.emerald]}
          />
        }
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  listContent: {
    padding: SPACING.lg,
    paddingBottom: SPACING.xxl,
  },
  headerStack: {
    gap: SPACING.md,
    marginBottom: SPACING.md,
  },
  sectionHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 12,
    letterSpacing: 0.9,
    color: COLORS.textSecondary,
  },
  historyTitle: {
    marginTop: SPACING.sm,
  },
  calmCard: {
    gap: SPACING.sm,
  },
  calmCopy: {
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  queueStack: {
    gap: SPACING.md,
  },
  activeHoldCard: {
    gap: SPACING.sm,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: SPACING.xs,
  },
  holdAmount: {
    fontFamily: FONTS.monoBold,
    fontVariant: ["tabular-nums"],
    fontSize: 22,
    color: COLORS.textWhite,
  },
  holdDomain: {
    fontFamily: FONTS.uiMedium,
    fontSize: 14,
    color: "rgba(255,255,255,0.9)",
  },
  pastRow: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md,
  },
  pastRowPressed: {
    backgroundColor: COLORS.elevatedSurface,
  },
  pastLeft: {
    flex: 1,
    gap: 3,
  },
  pastDomain: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  pastTime: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  pastRight: {
    alignItems: "flex-end",
    gap: 4,
  },
  pastAmount: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  separator: {
    height: SPACING.sm,
  },
  emptyHistory: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: "center",
  },
});
