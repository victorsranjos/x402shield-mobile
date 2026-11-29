import React, { useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  ActionButton,
  Base58Pill,
  DevModeToggle,
  StatusBadge,
} from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";

export const WalletAccountSheet: React.FC = () => {
  const {
    auth,
    uiPrefs,
    walletSheetVisible,
    setWalletSheetVisible,
    setDeveloperMode,
    toggleRedTeamMode,
    setQuickTourVisible,
    disconnectWallet,
  } = useApp();

  const [togglingRedTeam, setTogglingRedTeam] = useState(false);
  const [redTeamError, setRedTeamError] = useState<string | null>(null);
  const [disconnecting, setDisconnecting] = useState(false);

  if (!walletSheetVisible || !auth.ownerPubkey) {
    return null;
  }

  const handleToggleRedTeam = async (next: boolean) => {
    setRedTeamError(null);
    setTogglingRedTeam(true);
    try {
      await toggleRedTeamMode(next);
    } catch (err) {
      setRedTeamError(
        err instanceof Error
          ? err.message
          : "Failed to sync Demo Red-Team Mode with Supabase"
      );
    } finally {
      setTogglingRedTeam(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    try {
      await disconnectWallet();
    } finally {
      setDisconnecting(false);
    }
  };

  return (
    <Modal
      visible={walletSheetVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setWalletSheetVisible(false)}
      testID="wallet-account-sheet"
    >
      <Pressable
        style={styles.backdrop}
        onPress={() => setWalletSheetVisible(false)}
      >
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Connected Wallet</Text>
            <StatusBadge label="SOLANA DEVNET" tone="emerald" />
          </View>

          <Base58Pill
            value={auth.ownerPubkey}
            showSolscanLink
            testID="wallet-sheet-pubkey-pill"
          />

          <View style={styles.divider} />

          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Developer View</Text>
              <Text style={styles.settingSub}>
                Show PDA addresses, raw HTTP 402 headers & Anchor codes
              </Text>
            </View>
            <DevModeToggle
              value={uiPrefs.developerMode}
              onToggle={setDeveloperMode}
            />
          </View>

          <View style={styles.settingRow}>
            <View style={styles.settingInfo}>
              <Text style={styles.settingTitle}>Demo Red-Team Mode</Text>
              <Text style={styles.settingSub}>
                Enables live proxy attack simulator bar on Vault
              </Text>
            </View>
            <Switch
              testID="demo-red-team-switch"
              value={uiPrefs.redTeamMode}
              disabled={togglingRedTeam}
              onValueChange={(val) => {
                void handleToggleRedTeam(val);
              }}
              trackColor={{ false: COLORS.border, true: COLORS.amber }}
              thumbColor={COLORS.textWhite}
            />
          </View>

          {redTeamError ? (
            <Text style={styles.errorText} testID="red-team-sync-error">
              {redTeamError}
            </Text>
          ) : null}

          <ActionButton
            label="30s Quick Tour"
            variant="outline"
            onPress={() => {
              setWalletSheetVisible(false);
              setQuickTourVisible(true);
            }}
            testID="wallet-sheet-quick-tour-btn"
          />

          <ActionButton
            label="Disconnect Wallet"
            variant="crimson"
            onPress={() => {
              void handleDisconnect();
            }}
            loading={disconnecting}
            loadingLabel="Disconnecting..."
            testID="wallet-sheet-disconnect-btn"
          />

          <Pressable
            onPress={() => setWalletSheetVisible(false)}
            style={styles.closeBtn}
            testID="wallet-sheet-close-btn"
          >
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.7)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: COLORS.cardSurface,
    borderTopLeftRadius: RADII.md,
    borderTopRightRadius: RADII.md,
    borderTopWidth: 1,
    borderColor: COLORS.border,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.border,
  },
  settingRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: SPACING.md,
  },
  settingInfo: {
    flex: 1,
    gap: 2,
  },
  settingTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  settingSub: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  errorText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
  closeBtn: {
    alignItems: "center",
    paddingVertical: SPACING.sm,
  },
  closeText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
});
