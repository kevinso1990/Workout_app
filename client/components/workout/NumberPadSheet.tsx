import React, { useMemo } from "react";
import { Modal, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";

import { BorderRadius, FontFamily, Spacing } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { useTheme } from "@/hooks/useTheme";
import { displayNumber, type PadKey } from "@/lib/numberPad";

export type PadField = "weight" | "reps";

const DIGITS: PadKey[] = ["1", "2", "3", "4", "5", "6", "7", "8", "9"];

/**
 * The set's own keypad. The system decimal pad had small keys, no way on to
 * the reps, and covered the set being logged; this one is sized for a gym
 * (thumbs, chalk, one hand), shows both values at the top, and ends in the
 * thing you came to do: log the set.
 */
export function NumberPadSheet({
  visible,
  field,
  weight,
  reps,
  showWeight,
  isHold,
  setNumber,
  lastLabel,
  onSelectField,
  onKey,
  onAdjust,
  weightSteps,
  onNext,
  onLog,
  onClose,
}: {
  visible: boolean;
  field: PadField;
  weight: string;
  reps: string;
  showWeight: boolean;
  isHold?: boolean;
  setNumber: number;
  /** Last time's set, e.g. "60 × 8"; omitted when there is none. */
  lastLabel?: string | null;
  onSelectField: (field: PadField) => void;
  onKey: (key: PadKey) => void;
  onAdjust: (delta: number) => void;
  /** Weight quick steps (deltas) for this exercise's gear; see weightAdjustments. */
  weightSteps?: number[];
  onNext: () => void;
  onLog: () => void;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();
  const decimal = field === "weight";
  const repsLabel = t(isHold ? "activeWorkout.grid.seconds" : "activeWorkout.grid.reps");

  const press = (key: PadKey) => {
    Haptics.selectionAsync();
    onKey(key);
  };

  const adjustments = decimal ? (weightSteps ?? [-2.5, 2.5, 5]) : [-1, 1];

  const valueBox = (which: PadField, label: string, value: string) => {
    const active = field === which;
    return (
      <Pressable
        onPress={() => onSelectField(which)}
        style={[styles.valueBox, active && styles.valueBoxActive]}
        accessibilityRole="button"
        accessibilityState={{ selected: active }}
        testID={`pad-field-${which}`}
      >
        <Text style={styles.valueLabel}>{label}</Text>
        <Text style={[styles.value, !value && styles.valueEmpty]} numberOfLines={1}>
          {value ? displayNumber(value, i18n.language) : "0"}
        </Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose} testID="pad-backdrop" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + Spacing.md }]} testID="number-pad">
        <View style={styles.headerRow}>
          <Text style={styles.title}>{t("activeWorkout.pad.title", { number: setNumber })}</Text>
          {lastLabel ? (
            <Text style={styles.last}>{t("activeWorkout.pad.last", { set: lastLabel })}</Text>
          ) : null}
        </View>

        <View style={styles.values}>
          {showWeight ? valueBox("weight", t("activeWorkout.grid.kg"), weight) : null}
          {valueBox("reps", repsLabel, reps)}
        </View>

        <View style={styles.adjustRow}>
          {adjustments.map((delta) => (
            <Pressable
              key={delta}
              onPress={() => {
                Haptics.selectionAsync();
                onAdjust(delta);
              }}
              style={({ pressed }) => [styles.adjust, pressed && styles.keyPressed]}
              testID={`pad-adjust-${delta}`}
            >
              <Text style={styles.adjustText}>
                {delta > 0 ? "+" : "−"}
                {displayNumber(String(Math.abs(delta)), i18n.language)}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={styles.grid}>
          {[...DIGITS, decimal ? "." : null, "0", "back"].map((key, i) =>
            key === null ? (
              <View key={`blank-${i}`} style={styles.key} />
            ) : (
              <Pressable
                key={key}
                onPress={() => press(key as PadKey)}
                style={({ pressed }) => [styles.key, styles.keyFilled, pressed && styles.keyPressed]}
                accessibilityLabel={key === "back" ? t("activeWorkout.pad.delete") : undefined}
                testID={`pad-key-${key}`}
              >
                {key === "back" ? (
                  <Feather name="delete" size={24} color={theme.chalk} />
                ) : (
                  <Text style={styles.keyText}>{key === "." ? displayNumber(".", i18n.language) : key}</Text>
                )}
              </Pressable>
            ),
          )}
        </View>

        {field === "weight" && showWeight ? (
          <Pressable
            onPress={onNext}
            style={({ pressed }) => [styles.primary, pressed && styles.keyPressed]}
            testID="pad-next"
          >
            <Text style={styles.primaryText}>{t("activeWorkout.pad.next", { field: repsLabel })}</Text>
            <Feather name="arrow-right" size={18} color={theme.onChalk} />
          </Pressable>
        ) : (
          <Pressable
            onPress={onLog}
            style={({ pressed }) => [styles.primary, pressed && styles.keyPressed]}
            testID="pad-log"
          >
            <Feather name="check" size={18} color={theme.onChalk} />
            <Text style={styles.primaryText}>{t("activeWorkout.checkSet", { number: setNumber })}</Text>
          </Pressable>
        )}
      </View>
    </Modal>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    backdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.35)",
    },
    sheet: {
      backgroundColor: c.panelBottom,
      borderTopLeftRadius: 24,
      borderTopRightRadius: 24,
      borderTopWidth: 1,
      borderColor: c.panelEdge,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.lg,
      gap: Spacing.md,
    },
    headerRow: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
    },
    title: {
      fontFamily: FontFamily.displaySemi,
      fontSize: 18,
      color: c.chalk,
    },
    last: {
      fontSize: 14,
      color: c.chalkDim,
      fontVariant: ["tabular-nums"],
    },
    values: {
      flexDirection: "row",
      gap: Spacing.sm,
    },
    valueBox: {
      flex: 1,
      paddingVertical: 10,
      paddingHorizontal: Spacing.md,
      borderRadius: BorderRadius.md,
      borderWidth: 1.5,
      borderColor: c.hairlineStrong,
      backgroundColor: c.well,
    },
    valueBoxActive: {
      borderColor: c.chalk,
    },
    valueLabel: {
      fontSize: 11,
      fontFamily: FontFamily.displaySemi,
      letterSpacing: 1.2,
      color: c.chalkDim,
    },
    value: {
      fontSize: 34,
      lineHeight: 40,
      fontWeight: "700",
      color: c.chalk,
      fontVariant: ["tabular-nums"],
    },
    valueEmpty: {
      color: c.chalkFaint,
    },
    adjustRow: {
      flexDirection: "row",
      gap: Spacing.sm,
    },
    adjust: {
      flex: 1,
      height: 40,
      borderRadius: BorderRadius.full,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: c.chipIdle,
    },
    adjustText: {
      fontSize: 15,
      fontWeight: "600",
      color: c.chalk,
      fontVariant: ["tabular-nums"],
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      rowGap: Spacing.sm,
    },
    key: {
      width: "32%",
      height: 56,
      borderRadius: BorderRadius.md,
      alignItems: "center",
      justifyContent: "center",
    },
    keyFilled: {
      backgroundColor: c.chipIdle,
    },
    keyPressed: {
      opacity: 0.6,
    },
    keyText: {
      fontSize: 26,
      fontWeight: "600",
      color: c.chalk,
    },
    primary: {
      height: 54,
      borderRadius: BorderRadius.full,
      backgroundColor: c.chalk,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: Spacing.sm,
    },
    primaryText: {
      fontSize: 17,
      fontWeight: "700",
      color: c.onChalk,
    },
  });
