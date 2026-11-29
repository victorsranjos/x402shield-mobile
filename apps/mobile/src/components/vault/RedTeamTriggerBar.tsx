import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { ActionButton, SecurityCard, StatusBadge } from "../primitives";
import { COLORS, FONTS, SPACING } from "../../theme/tokens";

export interface RedTeamTriggerBarProps {
  visible: boolean;
  onPressLaunch: () => void;
}

export const RedTeamTriggerBar: React.FC<RedTeamTriggerBarProps> = ({
  visible,
  onPressLaunch,
}) => {
  if (!visible) {
    return null;
  }

  return (
    <SecurityCard
      variant="warning"
      style={styles.card}
      testID="red-team-trigger-bar"
    >
      <View style={styles.row}>
        <View style={styles.leftCol}>
          <StatusBadge label="RED-TEAM DEMO" tone="amber" />
          <Text style={styles.subtitle}>
            Run real x402 proxy scenarios against Devnet
          </Text>
        </View>
        <ActionButton
          label="Launch Demo Scenario"
          variant="outline"
          onPress={onPressLaunch}
          style={styles.btn}
          testID="launch-demo-scenario-btn"
        />
      </View>
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    borderColor: COLORS.amberBorder,
  },
  row: {
    gap: SPACING.md,
  },
  leftCol: {
    gap: SPACING.xs,
  },
  subtitle: {
    fontFamily: FONTS.uiRegular,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  btn: {
    borderColor: COLORS.amberBorder,
  },
});
