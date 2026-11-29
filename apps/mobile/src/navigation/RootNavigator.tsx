import React, { useEffect, useRef } from "react";
import { StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import {
  DarkTheme,
  NavigationContainer,
  createNavigationContainerRef,
} from "@react-navigation/native";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { DegradedConnectionBanner } from "../components/shell/DegradedConnectionBanner";
import { SlimTopHeader } from "../components/shell/SlimTopHeader";
import { ReviewPaymentModal } from "../modals/ReviewPaymentModal";
import { SessionRevokedModal } from "../modals/SessionRevokedModal";
import { AlertsScreen } from "../screens/AlertsScreen";
import { ConnectWalletScreen } from "../screens/ConnectWalletScreen";
import { PolicyScreen } from "../screens/PolicyScreen";
import { VaultOverviewScreen } from "../screens/VaultOverviewScreen";
import { VaultSetupScreen } from "../screens/VaultSetupScreen";
import { KillSessionConfirmModal } from "../sheets/KillSessionConfirmModal";
import { OverrideConfirmModal } from "../sheets/OverrideConfirmModal";
import { ProvisionSessionSheet } from "../sheets/ProvisionSessionSheet";
import { QuickTourModal } from "../sheets/QuickTourModal";
import { RedTeamSimulatorSheet } from "../sheets/RedTeamSimulatorSheet";
import { TransactionDetailSheet } from "../sheets/TransactionDetailSheet";
import { VaultTransferModal } from "../sheets/VaultTransferModal";
import { WalletAccountSheet } from "../sheets/WalletAccountSheet";
import { useApp } from "../state/AppContext";
import { COLORS, FONTS } from "../theme/tokens";
import type { MainTabParamList } from "../types/app";

const Stack = createNativeStackNavigator();
const Tab = createBottomTabNavigator<MainTabParamList>();

export const rootNavigationRef = createNavigationContainerRef<MainTabParamList>();

const NAV_THEME = {
  ...DarkTheme,
  colors: {
    ...DarkTheme.colors,
    background: COLORS.canvas,
    card: COLORS.cardSurface,
    text: COLORS.textPrimary,
    border: COLORS.border,
    primary: COLORS.emerald,
  },
};

const MainTabsShell: React.FC = () => {
  const { auth, bridgeState, setWalletSheetVisible } = useApp();
  const insets = useSafeAreaInsets();

  const pendingCount = bridgeState.pendingEscalations.length;

  return (
    <SafeAreaView
      edges={["top", "left", "right"]}
      style={styles.shellContainer}
      testID="main-tabs-shell"
    >
      {auth.ownerPubkey ? (
        <SlimTopHeader
          ownerPubkey={auth.ownerPubkey}
          onPressWalletChip={() => setWalletSheetVisible(true)}
        />
      ) : null}

      <DegradedConnectionBanner
        rpcHealthy={bridgeState.rpcHealthy}
        realtimeStatus={bridgeState.realtimeStatus}
      />

      <View style={styles.tabsBody}>
        <Tab.Navigator
          screenOptions={({ route }) => ({
            headerShown: false,
            tabBarStyle: [
              styles.tabBar,
              {
                height: 60 + insets.bottom,
                paddingBottom: Math.max(8, insets.bottom),
              },
            ],
            tabBarActiveTintColor: COLORS.emerald,
            tabBarInactiveTintColor: COLORS.textMuted,
            tabBarLabelStyle: styles.tabLabel,
            tabBarIcon: ({ focused, color, size }) => {
              const iconName: keyof typeof Ionicons.glyphMap =
                route.name === "Vault"
                  ? focused
                    ? "shield-checkmark"
                    : "shield-checkmark-outline"
                  : route.name === "Alerts"
                    ? focused
                      ? "notifications"
                      : "notifications-outline"
                    : focused
                      ? "options"
                      : "options-outline";
              return <Ionicons name={iconName} size={size ?? 22} color={color} />;
            },
          })}
        >
          <Tab.Screen name="Vault" component={VaultOverviewScreen} />
          <Tab.Screen
            name="Alerts"
            component={AlertsScreen}
            options={{
              tabBarBadge: pendingCount >= 1 ? pendingCount : undefined,
              tabBarBadgeStyle: styles.alertsBadge,
            }}
          />
          <Tab.Screen name="Policy" component={PolicyScreen} />
        </Tab.Navigator>
      </View>
    </SafeAreaView>
  );
};

export const RootNavigator: React.FC = () => {
  const { auth, vaultState, bridgeState, reviewModal } = useApp();
  const prevReviewRef = useRef(reviewModal);

  // When ReviewPaymentModal closes while that escalation is still pending (safe minimize/Android Back),
  // route cleanly to the Alerts tab without approving or denying.
  useEffect(() => {
    const prev = prevReviewRef.current;
    if (
      prev.visible &&
      !reviewModal.visible &&
      prev.escalationId &&
      bridgeState.pendingEscalations.some((e) => e.id === prev.escalationId) &&
      vaultState.exists &&
      rootNavigationRef.isReady()
    ) {
      rootNavigationRef.navigate("Alerts");
    }
    prevReviewRef.current = reviewModal;
  }, [reviewModal, bridgeState.pendingEscalations, vaultState.exists]);

  const showOnboardingConnect =
    auth.status !== "connected" ||
    (vaultState.exists === null && vaultState.loading) ||
    (vaultState.exists === null && Boolean(vaultState.error));

  const showVaultSetup =
    auth.status === "connected" && vaultState.exists === false;

  const showMainTabs =
    auth.status === "connected" && vaultState.exists === true;

  return (
    <NavigationContainer ref={rootNavigationRef} theme={NAV_THEME}>
      {showMainTabs ? (
        <MainTabsShell />
      ) : (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {showOnboardingConnect || !showVaultSetup ? (
            <Stack.Screen name="ConnectWallet" component={ConnectWalletScreen} />
          ) : (
            <Stack.Screen name="VaultSetup" component={VaultSetupScreen} />
          )}
        </Stack.Navigator>
      )}

      {/* FullscreenModals */}
      <ReviewPaymentModal />
      <SessionRevokedModal />

      {/* ActionAndDetailSheets */}
      <WalletAccountSheet />
      <VaultTransferModal />
      <KillSessionConfirmModal />
      <OverrideConfirmModal />
      <ProvisionSessionSheet />
      <TransactionDetailSheet />
      <RedTeamSimulatorSheet />
      <QuickTourModal />
    </NavigationContainer>
  );
};

const styles = StyleSheet.create({
  shellContainer: {
    flex: 1,
    backgroundColor: COLORS.canvas,
  },
  tabsBody: {
    flex: 1,
  },
  tabBar: {
    backgroundColor: COLORS.cardSurface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    height: 60,
    paddingBottom: 6,
    paddingTop: 6,
  },
  tabLabel: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
  },
  alertsBadge: {
    backgroundColor: COLORS.crimson,
    color: COLORS.textWhite,
    fontFamily: FONTS.monoBold,
    fontSize: 11,
  },
});
