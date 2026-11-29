import React, { useState } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { ActionButton, StatusBadge } from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";

const TOUR_STEPS = [
  {
    badge: "STEP 1 OF 3",
    title: "Non-Custodial PolicyVault",
    body: "Your Devnet USDC stays locked in an on-chain Anchor PolicyVault PDA controlled only by your MWA Seed Vault wallet. The AI agent holds $0.00 USDC and 0.00 SOL at rest.",
  },
  {
    badge: "STEP 2 OF 3",
    title: "Exact-Amount Micro-Drips",
    body: "Trusted in-policy requests (like $0.01 Firecrawl scrapes) trigger an exact atomic drip after passing deterministic V12 static checks and on-chain cap rules.",
  },
  {
    badge: "STEP 3 OF 3",
    title: "90s Biometric Hold & Kill Switch",
    body: "Prompt-injected or out-of-policy spends pause on an HTTP HOLD. You can Deny safely, Kill & Sweep residual dust, or Override clean cap breaches.",
  },
] as const;

export const QuickTourModal: React.FC = () => {
  const { quickTourVisible, setQuickTourVisible, dismissFirstRunTour } = useApp();
  const [stepIndex, setStepIndex] = useState(0);

  if (!quickTourVisible) {
    return null;
  }

  const step = TOUR_STEPS[stepIndex] ?? TOUR_STEPS[0]!;
  const isLast = stepIndex === TOUR_STEPS.length - 1;

  const handleClose = () => {
    setStepIndex(0);
    dismissFirstRunTour();
    setQuickTourVisible(false);
  };

  return (
    <Modal
      visible={quickTourVisible}
      transparent
      animationType="fade"
      onRequestClose={handleClose}
      testID="quick-tour-modal"
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.card} onPress={() => {}}>
          <StatusBadge label={step.badge} tone="emerald" />
          <Text style={styles.title}>{step.title}</Text>
          <Text style={styles.body}>{step.body}</Text>

          <View style={styles.actions}>
            {!isLast ? (
              <ActionButton
                label="Next →"
                variant="emerald"
                onPress={() => setStepIndex((i) => i + 1)}
                testID="tour-next-btn"
              />
            ) : (
              <ActionButton
                label="Done"
                variant="emerald"
                onPress={handleClose}
                testID="tour-done-btn"
              />
            )}
            <ActionButton
              label="Close"
              variant="outline"
              onPress={handleClose}
              testID="tour-close-btn"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.75)",
    justifyContent: "center",
    padding: SPACING.lg,
  },
  card: {
    backgroundColor: COLORS.cardSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.xl,
    gap: SPACING.md,
  },
  title: {
    fontFamily: FONTS.uiBold,
    fontSize: 18,
    color: COLORS.textPrimary,
  },
  body: {
    fontFamily: FONTS.uiRegular,
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
  },
  actions: {
    gap: SPACING.sm,
    marginTop: SPACING.xs,
  },
});
