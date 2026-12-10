import React from "react";
import { View, Pressable, StyleSheet, ActivityIndicator } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/ThemedText";
import { useTheme } from "@/hooks/useTheme";
import { BorderRadius, Spacing } from "@/constants/theme";

type Props = {
  onBack: () => void;
  onNext: () => void;
  nextLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  /** Shown beside the spinner so a few seconds of work don't read as stuck. */
  loadingLabel?: string;
  nextTestID?: string;
};

/**
 * Back + Next for every onboarding step. Seven screens each had their own
 * copy (square and pill corners, outlined and filled backs, an opacity fade
 * for "not yet"); this is the one the welcome screen already used.
 */
export function OnboardingFooter({
  onBack,
  onNext,
  nextLabel,
  disabled = false,
  loading = false,
  loadingLabel,
  nextTestID = "button-continue",
}: Props) {
  const { theme } = useTheme();
  const { t } = useTranslation();
  const inactive = disabled || loading;
  return (
    <View style={styles.row}>
      <Pressable
        onPress={onBack}
        disabled={loading}
        testID="button-back"
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.back,
          { backgroundColor: pressed ? theme.panelEdge : theme.chipIdle },
        ]}
      >
        <Feather name="arrow-left" size={20} color={theme.text} />
      </Pressable>
      <Pressable
        onPress={onNext}
        disabled={inactive}
        testID={nextTestID}
        accessibilityRole="button"
        accessibilityState={{ disabled: inactive }}
        style={({ pressed }) => [
          styles.next,
          // "Not yet" is a quiet well with secondary text, not faded chalk.
          { backgroundColor: disabled ? theme.chipIdle : theme.primary },
          pressed && !inactive && { transform: [{ scale: 0.98 }] },
        ]}
      >
        {loading ? (
          <>
            <ActivityIndicator color={theme.onChalk} />
            {loadingLabel ? (
              <ThemedText style={[styles.nextText, { color: theme.onChalk }]}>
                {loadingLabel}
              </ThemedText>
            ) : null}
          </>
        ) : (
          <>
            <ThemedText
              style={[
                styles.nextText,
                { color: disabled ? theme.textSecondary : theme.onChalk },
              ]}
            >
              {nextLabel ?? t("onboarding.next")}
            </ThemedText>
            <Feather
              name="arrow-right"
              size={20}
              color={disabled ? theme.textSecondary : theme.onChalk}
            />
          </>
        )}
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: Spacing.md, alignItems: "center" },
  back: {
    width: 56,
    height: 56,
    borderRadius: BorderRadius.full,
    alignItems: "center",
    justifyContent: "center",
  },
  next: {
    flex: 1,
    height: 56,
    borderRadius: BorderRadius.full,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
  },
  nextText: {
    fontSize: 18,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
});
