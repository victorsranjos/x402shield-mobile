import React, { useEffect } from "react";
import {
  BackHandler,
  Modal,
  ScrollView,
  StyleSheet,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DustClawbackAndSolscanCard } from "../components/revoked/DustClawbackAndSolscanCard";
import { RevocationProofHeader } from "../components/revoked/RevocationProofHeader";
import { SessionRevokedActions } from "../components/revoked/SessionRevokedActions";
import { useApp } from "../state/AppContext";
import { COLORS, SPACING } from "../theme/tokens";

export const SessionRevokedModal: React.FC = () => {
  const {
    sessionRevokedModal,
    vaultState,
    uiPrefs,
    provisionSheet,
    closeSessionRevokedModal,
    openProvisionSheet,
  } = useApp();

  const proof = sessionRevokedModal.proof;

  useEffect(() => {
    if (!sessionRevokedModal.visible) return;
    const sub = BackHandler.addEventListener("hardwareBackPress", () => {
      closeSessionRevokedModal();
      return true;
    });
    return () => sub.remove();
  }, [sessionRevokedModal.visible, closeSessionRevokedModal]);

  if (!sessionRevokedModal.visible || !proof) {
    return null;
  }

  const hasActiveSession = Boolean(
    vaultState.activeSession && vaultState.activeSession.isActive
  );

  return (
    <Modal
      visible={sessionRevokedModal.visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={closeSessionRevokedModal}
      testID="session-revoked-modal"
    >
      <SafeAreaView style={styles.container}>
        <ScrollView contentContainerStyle={styles.scrollContent}>
          <RevocationProofHeader
            killSource={proof.killSource}
            developerMode={uiPrefs.developerMode}
          />

          <DustClawbackAndSolscanCard
            protectedTreasuryAtomic={proof.protectedTreasuryAtomic}
            sweptDustAtomic={proof.sweptDustAtomic}
            revokedSessionPubkey={proof.revokedSessionPubkey}
            killTxSignature={proof.killTxSignature}
            logs={proof.logs}
          />
        </ScrollView>

        <SessionRevokedActions
          hasActiveSession={hasActiveSession}
          isProvisioning={provisionSheet.visible}
          onPressProvision={() => openProvisionSheet(true)}
          onPressReturnToVault={closeSessionRevokedModal}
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
    gap: SPACING.lg,
  },
});
