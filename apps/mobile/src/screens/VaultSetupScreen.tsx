import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ActionButton,
  Base58Pill,
  SecurityCard,
} from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import {
  formatAtomicUsdc,
  formatLamportsToSol,
  hasMinimumSolForFees,
} from "../utils/formatting";
import { POLICY_PRESETS, tryParseUsdcInput } from "../utils/policyValidation";
import type { PolicyPresetId } from "../types/app";

const DEPOSIT_PRESETS = [
  { label: "$0", value: "0" },
  { label: "$10", value: "10.00" },
  { label: "$25", value: "25.00" },
  { label: "$50", value: "50.00" },
] as const;

export const VaultSetupScreen: React.FC = () => {
  const {
    auth,
    vaultState,
    refreshSetupBalances,
    createVaultOnChain,
    disconnectWallet,
  } = useApp();

  const [selectedPreset, setSelectedPreset] = useState<Exclude<PolicyPresetId, "custom">>(
    "balanced"
  );
  const [depositInput, setDepositInput] = useState("25.00");
  const [creating, setCreating] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  const activePreset = useMemo(
    () => POLICY_PRESETS.find((p) => p.id === selectedPreset) ?? POLICY_PRESETS[1]!,
    [selectedPreset]
  );

  const depositAtomic = useMemo(() => tryParseUsdcInput(depositInput), [depositInput]);
  const hasEnoughSol = hasMinimumSolForFees(vaultState.walletSolLamports);
  const exceedsWalletUsdc =
    depositAtomic !== null && depositAtomic > vaultState.walletUsdcAtomic;
  const zeroWalletUsdc = vaultState.walletUsdcAtomic === 0n;

  const canCreate =
    !vaultState.loading &&
    !creating &&
    hasEnoughSol &&
    depositAtomic !== null &&
    depositAtomic >= 0n &&
    !exceedsWalletUsdc;

  const handleCreate = async () => {
    if (!canCreate || depositAtomic === null) return;
    setTxError(null);
    setCreating(true);
    try {
      await createVaultOnChain({
        perTxCapAtomic: activePreset.perTxCapAtomic,
        hourlyCapAtomic: activePreset.hourlyCapAtomic,
        initialDepositAtomic: depositAtomic,
      });
    } catch (err) {
      setTxError(err instanceof Error ? err.message : "Failed to create PolicyVault");
    } finally {
      setCreating(false);
    }
  };

  return (
    <SafeAreaView style={styles.container} testID="vault-setup-screen">
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <View style={styles.headerTopRow}>
            <Text style={styles.title}>Create Protected Vault</Text>
            <Pressable
              onPress={() => {
                void disconnectWallet();
              }}
              testID="setup-disconnect-btn"
              hitSlop={8}
            >
              <Text style={styles.disconnectText}>Disconnect</Text>
            </Pressable>
          </View>
          {auth.ownerPubkey ? <Base58Pill value={auth.ownerPubkey} /> : null}
        </View>

        <SecurityCard testID="wallet-balance-preview" style={styles.sectionCard}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionHeader}>DEVNET WALLET BALANCES</Text>
            <Pressable
              onPress={() => {
                void refreshSetupBalances();
              }}
              testID="setup-refresh-balances-btn"
            >
              <Text style={styles.refreshLink}>
                {vaultState.loading ? "Refreshing..." : "Refresh"}
              </Text>
            </Pressable>
          </View>
          <View style={styles.balanceRow}>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>SOL (Rent & Gas)</Text>
              <Text style={styles.balanceValue} testID="setup-sol-balance">
                {formatLamportsToSol(vaultState.walletSolLamports)} SOL
              </Text>
            </View>
            <View style={styles.balanceItem}>
              <Text style={styles.balanceLabel}>Devnet USDC</Text>
              <Text style={styles.balanceValue} testID="setup-usdc-balance">
                {formatAtomicUsdc(vaultState.walletUsdcAtomic)}
              </Text>
            </View>
          </View>
        </SecurityCard>

        <View style={styles.section}>
          <Text style={styles.sectionHeader}>SAFETY PRESET</Text>
          <View style={styles.presetGrid}>
            {POLICY_PRESETS.map((preset) => {
              const isSelected = preset.id === selectedPreset;
              return (
                <Pressable
                  key={preset.id}
                  testID={`setup-preset-${preset.id}`}
                  onPress={() => setSelectedPreset(preset.id)}
                  style={[
                    styles.presetTile,
                    isSelected && styles.presetTileActive,
                  ]}
                >
                  <Text style={styles.presetTitle}>{preset.label}</Text>
                  <Text style={styles.presetSummary}>{preset.summary}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        <SecurityCard style={styles.sectionCard}>
          <Text style={styles.sectionHeader}>INITIAL VAULT DEPOSIT (USDC)</Text>
          <View style={styles.chipRow}>
            {DEPOSIT_PRESETS.map((chip) => {
              const chipAtomic = tryParseUsdcInput(chip.value);
              const isActive = chipAtomic !== null && chipAtomic === depositAtomic;
              return (
                <Pressable
                  key={chip.label}
                  testID={`setup-deposit-chip-${chip.label}`}
                  onPress={() => setDepositInput(chip.value)}
                  style={[styles.chip, isActive && styles.chipActive]}
                >
                  <Text style={[styles.chipText, isActive && styles.chipTextActive]}>
                    {chip.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <TextInput
            testID="setup-deposit-input"
            value={depositInput}
            onChangeText={setDepositInput}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={COLORS.textMuted}
            style={styles.input}
          />
          <Text style={styles.helperText}>
            Zero AI agent sessions are active on creation. Pair a proxy key afterwards.
          </Text>
        </SecurityCard>

        {!vaultState.loading && (!hasEnoughSol || exceedsWalletUsdc) ? (
          <SecurityCard variant="threat" testID="low-balance-guard-notice">
            <Text style={styles.guardTitle}>Action Required</Text>
            {!hasEnoughSol ? (
              <Text style={styles.guardBody}>
                Need Devnet SOL for vault rent (at least 0.01 SOL required).
              </Text>
            ) : null}
            {exceedsWalletUsdc ? (
              <Text style={styles.guardBody}>
                Exceeds wallet USDC balance ({formatAtomicUsdc(vaultState.walletUsdcAtomic)}).
              </Text>
            ) : null}
          </SecurityCard>
        ) : !vaultState.loading && zeroWalletUsdc ? (
          <SecurityCard variant="warning" testID="zero-usdc-soft-notice">
            <Text style={styles.guardTitle}>Empty Wallet USDC</Text>
            <Text style={styles.guardBody}>
              Wallet holds $0.00 Devnet USDC. You can create an empty $0 vault now and fund it later.
            </Text>
          </SecurityCard>
        ) : null}

        {txError ? (
          <SecurityCard variant="threat" testID="setup-tx-error">
            <Text style={styles.guardBody}>{txError}</Text>
          </SecurityCard>
        ) : null}
      </ScrollView>

      <View style={styles.footer}>
        <ActionButton
          label="Create Vault via MWA"
          variant="emerald"
          onPress={handleCreate}
          disabled={!canCreate}
          loading={creating}
          testID="create-vault-mwa-btn"
        />
      </View>
    </SafeAreaView>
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
  header: {
    gap: SPACING.sm,
  },
  headerTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 20,
    color: COLORS.textPrimary,
  },
  disconnectText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  section: {
    gap: SPACING.sm,
  },
  sectionCard: {
    gap: SPACING.md,
  },
  sectionHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 12,
    letterSpacing: 0.8,
    color: COLORS.textSecondary,
    textTransform: "uppercase",
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  refreshLink: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.emerald,
  },
  balanceRow: {
    flexDirection: "row",
    gap: SPACING.lg,
  },
  balanceItem: {
    flex: 1,
    gap: 4,
  },
  balanceLabel: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  balanceValue: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  presetGrid: {
    gap: SPACING.sm,
  },
  presetTile: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  presetTileActive: {
    borderColor: COLORS.emerald,
    backgroundColor: COLORS.emeraldBg,
  },
  presetTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  presetSummary: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  chipRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  chip: {
    flex: 1,
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingVertical: SPACING.sm,
    alignItems: "center",
  },
  chipActive: {
    borderColor: COLORS.emerald,
    backgroundColor: COLORS.emeraldBg,
  },
  chipText: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  chipTextActive: {
    color: COLORS.emerald,
  },
  input: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  helperText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textMuted,
  },
  guardTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
    marginBottom: 4,
  },
  guardBody: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textSecondary,
    lineHeight: 18,
  },
  footer: {
    padding: SPACING.lg,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    backgroundColor: COLORS.canvas,
  },
});
