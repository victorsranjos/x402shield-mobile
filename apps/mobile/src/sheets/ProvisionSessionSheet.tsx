import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { isValidSolanaBase58 } from "@x402shield/shared";
import { ActionButton, SecurityCard } from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";

export const ProvisionSessionSheet: React.FC = () => {
  const {
    provisionSheet,
    vaultState,
    uiPrefs,
    updateProxyUrl,
    closeProvisionSheet,
    closeSessionRevokedModal,
    fetchSessionPubkeyFromProxy,
    registerSessionOnChain,
  } = useApp();

  const [proxyUrlInput, setProxyUrlInput] = useState(uiPrefs.proxyUrl);
  const [sessionPubkeyInput, setSessionPubkeyInput] = useState("");
  const [fetchingProxy, setFetchingProxy] = useState(false);
  const [proxyNotice, setProxyNotice] = useState<string | null>(null);
  const [inFlightTx, setInFlightTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  useEffect(() => {
    if (provisionSheet.visible) {
      setProxyUrlInput(uiPrefs.proxyUrl);
      setProxyNotice(null);
      setTxError(null);
    }
  }, [provisionSheet.visible, uiPrefs.proxyUrl]);

  if (!provisionSheet.visible) {
    return null;
  }

  const hasActiveSession = Boolean(
    vaultState.activeSession && vaultState.activeSession.isActive
  );
  const trimmedPubkey = sessionPubkeyInput.trim();
  const isHexInput = /^0x/i.test(trimmedPubkey);
  const pubkeyError =
    trimmedPubkey.length > 0 && (isHexInput || !isValidSolanaBase58(trimmedPubkey))
      ? "Must be a valid Solana Base58 address"
      : null;
  const canSubmit =
    !hasActiveSession &&
    !inFlightTx &&
    trimmedPubkey.length > 0 &&
    pubkeyError === null;

  const handleFetchFromProxy = async () => {
    if (fetchingProxy || inFlightTx) return;
    setProxyNotice(null);
    setTxError(null);
    setFetchingProxy(true);
    updateProxyUrl(proxyUrlInput);
    try {
      const pubkey = await fetchSessionPubkeyFromProxy(proxyUrlInput);
      setSessionPubkeyInput(pubkey);
    } catch {
      setProxyNotice("Proxy unreachable — paste Base58 pubkey manually");
    } finally {
      setFetchingProxy(false);
    }
  };

  const handleRegister = async () => {
    if (!canSubmit) return;
    setTxError(null);
    setInFlightTx(true);
    try {
      await registerSessionOnChain(trimmedPubkey);
      const fromRevoked = provisionSheet.fromRevokedModal;
      setSessionPubkeyInput("");
      closeProvisionSheet();
      if (fromRevoked) {
        closeSessionRevokedModal();
      }
    } catch (err) {
      setTxError(
        err instanceof Error
          ? err.message
          : "Failed to register session on Devnet"
      );
    } finally {
      setInFlightTx(false);
    }
  };

  const handleDismiss = () => {
    if (inFlightTx) return;
    closeProvisionSheet();
  };

  return (
    <Modal
      visible={provisionSheet.visible}
      transparent
      animationType="slide"
      onRequestClose={handleDismiss}
      testID="provision-session-sheet"
    >
      <Pressable style={styles.backdrop} onPress={handleDismiss}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.title}>Pair Ephemeral Agent Key</Text>
          <Text style={styles.sub}>
            Generate a hot session key inside your local x402Shield proxy or paste its Base58 public key.
          </Text>

          {hasActiveSession ? (
            <SecurityCard variant="warning" testID="duplicate-session-guard">
              <Text style={styles.warnText}>
                An active session already exists on-chain. Kill it before pairing a new key.
              </Text>
            </SecurityCard>
          ) : null}

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Local Proxy URL</Text>
            <TextInput
              testID="provision-proxy-url-input"
              editable={!inFlightTx}
              value={proxyUrlInput}
              onChangeText={setProxyUrlInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://10.0.2.2:8787"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />
            <ActionButton
              label="Fetch Key from Proxy"
              variant="outline"
              onPress={() => {
                void handleFetchFromProxy();
              }}
              loading={fetchingProxy}
              loadingLabel="Requesting proxy..."
              disabled={inFlightTx || hasActiveSession}
              testID="fetch-proxy-session-btn"
            />
            {proxyNotice ? (
              <Text style={styles.warnText} testID="provision-proxy-fallback-notice">
                {proxyNotice}
              </Text>
            ) : null}
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Ephemeral Session Pubkey (Base58)</Text>
            <TextInput
              testID="provision-pubkey-input"
              editable={!inFlightTx}
              value={sessionPubkeyInput}
              onChangeText={setSessionPubkeyInput}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="Paste Solana Base58 pubkey"
              placeholderTextColor={COLORS.textMuted}
              style={[styles.input, styles.monoInput]}
            />
            {pubkeyError ? (
              <Text style={styles.errorText} testID="provision-pubkey-error">
                {pubkeyError}
              </Text>
            ) : null}
          </View>

          {txError ? (
            <SecurityCard variant="threat" testID="provision-tx-error">
              <Text style={styles.errorCardText}>{txError}</Text>
            </SecurityCard>
          ) : null}

          <ActionButton
            label="Register Session via MWA (24h TTL)"
            variant="emerald"
            onPress={() => {
              void handleRegister();
            }}
            disabled={!canSubmit}
            loading={inFlightTx}
            testID="register-session-mwa-btn"
          />

          <ActionButton
            label="Cancel"
            variant="outline"
            onPress={handleDismiss}
            disabled={inFlightTx}
            testID="cancel-provision-btn"
          />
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
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  sub: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
  },
  fieldGroup: {
    gap: SPACING.xs,
  },
  label: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  input: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  monoInput: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
  },
  warnText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.amber,
  },
  errorText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
  errorCardText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
