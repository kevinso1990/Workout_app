import React, { useCallback, useMemo, useState } from "react";
import { View, StyleSheet, Pressable } from "react-native";
import { useFocusEffect, useNavigation } from "@react-navigation/native";
import type { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import { useTranslation } from "react-i18next";
import * as Haptics from "expo-haptics";

import { ThemedText } from "@/components/ThemedText";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { PanelFill, panelFrame } from "@/components/surface/Panel";
import type { RootStackParamList } from "@/navigation/RootStackNavigator";
import {
  clearActiveWorkoutDraft,
  loadActiveWorkoutDraft,
  type ActiveWorkoutDraft,
  isLiveDraft,
} from "@/lib/activeWorkoutPersistence";
import { translateDayName } from "@/lib/dayNameLabel";
import { confirmAlert } from "@/lib/confirmAlert";
import { formatElapsed } from "@/lib/elapsedLabel";

/**
 * The way back into a minimised workout. Without it, leaving the workout
 * screen stranded the session until the next cold start (the only other place
 * the draft was ever read).
 */
export function ResumeWorkoutCard() {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [draft, setDraft] = useState<ActiveWorkoutDraft | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void loadActiveWorkoutDraft().then((d) => {
        if (!cancelled) setDraft(d);
      });
      return () => {
        cancelled = true;
      };
    }, []),
  );

  if (!draft) return null;

  const day = draft.plan.days[draft.route.dayIndex];
  const name = day ? translateDayName(t, day.dayName) : draft.route.planName;
  const done = draft.progress.reduce(
    (n, ep) => n + ep.sets.filter((s) => s.completed).length,
    0,
  );
  const total = draft.progress.reduce((n, ep) => n + ep.sets.length, 0);
  // Only a workout from today is "running"; one left over from an earlier day
  // is unfinished business, not the signal-coloured thing to do now — next to
  // today's own session it competed as a second orange call to action.
  const live = isLiveDraft(draft);

  const resume = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    navigation.navigate("ActiveWorkout", {
      planId: draft.route.planId,
      planName: draft.route.planName,
      dayIndex: draft.route.dayIndex,
      restored: true,
    });
  };

  const discard = async () => {
    const ok = await confirmAlert(
      t("plans.resume.discardTitle"),
      t("plans.resume.discardMessage"),
      {
        confirmText: t("plans.resume.discard"),
        cancelText: t("common.cancel"),
        destructive: true,
      },
    );
    if (!ok) return;
    await clearActiveWorkoutDraft();
    setDraft(null);
  };

  return (
    // The workout you're in the middle of today is the most "now" thing there
    // is: a warm panel with the signal colour on its button — once, not also
    // on its edge.
    <View style={styles.card} testID="card-resume-workout">
      <PanelFill warm={live} />
      <View style={styles.textCol}>
        {/* The session's name leads; when and how far is one quiet line. */}
        <ThemedText style={styles.title} numberOfLines={1}>
          {name}
        </ThemedText>
        <ThemedText style={[styles.subtitle, { color: theme.textSecondary }]} numberOfLines={1}>
          {t(live ? "plans.resume.liveMeta" : "plans.resume.staleMeta", {
            duration: formatElapsed(t, draft.workoutStartedAt),
          })}
          {" · "}
          {t("activeWorkout.setsProgress", { done, total })}
        </ThemedText>
      </View>
      <View style={styles.actions}>
        <Pressable
          onPress={resume}
          style={[
            styles.resumeBtn,
            live
              ? { backgroundColor: theme.signal }
              : { borderWidth: 1, borderColor: theme.controlOutline },
          ]}
          accessibilityRole="button"
          testID="button-resume-workout"
        >
          <Feather name="play" size={12} color={live ? theme.onSignal : theme.text} />
          <ThemedText style={[styles.resumeText, { color: live ? theme.onSignal : theme.text }]}>
            {t("plans.resume.continue")}
          </ThemedText>
        </Pressable>
        <Pressable
          onPress={() => void discard()}
          hitSlop={8}
          style={({ pressed }) => [styles.discardBtn, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={t("plans.resume.discard")}
          testID="button-discard-workout"
        >
          <Feather name="x" size={18} color={theme.textSecondary} />
        </Pressable>
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.sm,
      paddingVertical: Spacing.md,
      paddingLeft: Spacing.lg,
      paddingRight: Spacing.sm,
      marginBottom: Spacing.lg,
      ...panelFrame(c),
    },
    textCol: {
      flex: 1,
      minWidth: 0,
      gap: 2,
    },
    title: {
      fontSize: 15,
      fontWeight: "700",
    },
    subtitle: {
      fontSize: 13,
    },
    actions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    discardBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
    },
    resumeBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 14,
      height: 36,
      borderRadius: BorderRadius.full,
    },
    resumeText: {
      fontSize: 14,
      fontWeight: "700",
    },
  });
