import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ActionButton } from "../primitives";
import { COLORS, FONTS, SPACING } from "../../theme/tokens";

export interface PolicySaveBarProps {
  visible: boolean;
  validationErrors: string[];
  inFlightTx: boolean;
  txError: string | null;
  onDiscard: () => void;
  onSave: () => void;
}

export const PolicySaveBar: React.FC<PolicySaveBarProps> = ({
  visible,
  validationErrors,
  inFlightTx,
  txError,
  onDiscard,
  onSave,
}) => {
  if (!visible) {
    return null;
  }

  const hasValidationErrors = validationErrors.length > 0;
  const canSave = !inFlightTx && !hasValidationErrors;

  return (
    <View style={styles.bar} testID="policy-save-bar">
      <Text style={styles.dirtyLabel}>Unsaved Policy Changes</Text>
      {hasValidationErrors ? (
        <Text style={styles.errorText} testID="policy-save-validation-error">
          {validationErrors[0]}
        </Text>
      ) : txError ? (
        <Text style={styles.errorText} testID="policy-save-tx-error">
          {txError}
        </Text>
      ) : null}

      <View style={styles.buttonRow}>
        <ActionButton
          label="Discard"
          variant="outline"
          onPress={onDiscard}
          disabled={inFlightTx}
          style={styles.discardBtn}
          testID="policy-discard-btn"
        />
        <ActionButton
          label="Sign Policy Update via MWA"
          variant="emerald"
          onPress={onSave}
          disabled={!canSave}
          loading={inFlightTx}
          style={styles.saveBtn}
          testID="policy-sign-mwa-btn"
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: COLORS.cardSurface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  dirtyLabel: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 13,
    color: COLORS.amber,
  },
  errorText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
  buttonRow: {
    flexDirection: "row",
    gap: SPACING.sm,
  },
  discardBtn: {
    flex: 0.4,
  },
  saveBtn: {
    flex: 0.6,
  },
});
