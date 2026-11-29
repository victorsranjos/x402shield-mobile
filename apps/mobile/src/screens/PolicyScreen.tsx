import React, { useState } from "react";
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { MerchantAllowlistCard } from "../components/policy/MerchantAllowlistCard";
import { PolicySaveBar } from "../components/policy/PolicySaveBar";
import { SpendCapsEditor } from "../components/policy/SpendCapsEditor";
import { V12ProtectionCard } from "../components/policy/V12ProtectionCard";
import { SecurityCard } from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";

export const PolicyScreen: React.FC = () => {
  const {
    vaultState,
    uiPrefs,
    draftPolicy,
    draftValidationErrors,
    hasUnsavedChanges,
    externalPolicyUpdateNotice,
    setDraftPolicy,
    discardPolicyDraft,
    savePolicyOnChain,
    refreshAll,
  } = useApp();

  const [refreshing, setRefreshing] = useState(false);
  const [inFlightTx, setInFlightTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refreshAll();
    } finally {
      setRefreshing(false);
    }
  };

  const handleSave = async () => {
    if (inFlightTx || draftValidationErrors.length > 0) return;
    setTxError(null);
    setInFlightTx(true);
    try {
      await savePolicyOnChain();
    } catch (err) {
      setTxError(
        err instanceof Error ? err.message : "Failed to save policy update"
      );
    } finally {
      setInFlightTx(false);
    }
  };

  const showSkeletons = vaultState.loading && !vaultState.policyVault && !vaultState.error;
  const showRpcError = Boolean(vaultState.error && !vaultState.policyVault);

  return (
    <View style={styles.container} testID="policy-screen">
      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          hasUnsavedChanges && styles.scrollWithSaveBar,
        ]}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor={COLORS.emerald}
            colors={[COLORS.emerald]}
          />
        }
      >
        {externalPolicyUpdateNotice ? (
          <SecurityCard variant="warning" testID="external-policy-update-notice">
            <View style={styles.noticeRow}>
              <Text style={styles.noticeText}>
                On-chain policy updated — Discard draft to reload
              </Text>
              <Pressable onPress={discardPolicyDraft}>
                <Text style={styles.noticeLink}>Discard</Text>
              </Pressable>
            </View>
          </SecurityCard>
        ) : null}

        {showSkeletons ? (
          <View style={styles.skeletonStack} testID="policy-loading-skeletons">
            <View style={styles.skeletonBox} />
            <View style={styles.skeletonBox} />
          </View>
        ) : showRpcError ? (
          <SecurityCard variant="threat" testID="policy-rpc-error-card">
            <Text style={styles.errorTitle}>
              Couldn't reach Solana Devnet — Pull down to retry
            </Text>
            <Text style={styles.errorSub}>{vaultState.error}</Text>
          </SecurityCard>
        ) : draftPolicy && vaultState.policyVault ? (
          <>
            <SpendCapsEditor
              draft={draftPolicy}
              current1hSpendAtomic={vaultState.policyVault.hourlySpent}
              disabled={inFlightTx}
              onChangeDraft={(updater) => {
                setTxError(null);
                setDraftPolicy((prev) => (prev ? updater(prev) : prev));
              }}
            />

            <MerchantAllowlistCard
              draft={draftPolicy}
              developerMode={uiPrefs.developerMode}
              disabled={inFlightTx}
              onChangeDraft={(updater) => {
                setTxError(null);
                setDraftPolicy((prev) => (prev ? updater(prev) : prev));
              }}
            />

            <V12ProtectionCard developerMode={uiPrefs.developerMode} />
          </>
        ) : null}
      </ScrollView>

      <PolicySaveBar
        visible={hasUnsavedChanges}
        validationErrors={draftValidationErrors}
        inFlightTx={inFlightTx}
        txError={txError}
        onDiscard={() => {
          setTxError(null);
          discardPolicyDraft();
        }}
        onSave={() => {
          void handleSave();
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  scrollContent: {
    padding: SPACING.lg,
    gap: SPACING.md,
    paddingBottom: SPACING.xxl,
  },
  scrollWithSaveBar: {
    paddingBottom: 150,
  },
  noticeRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.sm,
  },
  noticeText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.amber,
    flex: 1,
  },
  noticeLink: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 12,
    color: COLORS.textPrimary,
  },
  skeletonStack: {
    gap: SPACING.md,
  },
  skeletonBox: {
    height: 180,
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
});
