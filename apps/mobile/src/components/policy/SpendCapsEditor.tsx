import React from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { SecurityCard, StatusBadge } from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import type { DraftPolicyState } from "../../types/app";
import { formatAtomicUsdc } from "../../utils/formatting";
import {
  POLICY_PRESETS,
  detectMatchingPreset,
  tryParseUsdcInput,
} from "../../utils/policyValidation";

const PER_TX_CHIPS = [
  { label: "$0.25", value: "0.25", atomic: 250_000n },
  { label: "$0.50", value: "0.50", atomic: 500_000n },
  { label: "$1.00", value: "1.00", atomic: 1_000_000n },
  { label: "$2.00", value: "2.00", atomic: 2_000_000n },
] as const;

const HOURLY_CHIPS = [
  { label: "$2.00", value: "2.00", atomic: 2_000_000n },
  { label: "$5.00", value: "5.00", atomic: 5_000_000n },
  { label: "$10.00", value: "10.00", atomic: 10_000_000n },
  { label: "$25.00", value: "25.00", atomic: 25_000_000n },
] as const;

export interface SpendCapsEditorProps {
  draft: DraftPolicyState;
  current1hSpendAtomic: bigint;
  disabled?: boolean;
  onChangeDraft: (updater: (prev: DraftPolicyState) => DraftPolicyState) => void;
}

export const SpendCapsEditor: React.FC<SpendCapsEditorProps> = ({
  draft,
  current1hSpendAtomic,
  disabled = false,
  onChangeDraft,
}) => {
  const matchingPreset = detectMatchingPreset(
    draft.perTxCapAtomic,
    draft.hourlyCapAtomic
  );

  const perTxInvalid =
    draft.perTxCapAtomic === null || draft.perTxCapAtomic <= 0n;
  const hourlyInvalid =
    draft.hourlyCapAtomic === null || draft.hourlyCapAtomic <= 0n;
  const hierarchyInvalid =
    !perTxInvalid &&
    !hourlyInvalid &&
    draft.hourlyCapAtomic! < draft.perTxCapAtomic!;

  const handleSelectPreset = (
    perTxCapAtomic: bigint,
    hourlyCapAtomic: bigint
  ) => {
    if (disabled) return;
    onChangeDraft((prev) => ({
      ...prev,
      perTxCapAtomic,
      hourlyCapAtomic,
      perTxCapInput: formatAtomicUsdc(perTxCapAtomic, {
        includeSymbol: false,
        minDecimals: 2,
        maxDecimals: 6,
      }),
      hourlyCapInput: formatAtomicUsdc(hourlyCapAtomic, {
        includeSymbol: false,
        minDecimals: 2,
        maxDecimals: 6,
      }),
    }));
  };

  return (
    <SecurityCard style={styles.card} testID="spend-caps-editor">
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>Spend Limits</Text>
        {matchingPreset === "custom" ? (
          <StatusBadge label="CUSTOM" tone="amber" testID="caps-custom-badge" />
        ) : null}
      </View>

      <View style={styles.presetGrid}>
        {POLICY_PRESETS.map((preset) => {
          const isSelected = matchingPreset === preset.id;
          return (
            <Pressable
              key={preset.id}
              disabled={disabled}
              testID={`policy-preset-${preset.id}`}
              onPress={() =>
                handleSelectPreset(preset.perTxCapAtomic, preset.hourlyCapAtomic)
              }
              style={[
                styles.presetTile,
                isSelected && styles.presetTileActive,
              ]}
            >
              <Text style={styles.presetLabel}>{preset.label}</Text>
              <Text style={styles.presetSummary}>{preset.summary}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Per-Request Cap (USDC)</Text>
        <View style={styles.chipRow}>
          {PER_TX_CHIPS.map((chip) => {
            const active = draft.perTxCapAtomic === chip.atomic;
            return (
              <Pressable
                key={chip.label}
                disabled={disabled}
                testID={`pertx-chip-${chip.label}`}
                onPress={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    perTxCapInput: chip.value,
                    perTxCapAtomic: chip.atomic,
                  }))
                }
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          testID="pertx-cap-input"
          editable={!disabled}
          value={draft.perTxCapInput}
          onChangeText={(text) => {
            const parsed = tryParseUsdcInput(text);
            onChangeDraft((prev) => ({
              ...prev,
              perTxCapInput: text,
              perTxCapAtomic: parsed,
            }));
          }}
          keyboardType="decimal-pad"
          placeholder="0.50"
          placeholderTextColor={COLORS.textMuted}
          style={styles.input}
        />
        {perTxInvalid ? (
          <Text style={styles.errorText} testID="pertx-cap-error">
            Per-request cap must be greater than $0.00
          </Text>
        ) : null}
      </View>

      <View style={styles.fieldGroup}>
        <Text style={styles.fieldLabel}>Rolling 1-Hour Velocity Cap (USDC)</Text>
        <View style={styles.chipRow}>
          {HOURLY_CHIPS.map((chip) => {
            const active = draft.hourlyCapAtomic === chip.atomic;
            return (
              <Pressable
                key={chip.label}
                disabled={disabled}
                testID={`hourly-chip-${chip.label}`}
                onPress={() =>
                  onChangeDraft((prev) => ({
                    ...prev,
                    hourlyCapInput: chip.value,
                    hourlyCapAtomic: chip.atomic,
                  }))
                }
                style={[styles.chip, active && styles.chipActive]}
              >
                <Text style={[styles.chipText, active && styles.chipTextActive]}>
                  {chip.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <TextInput
          testID="hourly-cap-input"
          editable={!disabled}
          value={draft.hourlyCapInput}
          onChangeText={(text) => {
            const parsed = tryParseUsdcInput(text);
            onChangeDraft((prev) => ({
              ...prev,
              hourlyCapInput: text,
              hourlyCapAtomic: parsed,
            }));
          }}
          keyboardType="decimal-pad"
          placeholder="5.00"
          placeholderTextColor={COLORS.textMuted}
          style={styles.input}
        />
        <Text style={styles.spentLine} testID="spent-this-hour-line">
          Spent this hour: {formatAtomicUsdc(current1hSpendAtomic)}
        </Text>
        {hourlyInvalid ? (
          <Text style={styles.errorText} testID="hourly-cap-error">
            Rolling 1-hour cap must be greater than $0.00
          </Text>
        ) : hierarchyInvalid ? (
          <Text style={styles.errorText} testID="cap-hierarchy-error">
            Rolling 1-hour cap must be &gt;= per-request cap
          </Text>
        ) : null}
      </View>
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.lg,
  },
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  cardTitle: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 16,
    color: COLORS.textPrimary,
  },
  presetGrid: {
    gap: SPACING.sm,
  },
  presetTile: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  presetTileActive: {
    borderColor: COLORS.emerald,
    backgroundColor: COLORS.emeraldBg,
  },
  presetLabel: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  presetSummary: {
    fontFamily: FONTS.monoMedium,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  fieldGroup: {
    gap: SPACING.sm,
  },
  fieldLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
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
    fontSize: 12,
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
    fontSize: 15,
    color: COLORS.textPrimary,
  },
  spentLine: {
    fontFamily: FONTS.monoRegular,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  errorText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
});
