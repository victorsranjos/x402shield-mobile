import React, { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { ActionButton, SecurityCard } from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";
import { formatAtomicUsdc, hasMinimumSolForFees } from "../utils/formatting";
import { tryParseUsdcInput } from "../utils/policyValidation";

const QUICK_AMOUNTS = ["5.00", "10.00", "25.00", "50.00"] as const;

export const VaultTransferModal: React.FC = () => {
  const {
    transferModal,
    vaultState,
    closeTransferModal,
    depositUsdcOnChain,
    withdrawUsdcOnChain,
  } = useApp();

  const [amountInput, setAmountInput] = useState("10.00");
  const [inFlightTx, setInFlightTx] = useState(false);
  const [txError, setTxError] = useState<string | null>(null);

  useEffect(() => {
    if (transferModal.visible) {
      setTxError(null);
      setAmountInput("10.00");
    }
  }, [transferModal.visible, transferModal.mode]);

  const amountAtomic = useMemo(() => tryParseUsdcInput(amountInput), [amountInput]);

  if (!transferModal.visible) {
    return null;
  }

  const isDeposit = transferModal.mode === "deposit";
  const availableSourceAtomic = isDeposit
    ? vaultState.walletUsdcAtomic
    : vaultState.treasuryUsdcAtomic;
  const hasEnoughSol = hasMinimumSolForFees(vaultState.walletSolLamports);
  const exceedsAvailable =
    amountAtomic !== null && amountAtomic > availableSourceAtomic;
  const isZeroOrInvalid = amountAtomic === null || amountAtomic <= 0n;

  const canConfirm =
    !inFlightTx && !isZeroOrInvalid && !exceedsAvailable && hasEnoughSol;

  const handleSelectMax = () => {
    if (inFlightTx) return;
    setAmountInput(
      formatAtomicUsdc(availableSourceAtomic, {
        includeSymbol: false,
        minDecimals: 2,
        maxDecimals: 6,
      })
    );
  };

  const handleConfirm = async () => {
    if (!canConfirm || amountAtomic === null) return;
    setTxError(null);
    setInFlightTx(true);
    try {
      if (isDeposit) {
        await depositUsdcOnChain(amountAtomic);
      } else {
        await withdrawUsdcOnChain(amountAtomic);
      }
      closeTransferModal();
    } catch (err) {
      setTxError(
        err instanceof Error ? err.message : "Transfer failed on Solana Devnet"
      );
    } finally {
      setInFlightTx(false);
    }
  };

  const handleDismiss = () => {
    if (inFlightTx) return;
    closeTransferModal();
  };

  return (
    <Modal
      visible={transferModal.visible}
      transparent
      animationType="slide"
      onRequestClose={handleDismiss}
      testID="vault-transfer-modal"
    >
      <Pressable style={styles.backdrop} onPress={handleDismiss}>
        <Pressable style={styles.sheet} onPress={() => {}}>
          <Text style={styles.title}>
            {isDeposit ? "Deposit Devnet USDC" : "Withdraw Devnet USDC"}
          </Text>

          <View style={styles.balancesRow}>
            <View style={styles.balanceBox}>
              <Text style={styles.balanceLabel}>Wallet USDC</Text>
              <Text style={styles.balanceVal}>
                {formatAtomicUsdc(vaultState.walletUsdcAtomic)}
              </Text>
            </View>
            <View style={styles.balanceBox}>
              <Text style={styles.balanceLabel}>Vault USDC</Text>
              <Text style={styles.balanceVal}>
                {formatAtomicUsdc(vaultState.treasuryUsdcAtomic)}
              </Text>
            </View>
          </View>

          <View style={styles.chipRow}>
            {QUICK_AMOUNTS.map((val) => (
              <Pressable
                key={val}
                disabled={inFlightTx}
                testID={`transfer-preset-${val}`}
                onPress={() => setAmountInput(val)}
                style={[styles.chip, amountInput === val && styles.chipActive]}
              >
                <Text style={styles.chipText}>${val.split(".")[0]}</Text>
              </Pressable>
            ))}
            <Pressable
              disabled={inFlightTx}
              testID="transfer-preset-max"
              onPress={handleSelectMax}
              style={styles.chip}
            >
              <Text style={styles.chipText}>Max</Text>
            </Pressable>
          </View>

          <TextInput
            testID="transfer-amount-input"
            editable={!inFlightTx}
            value={amountInput}
            onChangeText={setAmountInput}
            keyboardType="decimal-pad"
            placeholder="0.00"
            placeholderTextColor={COLORS.textMuted}
            style={styles.input}
          />

          {!hasEnoughSol ? (
            <Text style={styles.hintError} testID="transfer-low-sol-hint">
              Need Devnet SOL for fees (at least 0.01 SOL)
            </Text>
          ) : isDeposit && vaultState.walletUsdcAtomic === 0n ? (
            <Text style={styles.hintWarn} testID="transfer-need-usdc-hint">
              Need Devnet USDC in your MWA wallet to deposit
            </Text>
          ) : exceedsAvailable ? (
            <Text style={styles.hintError} testID="transfer-over-balance-hint">
              Exceeds available balance ({formatAtomicUsdc(availableSourceAtomic)})
            </Text>
          ) : null}

          {txError ? (
            <SecurityCard variant="threat" testID="transfer-tx-error">
              <Text style={styles.errorText}>{txError}</Text>
            </SecurityCard>
          ) : null}

          <ActionButton
            label={
              isDeposit ? "Confirm Deposit via MWA" : "Confirm Withdraw via MWA"
            }
            variant="emerald"
            onPress={() => {
              void handleConfirm();
            }}
            disabled={!canConfirm}
            loading={inFlightTx}
            testID="transfer-confirm-mwa-btn"
          />

          <ActionButton
            label="Cancel"
            variant="outline"
            onPress={handleDismiss}
            disabled={inFlightTx}
            testID="transfer-cancel-btn"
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
  balancesRow: {
    flexDirection: "row",
    gap: SPACING.md,
  },
  balanceBox: {
    flex: 1,
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
    gap: 2,
  },
  balanceLabel: {
    fontFamily: FONTS.uiRegular,
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  balanceVal: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  chipRow: {
    flexDirection: "row",
    gap: SPACING.xs,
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
    color: COLORS.textPrimary,
  },
  input: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.md,
    fontFamily: FONTS.monoBold,
    fontVariant: ["tabular-nums"],
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  hintError: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
  hintWarn: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.amber,
  },
  errorText: {
    fontFamily: FONTS.uiRegular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
});
