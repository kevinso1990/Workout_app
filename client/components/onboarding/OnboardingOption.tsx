import React from "react";
import { View, Pressable, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";

import { ThemedText } from "@/components/ThemedText";
import { useTheme } from "@/hooks/useTheme";
import { BorderRadius, Spacing } from "@/constants/theme";

type Props = {
  title: string;
  description?: string;
  selected: boolean;
  onPress: () => void;
  /** Multi-select steps show a check box; single-select a radio. */
  multi?: boolean;
  testID?: string;
};

/**
 * One answer on an onboarding step: a filled row, chalk ring when chosen.
 * Replaces outlined cards with a tinted icon tile per option.
 */
export function OnboardingOption({
  title,
  description,
  selected,
  onPress,
  multi = false,
  testID,
}: Props) {
  const { theme } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      testID={testID}
      accessibilityRole={multi ? "checkbox" : "radio"}
      accessibilityState={{ checked: selected }}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? theme.panelEdge : theme.chipIdle,
          borderColor: selected ? theme.primary : "transparent",
        },
      ]}
    >
      <View style={styles.text}>
        <ThemedText style={styles.title}>{title}</ThemedText>
        {description ? (
          <ThemedText style={[styles.desc, { color: theme.textSecondary }]}>
            {description}
          </ThemedText>
        ) : null}
      </View>
      <View
        style={[
          multi ? styles.box : styles.radio,
          selected
            ? { backgroundColor: theme.primary, borderColor: theme.primary }
            : { borderColor: theme.controlOutline },
        ]}
      >
        {selected ? (
          <Feather name="check" size={14} color={theme.onChalk} />
        ) : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.md + 2,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 2,
  },
  text: { flex: 1, gap: 2 },
  title: { fontSize: 17, lineHeight: 22, fontWeight: "600" },
  desc: { fontSize: 14, lineHeight: 19 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
});
