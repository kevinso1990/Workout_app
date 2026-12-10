import React from "react";
import { Pressable, StyleSheet } from "react-native";
import { Feather } from "@expo/vector-icons";
import { useNavigation } from "@react-navigation/native";
import { useTranslation } from "react-i18next";

import { useTheme } from "@/hooks/useTheme";

/**
 * The X in a modal's bar. Sheets like "Plan erstellen" could only be left by
 * swiping down, which nobody finds on the first try.
 */
export function ModalCloseButton() {
  const navigation = useNavigation();
  const { theme } = useTheme();
  const { t } = useTranslation();
  return (
    <Pressable
      onPress={() => navigation.goBack()}
      hitSlop={10}
      style={({ pressed }) => [styles.btn, pressed && { opacity: 0.6 }]}
      accessibilityRole="button"
      accessibilityLabel={t("common.close")}
      testID="button-modal-close"
    >
      <Feather name="x" size={22} color={theme.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // iOS 26 already wraps bar items in a glass capsule; extra padding only
  // stretched it into a wide pill.
  btn: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },
});
