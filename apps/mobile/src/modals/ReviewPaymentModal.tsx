import React, { useEffect, useState } from "react";
import {
  BackHandler,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { SecurityCard } from "../components/primitives";
import { HoldTimerHeader } from "../components/review/HoldTimerHeader";
import {
  SafeHierarchyActionBar,
  type ReviewInFlightAction,
} from "../components/review/SafeHierarchyActionBar";
import { ThreatSummaryBanner } from "../components/review/ThreatSummaryBanner";
import { TransactionDiffCard } from "../components/review/TransactionDiffCard";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, SPACING } from "../theme/tokens";
import { computeRemainingSeconds } from "../utils/formatting";

export const ReviewPaymentModal: React.FC = () => {
  const {
    reviewModal,
    bridgeState,
    vaultState,
    uiPrefs,
    minimizeReviewModal,
    closeReviewModal,
    denyEscalation,
    openKillModal,
    openOverrideModal,
  } = useApp();

  const escalation = bridgeState.pendingEscalations.find(
    (e) => e.id === reviewModal.escalationId
  );

  const [nowMs, setNowMs] = useState(() => Date.now());
  const [inFlightAction, setInFlightAction] =
    useState<ReviewInFlightAction>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const remainingSeconds = escalation
    ? computeRemainingSeconds(escalation.expires_at, nowMs)
    : 0;
  const isExpired = Boolean(escalation && remainingSeconds === 0);

  useEffect(() => {
    if (!reviewModal.visible || !escalation) return;
    setNowMs(Date.now());
    setActionError(null);
    const id = setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => clearInterval(id);
  }, [reviewModal.visible, escalation?.id, escalation?.expires_at]);

  // Android hardware Back minimizes safely without approving or denying (fe-07)
  useEffect(() => {
    if (!reviewModal.visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      minimizeReviewModal();
      return true;
    });
    return () => sub.remove();
  }, [reviewModal.visible, minimizeReviewModal]);

  if (!reviewModal.visible || !escalation) {
    return null;
  }

  const sessionPubkey =
    vaultState.activeSession?.sessionPubkey.toBase58() ??
    escalation.session_pda;
  const sessionIsActive = Boolean(
    vaultState.activeSession && vaultState.activeSession.isActive
  );

  const handleDeny = async () => {
    if (isExpired || inFlightAction !== null) return;
    setActionError(null);
    setInFlightAction("deny");
    try {
      await denyEscalation(escalation.id);
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : "Failed to deny payment"
      );
    } finally {
      setInFlightAction(null);
    }
  };

  const handleKill = () => {
    if (inFlightAction !== null || !sessionIsActive) return;
    openKillModal("escalation");
  };

  const handleApprove = () => {
    if (
      escalation.v12_exploit !== "none" ||
      isExpired ||
      inFlightAction !== null
    ) {
      return;
    }
    openOverrideModal(escalation.id);
  };

  return (
    <Modal
      visible={reviewModal.visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={minimizeReviewModal}
      testID="review-payment-modal"
    >
      <SafeAreaView style={styles.container}>
        <HoldTimerHeader
          remainingSeconds={remainingSeconds}
          isExpired={isExpired}
          developerMode={uiPrefs.developerMode}
          onMinimize={minimizeReviewModal}
        />

        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
        >
          <ThreatSummaryBanner
            v12Exploit={escalation.v12_exploit}
            simErrorCode={escalation.sim_error_code}
            amountAtomic={escalation.amount_atomic}
            perTxCapAtomic={vaultState.policyVault?.perTxCap}
            originUrl={escalation.origin_url}
            isAllowlisted={escalation.is_allowlisted}
            isExpired={isExpired}
            developerMode={uiPrefs.developerMode}
          />

          <TransactionDiffCard
            escalation={escalation}
            treasuryUsdcAtomic={vaultState.treasuryUsdcAtomic}
            sessionPubkey={sessionPubkey}
          />

          {actionError ? (
            <SecurityCard variant="threat" testID="review-action-error">
              <Text style={styles.errorText}>{actionError}</Text>
            </SecurityCard>
          ) : null}
        </ScrollView>

        <SafeHierarchyActionBar
          v12Exploit={escalation.v12_exploit}
          isExpired={isExpired}
          sessionIsActive={sessionIsActive}
          inFlightAction={inFlightAction}
          onDeny={() => {
            void handleDeny();
          }}
          onKill={handleKill}
          onApprove={handleApprove}
          onCloseExpired={closeReviewModal}
        />
      </SafeAreaView>
    </Modal>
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
  },
  errorText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
