import React, { useState } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ActionButton,
  SecurityCard,
  StatusBadge,
} from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";

const TRUST_BULLETS = [
  "Keys never leave your phone (MWA / Seed Vault)",
  "AI agent holds $0.00 at rest",
  "90-second biometric hold on risky spends",
] as const;

export const ConnectWalletScreen: React.FC = () => {
  const { auth, vaultState, connectWallet, retryConnectOrLookup } = useApp();
  const [submitting, setSubmitting] = useState(false);

  const isRestoring = auth.status === "restoring";
  const isCheckingVault = auth.status === "connected" && vaultState.loading;
  const isBusy = submitting || isRestoring || isCheckingVault;

  const errorMessage = auth.mwaError ?? (auth.status === "connected" ? vaultState.error : null);
  const isMissingWallet = Boolean(
    errorMessage && errorMessage.toLowerCase().includes("no solana mwa wallet")
  );

  const handleConnect = async () => {
    if (isBusy) return;
    setSubmitting(true);
    try {
      await connectWallet();
    } finally {
      setSubmitting(false);
    }
  };

  const handleRetry = async () => {
    if (isBusy) return;
    setSubmitting(true);
    try {
      await retryConnectOrLookup();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} testID="connect-wallet-screen">
      <View style={styles.content}>
        <View style={styles.heroBlock}>
          <View style={styles.shieldBox}>
            <Text style={styles.shieldEmoji}>🛡</Text>
          </View>
          <Text style={styles.wordmark}>x402Shield</Text>
          <StatusBadge label="SOLANA DEVNET" tone="emerald" />
          <Text style={styles.tagline}>
            Biometric payment firewall for autonomous AI agents.
          </Text>
        </View>

        {isRestoring ? (
          <View style={styles.restoringBox} testID="restoring-session-indicator">
            <ActivityIndicator size="small" color={COLORS.emerald} />
            <Text style={styles.restoringText}>Restoring wallet session...</Text>
          </View>
        ) : (
          <View style={styles.trustStrip} testID="trust-summary-strip">
            {TRUST_BULLETS.map((bullet) => (
              <View key={bullet} style={styles.bulletRow}>
                <View style={styles.bulletDot} />
                <Text style={styles.bulletText}>{bullet}</Text>
              </View>
            ))}
          </View>
        )}

        {errorMessage && !isRestoring ? (
          <SecurityCard
            variant={isMissingWallet ? "threat" : "warning"}
            testID="mwa-missing-wallet-notice"
            style={styles.noticeCard}
          >
            <Text style={styles.noticeTitle}>
              {isMissingWallet ? "No Solana MWA Wallet Found" : "Wallet Connection Issue"}
            </Text>
            <Text style={styles.noticeBody}>{errorMessage}</Text>
            <ActionButton
              label="Retry"
              variant="outline"
              onPress={handleRetry}
              disabled={isBusy}
              testID="mwa-retry-btn"
            />
          </SecurityCard>
        ) : null}
      </View>

      <View style={styles.footer}>
        {!isRestoring ? (
          <ActionButton
            label="Connect Wallet via MWA"
            variant="emerald"
            onPress={handleConnect}
            loading={submitting || isCheckingVault}
            loadingLabel={
              isCheckingVault ? "Checking vault on Devnet..." : "Connecting wallet..."
            }
            testID="connect-mwa-btn"
          />
        ) : null}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    paddingHorizontal: SPACING.xl,
    justifyContent: "space-between",
  },
  content: {
    flex: 1,
    justifyContent: "center",
    gap: SPACING.xxl,
  },
  heroBlock: {
    alignItems: "flex-start",
    gap: SPACING.md,
  },
  shieldBox: {
    width: 48,
    height: 48,
    borderRadius: RADII.md,
    backgroundColor: COLORS.emeraldBg,
    borderWidth: 1,
    borderColor: COLORS.emeraldBorder,
    alignItems: "center",
    justifyContent: "center",
  },
  shieldEmoji: {
    fontSize: 22,
  },
  wordmark: {
    fontFamily: FONTS.uiBold,
    fontSize: 28,
    color: COLORS.textPrimary,
  },
  tagline: {
    fontFamily: FONTS.uiRegular,
    fontSize: 15,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  restoringBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
    paddingVertical: SPACING.md,
  },
  restoringText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 14,
    color: COLORS.textSecondary,
  },
  trustStrip: {
    gap: SPACING.md,
  },
  bulletRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: SPACING.sm,
  },
  bulletDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: COLORS.emerald,
  },
  bulletText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    flex: 1,
  },
  noticeCard: {
    gap: SPACING.md,
  },
  noticeTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  noticeBody: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  footer: {
    paddingBottom: SPACING.xxl,
  },
});
