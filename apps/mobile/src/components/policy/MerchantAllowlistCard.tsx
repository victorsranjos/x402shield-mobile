import React, { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import {
  CURATED_QUICK_ADD_MERCHANTS,
  MAX_ALLOWLIST_SLOTS,
  type QuickAddMerchantEntry,
} from "@x402shield/shared";
import {
  ActionButton,
  Base58Pill,
  SecurityCard,
  StatusBadge,
} from "../primitives";
import { COLORS, FONTS, RADII, SPACING } from "../../theme/tokens";
import type { DraftAllowlistItem, DraftPolicyState } from "../../types/app";
import {
  getEffectiveAllowlist,
  validateCustomMerchantInput,
} from "../../utils/policyValidation";

export interface MerchantAllowlistCardProps {
  draft: DraftPolicyState;
  developerMode: boolean;
  disabled?: boolean;
  onChangeDraft: (updater: (prev: DraftPolicyState) => DraftPolicyState) => void;
}

export const MerchantAllowlistCard: React.FC<MerchantAllowlistCardProps> = ({
  draft,
  developerMode,
  disabled = false,
  onChangeDraft,
}) => {
  const [isAddDrawerOpen, setIsAddDrawerOpen] = useState(false);
  const [customLabel, setCustomLabel] = useState("");
  const [customPubkey, setCustomPubkey] = useState("");

  const effective = getEffectiveAllowlist(draft);
  const customInputDirty = customLabel.length > 0 || customPubkey.length > 0;
  const customError = customInputDirty
    ? validateCustomMerchantInput(customLabel, customPubkey, effective)
    : null;
  const canAddCustom =
    !disabled &&
    validateCustomMerchantInput(customLabel, customPubkey, effective) === null;

  const handleRemoveItem = (item: DraftAllowlistItem) => {
    if (disabled) return;
    onChangeDraft((prev) => {
      if (item.status === "pending_add") {
        return {
          ...prev,
          allowlist: prev.allowlist.filter(
            (e) => e.payToPubkey !== item.payToPubkey
          ),
        };
      }
      if (item.status === "pending_remove") {
        return {
          ...prev,
          allowlist: prev.allowlist.map((e) =>
            e.payToPubkey === item.payToPubkey
              ? { ...e, status: "committed" }
              : e
          ),
        };
      }
      return {
        ...prev,
        allowlist: prev.allowlist.map((e) =>
          e.payToPubkey === item.payToPubkey
            ? { ...e, status: "pending_remove" }
            : e
        ),
      };
    });
  };

  const handleQuickAdd = (preset: QuickAddMerchantEntry) => {
    if (disabled) return;
    if (effective.some((e) => e.payToPubkey === preset.payToPubkey)) {
      return;
    }
    if (effective.length >= MAX_ALLOWLIST_SLOTS) {
      return;
    }
    onChangeDraft((prev) => {
      const existingRemoved = prev.allowlist.find(
        (e) => e.payToPubkey === preset.payToPubkey && e.status === "pending_remove"
      );
      if (existingRemoved) {
        return {
          ...prev,
          allowlist: prev.allowlist.map((e) =>
            e.payToPubkey === preset.payToPubkey
              ? { ...e, status: "committed" }
              : e
          ),
        };
      }
      return {
        ...prev,
        allowlist: [
          ...prev.allowlist,
          {
            payToPubkey: preset.payToPubkey,
            domainLabel: preset.domainLabel,
            isEnabled: true,
            isQuickAdd: true,
            status: "pending_add",
          },
        ],
      };
    });
  };

  const handleAddCustom = () => {
    if (!canAddCustom) return;
    const trimmedLabel = customLabel.trim();
    const trimmedPubkey = customPubkey.trim();

    onChangeDraft((prev) => ({
      ...prev,
      allowlist: [
        ...prev.allowlist,
        {
          payToPubkey: trimmedPubkey,
          domainLabel: trimmedLabel,
          isEnabled: true,
          isQuickAdd: false,
          status: "pending_add",
        },
      ],
    }));
    setCustomLabel("");
    setCustomPubkey("");
  };

  return (
    <SecurityCard style={styles.card} testID="merchant-allowlist-card">
      <View style={styles.headerRow}>
        <Text style={styles.cardTitle}>
          {developerMode ? "Allowlisted payTo ATAs" : "Trusted Services"}
        </Text>
        <View style={styles.countPill} testID="allowlist-count-pill">
          <Text style={styles.countText}>
            {effective.length}/{MAX_ALLOWLIST_SLOTS}
          </Text>
        </View>
      </View>

      {effective.length === 0 ? (
        <View style={styles.emptyNotice} testID="empty-allowlist-warning">
          <Text style={styles.emptyNoticeText}>
            No trusted services — every x402 payment will require biometric review
          </Text>
        </View>
      ) : null}

      <View style={styles.rowsStack}>
        {draft.allowlist.map((item) => {
          const badgeLabel =
            item.status === "pending_add"
              ? "PENDING ADD"
              : item.status === "pending_remove"
                ? "PENDING REMOVE"
                : "ALLOWLISTED";
          const badgeTone =
            item.status === "committed" ? "emerald" : "amber";

          return (
            <View
              key={item.payToPubkey}
              style={styles.merchantRow}
              testID={`allowlist-row-${item.payToPubkey}`}
            >
              <View style={styles.merchantInfo}>
                <View style={styles.merchantTop}>
                  <Text style={styles.merchantLabel}>{item.domainLabel}</Text>
                  <StatusBadge label={badgeLabel} tone={badgeTone} />
                </View>
                <Base58Pill value={item.payToPubkey} />
              </View>

              <Pressable
                disabled={disabled}
                testID={`remove-merchant-${item.payToPubkey}`}
                onPress={() => handleRemoveItem(item)}
                style={styles.removeBtn}
                hitSlop={6}
              >
                <Text style={styles.removeBtnText}>
                  {item.status === "pending_remove" ? "Undo" : "×"}
                </Text>
              </Pressable>
            </View>
          );
        })}
      </View>

      <Pressable
        testID="toggle-add-service-drawer"
        onPress={() => setIsAddDrawerOpen((prev) => !prev)}
        style={styles.drawerToggle}
      >
        <Text style={styles.drawerToggleText}>+ Add Trusted Service</Text>
        <Text style={styles.drawerChevron}>{isAddDrawerOpen ? "▲" : "▼"}</Text>
      </Pressable>

      {isAddDrawerOpen ? (
        <View style={styles.drawerBody} testID="add-service-drawer-body">
          <Text style={styles.subHeader}>QUICK-ADD VERIFIED SERVICES</Text>
          <View style={styles.quickAddList}>
            {CURATED_QUICK_ADD_MERCHANTS.map((preset) => {
              const isAdded = effective.some(
                (e) => e.payToPubkey === preset.payToPubkey
              );
              return (
                <Pressable
                  key={preset.id}
                  disabled={disabled || isAdded || effective.length >= MAX_ALLOWLIST_SLOTS}
                  testID={`quick-add-${preset.id}`}
                  onPress={() => handleQuickAdd(preset)}
                  style={[styles.quickAddRow, isAdded && styles.quickAddAdded]}
                >
                  <View style={styles.quickAddInfo}>
                    <Text style={styles.quickAddName}>{preset.name}</Text>
                    <Text style={styles.quickAddDomain}>
                      {preset.domainLabel}
                    </Text>
                  </View>
                  <Text
                    style={[
                      styles.quickAddAction,
                      isAdded && styles.quickAddActionAdded,
                    ]}
                  >
                    {isAdded ? "Added" : "+ Add"}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.subHeader, styles.customHeader]}>
            CUSTOM SERVICE
          </Text>
          <TextInput
            testID="custom-merchant-label-input"
            editable={!disabled}
            value={customLabel}
            onChangeText={setCustomLabel}
            placeholder="Service label (e.g. api.example.com)"
            placeholderTextColor={COLORS.textMuted}
            style={styles.input}
          />
          <TextInput
            testID="custom-merchant-pubkey-input"
            editable={!disabled}
            value={customPubkey}
            onChangeText={setCustomPubkey}
            placeholder="Solana Base58 payTo pubkey"
            placeholderTextColor={COLORS.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={[styles.input, styles.monoInput]}
          />
          {customError ? (
            <Text style={styles.errorText} testID="custom-merchant-error">
              {customError}
            </Text>
          ) : null}
          <ActionButton
            label="Add to Draft"
            variant="outline"
            onPress={handleAddCustom}
            disabled={!canAddCustom}
            testID="add-custom-merchant-btn"
          />
        </View>
      ) : null}
    </SecurityCard>
  );
};

const styles = StyleSheet.create({
  card: {
    gap: SPACING.md,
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
  countPill: {
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.pill,
    paddingHorizontal: SPACING.sm,
    paddingVertical: 3,
  },
  countText: {
    fontFamily: FONTS.monoSemiBold,
    fontVariant: ["tabular-nums"],
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  emptyNotice: {
    backgroundColor: COLORS.amberBg,
    borderWidth: 1,
    borderColor: COLORS.amberBorder,
    borderRadius: RADII.sm,
    padding: SPACING.md,
  },
  emptyNoticeText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 13,
    color: COLORS.amber,
  },
  rowsStack: {
    gap: SPACING.sm,
  },
  merchantRow: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SPACING.sm,
  },
  merchantInfo: {
    flex: 1,
    gap: SPACING.xs,
  },
  merchantTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: SPACING.xs,
  },
  merchantLabel: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.textPrimary,
  },
  removeBtn: {
    paddingHorizontal: SPACING.sm,
    paddingVertical: SPACING.xs,
  },
  removeBtnText: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 16,
    color: COLORS.textSecondary,
  },
  drawerToggle: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: COLORS.elevatedSurface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
  },
  drawerToggleText: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 14,
    color: COLORS.emerald,
  },
  drawerChevron: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.textSecondary,
  },
  drawerBody: {
    gap: SPACING.sm,
    paddingTop: SPACING.xs,
  },
  subHeader: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 11,
    letterSpacing: 0.7,
    color: COLORS.textSecondary,
  },
  customHeader: {
    marginTop: SPACING.xs,
  },
  quickAddList: {
    gap: SPACING.xs,
  },
  quickAddRow: {
    backgroundColor: COLORS.canvas,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    padding: SPACING.md,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  quickAddAdded: {
    opacity: 0.55,
  },
  quickAddInfo: {
    flex: 1,
    gap: 2,
  },
  quickAddName: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 13,
    color: COLORS.textPrimary,
  },
  quickAddDomain: {
    fontFamily: FONTS.monoRegular,
    fontSize: 11,
    color: COLORS.textSecondary,
  },
  quickAddAction: {
    fontFamily: FONTS.uiSemiBold,
    fontSize: 13,
    color: COLORS.emerald,
  },
  quickAddActionAdded: {
    color: COLORS.textMuted,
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
  errorText: {
    fontFamily: FONTS.uiMedium,
    fontSize: 12,
    color: COLORS.crimson,
  },
});
