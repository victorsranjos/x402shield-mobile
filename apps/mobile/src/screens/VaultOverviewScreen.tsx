import React, { useMemo, useState } from "react";
import {
  FlatList,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { PaymentEventRow } from "@x402shield/shared";
import { SecurityCard } from "../components/primitives";
import { ActivityFeedRow } from "../components/vault/ActivityFeedRow";
import { FirstRunTourBanner } from "../components/vault/FirstRunTourBanner";
import { PendingEscalationBanner } from "../components/vault/PendingEscalationBanner";
import { RedTeamTriggerBar } from "../components/vault/RedTeamTriggerBar";
import { SessionStatusCard } from "../components/vault/SessionStatusCard";
import { VaultBalancesCard } from "../components/vault/VaultBalancesCard";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import { formatAtomicUsdc } from "../utils/formatting";

type FeedFilter = "all" | "paid" | "blocked";

export const VaultOverviewScreen: React.FC = () => {
  const {
    vaultState,
    bridgeState,
    uiPrefs,
    refreshAll,
    openReviewModal,
    openTransferModal,
    openKillModal,
    openProvisionSheet,
    openSessionRevokedModal,
    openDetailSheet,
    setRedTeamSheetVisible,
    setQuickTourVisible,
    dismissFirstRunTour,
  } = useApp();

  const [refreshing, setRefreshing] = useState(false);
  const [filter, setFilter] = useState<FeedFilter>("all");
  const [searchQuery, setSearchQuery] = useState("");

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const filteredEvents = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return bridgeState.paymentEvents.filter((row) => {
      if (filter === "paid" && row.status !== "paid") return false;
      if (filter === "blocked" && row.status !== "blocked") return false;
      if (!q) return true;
      const formatted = formatAtomicUsdc(row.amount_atomic).toLowerCase();
      return (
        row.merchant_label.toLowerCase().includes(q) ||
        row.origin_url.toLowerCase().includes(q) ||
        formatted.includes(q)
      );
    });
  }, [bridgeState.paymentEvents, filter, searchQuery]);

  const showSkeletons = vaultState.loading && !vaultState.policyVault && !vaultState.error;
  const showRpcError = Boolean(vaultState.error && !vaultState.policyVault);

  const listHeader = (
    <View style={styles.headerStack}>
      <PendingEscalationBanner
        pendingEscalations={bridgeState.pendingEscalations}
        onPressReview={openReviewModal}
      />

      {showSkeletons ? (
        <View style={styles.skeletonStack} testID="vault-loading-skeletons">
          <View style={styles.skeletonHero} />
          <View style={styles.skeletonStrip} />
          <View style={styles.skeletonSession} />
        </View>
      ) : showRpcError ? (
        <SecurityCard variant="threat" testID="vault-rpc-error-card">
          <Text style={styles.errorTitle}>
            Couldn't reach Solana Devnet — Pull down to retry
          </Text>
          <Text style={styles.errorSub}>{vaultState.error}</Text>
        </SecurityCard>
      ) : vaultState.policyVault && vaultState.vaultPda ? (
        <>
          <VaultBalancesCard
            vaultPda={vaultState.vaultPda}
            treasuryUsdcAtomic={vaultState.treasuryUsdcAtomic}
            perTxCapAtomic={vaultState.policyVault.perTxCap}
            agentUsdcAtomic={vaultState.agentUsdcAtomic}
            agentSolLamports={vaultState.agentSolLamports}
            developerMode={uiPrefs.developerMode}
            loading={vaultState.loading}
            hasError={Boolean(vaultState.error)}
            onPressDeposit={() => openTransferModal("deposit")}
            onPressWithdraw={() => openTransferModal("withdraw")}
          />

          <SessionStatusCard
            activeSession={vaultState.activeSession}
            rolling1hSpendAtomic={vaultState.policyVault.hourlySpent}
            rolling1hCapAtomic={vaultState.policyVault.hourlyCap}
            agentUsdcAtomic={vaultState.agentUsdcAtomic}
            developerMode={uiPrefs.developerMode}
            hasRevokedProof={Boolean(vaultState.lastRevokedProof)}
            onPressKill={() => openKillModal("manual_vault")}
            onPressPair={() => openProvisionSheet(false)}
            onPressViewProof={() => {
              void openSessionRevokedModal();
            }}
          />
        </>
      ) : null}

      <RedTeamTriggerBar
        visible={uiPrefs.redTeamMode}
        onPressLaunch={() => setRedTeamSheetVisible(true)}
      />

      <FirstRunTourBanner
        visible={bridgeState.paymentEvents.length === 0 && !uiPrefs.tourDismissed}
        onOpenTour={() => setQuickTourVisible(true)}
        onDismiss={dismissFirstRunTour}
      />

      <View style={styles.feedControls}>
        <Text style={styles.sectionHeader}>LIVE X402 ACTIVITY</Text>
        <TextInput
          testID="activity-search-input"
          value={searchQuery}
          onChangeText={setSearchQuery}
          placeholder="Search service, domain, or amount..."
          placeholderTextColor={COLORS.textMuted}
          style={styles.searchInput}
        />
        <View style={styles.pillRow}>
          {(["all", "paid", "blocked"] as const).map((pill) => {
            const label =
              pill === "all" ? "All" : pill === "paid" ? "Paid" : "Blocked";
            const active = filter === pill;
            return (
              <Pressable
                key={pill}
                testID={`feed-filter-${pill}`}
                onPress={() => setFilter(pill)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    active && styles.filterPillTextActive,
                  ]}
                >
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );

  const renderEmpty = () => {
    if (bridgeState.paymentEvents.length === 0) {
      return (
        <SecurityCard testID="feed-empty-card">
          <Text style={styles.emptyText}>No agent activity yet</Text>
        </SecurityCard>
      );
    }
    return (
      <SecurityCard testID="feed-filtered-empty-card" style={styles.filteredEmpty}>
        <Text style={styles.emptyText}>No matching transactions</Text>
        <Pressable
          onPress={() => {
            setFilter("all");
            setSearchQuery("");
          }}
          testID="clear-feed-filters-btn"
        >
          <Text style={styles.clearLink}>Clear filters</Text>
        </Pressable>
      </SecurityCard>
    );
  };

  return (
    <View style={styles.container} testID="vault-overview-screen">
      <FlatList<PaymentEventRow>
        data={filteredEvents}
        keyExtractor={(item) => item.id}
        ListHeaderComponent={listHeader}
        ListEmptyComponent={renderEmpty}
        contentContainerStyle={styles.listContent}
        ItemSeparatorComponent={() => <View style={styles.separator} />}
        renderItem={({ item }) => (
          <ActivityFeedRow
            row={item}
            onPress={(row) => openDetailSheet({ kind: "payment_event", row })}
          />
        )}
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
  skeletonStack: {
    gap: SPACING.sm,
  },
  skeletonHero: {
    height: 156,
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
  },
  skeletonStrip: {
    height: 64,
    backgroundColor: COLORS.elevatedSurface,
    borderRadius: RADII.md,
  },
  skeletonSession: {
    height: 140,
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
  },
  errorTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  errorSub: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  feedControls: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
  sectionHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 12,
    letterSpacing: 0.9,
    color: COLORS.textSecondary,
  },
  searchInput: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  pillRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  filterPill: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.md,
    paddingVertical: 6,
  },
  filterPillActive: {
    backgroundColor: COLORS.emeraldBg,
    borderColor: COLORS.emeraldBorder,
  },
  filterPillText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  filterPillTextActive: {
    color: COLORS.emerald,
  },
  separator: {
    height: SPACING.sm,
  },
  emptyText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textSecondary,
    textAlign: "center",
  },
  filteredEmpty: {
    alignItems: "center",
    gap: SPACING.sm,
  },
  clearLink: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.emerald,
  },
});
