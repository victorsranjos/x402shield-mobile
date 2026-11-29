import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ActionButton } from "../primitives";
import { COLORS, FONTS, SPACING } from "../../theme/tokens";

export interface SessionRevokedActionsProps {
  hasActiveSession: boolean;
  isProvisioning: boolean;
  onPressProvision: () => void;
  onPressReturnToVault: () => void;
}

export const SessionRevokedActions: React.FC<SessionRevokedActionsProps> = ({
  hasActiveSession,
  isProvisioning,
  onPressProvision,
  onPressReturnToVault,
}) => {
  return (
    <View style={styles.footer} testID="session-revoked-actions">
      {hasActiveSession ? (
        <View style={styles.duplicateNoteBox} testID="newer-session-active-note">
          <Text style={styles.duplicateNoteText}>Newer Session Already Active</Text>
        </View>
      ) : (
        <ActionButton
          label="Provision New Ephemeral Session"
          variant="emerald"
          onPress={onPressProvision}
          disabled={isProvisioning}
          loading={isProvisioning}
          testID="provision-new-session-btn"
        />
      )}

      <ActionButton
        label="Return to Vault"
        variant="outline"
        onPress={onPressReturnToVault}
        disabled={isProvisioning}
        testID="return-to-vault-btn"
      />
    </View>
  );
};

const styles = StyleSheet.create({
  footer: {
    backgroundColor: COLORS.canvas,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  duplicateNoteBox: {
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 10,
    paddingVertical: SPACING.md,
    paddingHorizontal: SPACING.lg,
    alignItems: "center",
  },
  duplicateNoteText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
});
