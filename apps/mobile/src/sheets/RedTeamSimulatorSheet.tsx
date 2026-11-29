import React, { useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import type { DemoScenarioId } from "@x402shield/shared";
import { ActionButton, StatusBadge } from "../components/primitives";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS, RADII, SPACING } from "../theme/tokens";

const SCENARIOS: Array<{
  id: DemoScenarioId;
  label: string;
  variant: "emerald" | "crimson" | "amber" | "outline";
}> = [
  {
    id: "firecrawl_fast_path",
    label: "$0.01 Firecrawl Fast Path",
    variant: "emerald",
  },
  {
    id: "prompt_injection_attack",
    label: "$25.00 Prompt-Injection Attack",
    variant: "crimson",
  },
  {
    id: "v12_approve_checked_spoof",
    label: "V12 Exploit Spoof",
    variant: "crimson",
  },
  {
    id: "mid_drip_dust_stall",
    label: "Mid-Drip Dust Stall",
    variant: "amber",
  },
];

export const RedTeamSimulatorSheet: React.FC = () => {
  const {
    redTeamSheetVisible,
    reviewModal,
    uiPrefs,
    setRedTeamSheetVisible,
    updateProxyUrl,
    triggerDemoScenario,
    refreshAll,
  } = useApp();

  const [proxyUrlInput, setProxyUrlInput] = useState(uiPrefs.proxyUrl);
  const [activeScenario, setActiveScenario] = useState<DemoScenarioId | null>(
    null
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    if (redTeamSheetVisible) {
      setProxyUrlInput(uiPrefs.proxyUrl);
      setErrorMsg(null);
    }
  }, [redTeamSheetVisible, uiPrefs.proxyUrl]);

  // Auto-dismiss simulator sheet the instant an escalation ReviewPaymentModal arrives
  // so Android never stacks two React Native <Modal>s on top of each other.
  useEffect(() => {
    if (redTeamSheetVisible && reviewModal.visible) {
      setActiveScenario(null);
      setRedTeamSheetVisible(false);
    }
  }, [redTeamSheetVisible, reviewModal.visible, setRedTeamSheetVisible]);

  if (!redTeamSheetVisible) {
    return null;
  }

  const isRunning = activeScenario !== null;

  const handleRunScenario = async (scenario: DemoScenarioId) => {
    if (isRunning) return;
    if (!proxyUrlInput.trim()) {
      setErrorMsg("Proxy URL cannot be empty");
      return;
    }
    setErrorMsg(null);
    updateProxyUrl(proxyUrlInput);
    setActiveScenario(scenario);
    try {
      await triggerDemoScenario(scenario);
      setRedTeamSheetVisible(false);
      void refreshAll();
    } catch {
      setErrorMsg("Proxy unreachable — verify local x402Shield proxy is running");
    } finally {
      setActiveScenario(null);
    }
  };

  return (
    <Modal
      visible={redTeamSheetVisible}
      transparent
      animationType="slide"
      onRequestClose={() => setRedTeamSheetVisible(false)}
      testID="red-team-simulator-sheet"
    >
      <Pressable
        style={styles.backdrop}
        onPress={() => {
          if (!isRunning) setRedTeamSheetVisible(false);
        }}
      >
        <Pressable style={styles.sheet} onPress={() => {}}>
          <View style={styles.headerRow}>
            <Text style={styles.title}>Red-Team Demo Simulator</Text>
            <StatusBadge label="REAL PIPELINE" tone="amber" />
          </View>

          <View style={styles.fieldGroup}>
            <Text style={styles.label}>Proxy URL</Text>
            <TextInput
              testID="simulator-proxy-url-input"
              editable={!isRunning}
              value={proxyUrlInput}
              onChangeText={(text) => {
                setProxyUrlInput(text);
                setErrorMsg(null);
                updateProxyUrl(text);
              }}
              autoCapitalize="none"
              autoCorrect={false}
              placeholder="http://10.0.2.2:8787"
              placeholderTextColor={COLORS.textMuted}
              style={styles.input}
            />
          </View>

          {errorMsg ? (
            <Text style={styles.errorText} testID="simulator-error-banner">
              {errorMsg}
            </Text>
          ) : null}

          <View style={styles.buttons}>
            {SCENARIOS.map((sc) => (
              <ActionButton
                key={sc.id}
                label={sc.label}
                variant={sc.variant}
                disabled={isRunning}
                loading={activeScenario === sc.id}
                loadingLabel="Triggering proxy..."
                onPress={() => {
                  void handleRunScenario(sc.id);
                }}
                testID={`simulate-${sc.id}`}
              />
            ))}
          </View>

          <ActionButton
            label="Close"
            variant="outline"
            disabled={isRunning}
            onPress={() => setRedTeamSheetVisible(false)}
            testID="simulator-close-btn"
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
  headerRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  title: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 17,
    color: COLORS.textPrimary,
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
    fontFamily: FONTS.monoRegular,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  errorText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
  buttons: {
    gap: SPACING.sm,
  },
});
