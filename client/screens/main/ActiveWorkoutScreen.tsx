import React, { useState, useEffect, useRef, useMemo, useCallback} from "react";
import { formatKg, kgParams } from "@/lib/formatWeight";
import {
  View,
  Text,
  StyleSheet,
  Pressable,
  TextInput,
  Alert,
  Dimensions,
  Modal,
  ScrollView,
  Image,
  Share,
  AppState,
  AppStateStatus,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StatusBar,
} from "react-native";
import * as Notifications from "expo-notifications";
import { SchedulableTriggerInputTypes } from "expo-notifications";
import { Image as ExpoImage } from "expo-image";
import { Swipeable } from "react-native-gesture-handler";
import {
  HevySetGridHeader,
  HevySetRowWithPrefill,
  PLATE_INK,
} from "@/components/workout/HevySetRow";
import {
  ExercisePickerModal,
  type PickerExercise,
} from "@/components/workout/ExercisePickerModal";
import { isBodyweightExercise } from "@/lib/exerciseBodyweight";
import { translateMuscleGroup, isHoldExercise } from "@/lib/exerciseTaxonomy";
import { findNextCircuitTarget } from "@/lib/circuitMode";
import { lastPerformanceFor } from "@/lib/lastPerformance";
import { showActionSheet } from "@/lib/actionSheet";
import { loadRestByExercise, restOverridesFor, saveRestForExercise } from "@/lib/restByExercise";

/** Pauses offered by the header's rest chip, seconds. */
const REST_CHOICES = [45, 60, 90, 120, 180];
import { translateDayName } from "@/lib/dayNameLabel";
import { syncMobilityReminders } from "@/lib/mobilityReminders";
import { HEVY } from "@/constants/hevyLayout";
import { WEIGHT_SLIDER_STEP_KG } from "@/lib/activeWorkoutSetFormat";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  FadeIn,
  FadeInDown,
  FadeOutDown,
  FadeInUp,
  FadeOutUp,
  ZoomIn,
} from "react-native-reanimated";
import { useNavigation, useRoute, RouteProp } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";

import { useLocalizeExerciseName } from "@/hooks/useLocalizeExerciseName";
import { confirmAlert } from "@/lib/confirmAlert";
import { ThemedText } from "@/components/ThemedText";
import { ThemedView } from "@/components/ThemedView";
import { ScreenGradient } from "@/components/surface/ScreenGradient";
import { PanelFill, panelFrame } from "@/components/surface/Panel";
import {
  defaultTargetFor,
  isTimedExercise,
  loadCustomExercises,
  renameCustomExercise,
  renameExerciseInPlans,
  type CustomExercise,
} from "@/lib/customExercises";
import { isCatalogExerciseName, localizeExerciseName } from "@/lib/exerciseNameCatalog";
import { estimate1RM } from "@/lib/strengthProgress";
import { isRecordSet, recordBaseline } from "@/lib/recordDetection";
import { useMeasureOverrides } from "@/hooks/useMeasureOverrides";
import { LinearGradient } from "expo-linear-gradient";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius, Colors, FontFamily } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { RootStackParamList } from "@/navigation/RootStackNavigator";
import {
  getWorkoutPlans,
  WorkoutPlan,
  Exercise,
  addWorkoutSession,
  getWorkoutHistory,
  WorkoutSession,
  WeightRecommendation,
  getUserPreferences,
  setUserPreferences,
  mergeRestTimerPreference,
  FitnessLevel,
  FitnessGoal,
  UserPreferences,
  SetType,
  SetData,
  saveWorkoutPlan,
} from "@/lib/storage";
import {
  appendedSet,
  beatsTopSet,
  carryOverToNextSet,
  isExerciseDone,
  liveSets,
  nextOpenExercise,
  nextSupersetStep,
  replicateSource,
  topSet,
} from "@/lib/workoutSetFlow";
import { isTimedTarget, supersetLabels, supersetMembers } from "@/lib/planStructure";
import {
  applyPlanDeviation,
  detectPlanDeviations,
  type PlanDeviation,
} from "@/lib/planDeviations";
import { loadAnsweredDeviations, rememberAnsweredDeviation } from "@/lib/planDeviationStore";
import {
  getMuscleGroupMeta,
} from "@/lib/exerciseImages";
import { ExerciseVariantSheet } from "@/components/workout/ExerciseVariantSheet";
import { hasVariant, variantSummary } from "@/lib/exerciseVariant";
import { formatClock } from "@/lib/elapsedLabel";
import { trackOnce, trackWorkoutCompleted } from "@/lib/analytics";
import { ShareRecordSheet, type ShareableRecord } from "@/components/records/ShareRecordSheet";
import type { ExerciseVariant } from "@/lib/storage";
import ExerciseDetailModal from "@/components/ExerciseDetailModal";
import { prefetchWorkoutExerciseMedia } from "../../services/exerciseMedia";
import { ExerciseDbThumb } from "@/components/workout/ExerciseDbThumb";
import { repsMeetsTarget } from "@/lib/coachHelpers";
import { toast } from "@/lib/toast";
import { consumeFirstUseHint } from "@/lib/firstUseHint";
import { NativeToastHost } from "@/components/NativeToastHost";
import { computeAdaptiveProgression, gearFor } from "@shared/coachProgression";
import {
  buildExerciseCoachMeta,
  clearConservativeModeForExercise,
  getCoachStatesForExercises,
  recordSessionCoachOutcomes,
  type ExerciseCoachState,
} from "@/lib/coachProgressionState";
import {
  saveActiveWorkoutDraft,
  loadActiveWorkoutDraft,
  clearActiveWorkoutDraft,
  type ActiveWorkoutDraft,
  isLiveDraft,
} from "@/lib/activeWorkoutPersistence";
import { syncWorkoutActivity } from "@/lib/workoutLiveActivity";
import { scheduleDataSync, scheduleSessionSync } from "@/lib/dataSync";
import { useKeepAwake } from "expo-keep-awake";
import {
  notchSafeTopPadding,
  HEADER_SAFE_MARGIN_TOP,
} from "@/lib/paddingTopUnderHeader";

const ACTIVE_WORKOUT_AUTOSAVE_MS = 4000;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const { width: SCREEN_WIDTH } = Dimensions.get("window");

type ActiveWorkoutRouteProp = RouteProp<RootStackParamList, "ActiveWorkout">;

type SetRating = "green" | "yellow" | "red" | null;
type DifficultyRating = "easy" | "good" | "hard";




interface ExerciseProgress {
  exerciseId: string;
  sets: SetData[];
  /** Closed early mid-workout: unfinished sets were skipped on purpose. */
  closed?: boolean;
  variant?: ExerciseVariant;
}

interface PRRecord {
  exerciseName: string;
  weight: number;
  reps: number;
}

const RATING_COLORS = {
  green: "#22C55E",
  yellow: "#F59E0B",
  red: "#EF4444",
};

const DEFAULT_REST_TIME = 90;
const BAR_WEIGHT = 20;
const AVAILABLE_PLATES = [25, 20, 15, 10, 5, 2.5, 1.25];

function calculatePlates(totalWeight: number): { plates: number[] } {
  const weightPerSide = (totalWeight - BAR_WEIGHT) / 2;
  if (weightPerSide <= 0) {
    return { plates: [] };
  }

  const platesNeeded: number[] = [];
  let remaining = weightPerSide;

  for (const plate of AVAILABLE_PLATES) {
    while (remaining >= plate) {
      platesNeeded.push(plate);
      remaining -= plate;
    }
  }

  return { plates: platesNeeded };
}

function PlateCalculatorModal({
  visible,
  weight,
  onClose,
}: {
  visible: boolean;
  weight: number;
  onClose: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const calculation = calculatePlates(weight);
  const perSide =
    calculation.plates.length > 0
      ? t("activeWorkout.plateCalc.perSide", { plates: calculation.plates.join(" + ") })
      : t("activeWorkout.plateCalc.justTheBar");

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade">
      <Pressable style={styles.plateModalOverlay} onPress={onClose}>
        <Animated.View
          entering={ZoomIn.duration(200)}
          style={[styles.plateModalContent, { backgroundColor: theme.backgroundDefault }]}
        >
          <View style={styles.plateHeader}>
            <Feather name="disc" size={24} color={theme.primary} />
            <ThemedText style={styles.plateTitle}>{t("activeWorkout.plateCalc.title")}</ThemedText>
          </View>

          <View style={styles.plateBarSection}>
            <ThemedText style={[styles.plateLabel, { color: theme.textSecondary }]}>
              {t("activeWorkout.plateCalc.barWeight")}
            </ThemedText>
            <ThemedText style={styles.plateValue}>{BAR_WEIGHT}kg</ThemedText>
          </View>

          <View style={styles.plateDivider}>
            <View style={[styles.plateDividerLine, { backgroundColor: theme.border }]} />
          </View>

          <View style={styles.plateResultSection}>
            <ThemedText style={[styles.plateLabel, { color: theme.textSecondary }]}>
              {t("activeWorkout.plateCalc.total", { weight: formatKg(weight) })}
            </ThemedText>
            <View style={styles.plateResult}>
              {calculation.plates.length > 0 ? (
                <View style={styles.plateVisual}>
                  {calculation.plates.map((plate, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.plateChip,
                        {
                          backgroundColor: theme.primary,
                          width: 30 + plate * 1.2,
                        },
                      ]}
                    >
                      <ThemedText style={styles.plateChipText}>{plate}</ThemedText>
                    </View>
                  ))}
                </View>
              ) : null}
              <ThemedText style={[styles.plateDescription, { color: theme.text }]}>
                {perSide}
              </ThemedText>
            </View>
          </View>

          <Pressable
            onPress={onClose}
            style={[styles.plateCloseButton, { backgroundColor: theme.backgroundSecondary }]}
          >
            <ThemedText style={{ color: theme.text }}>{t("activeWorkout.plateCalc.gotIt")}</ThemedText>
          </Pressable>
        </Animated.View>
      </Pressable>
    </Modal>
  );
}

/**
 * Web-only CSS for the active workout screen.
 * RN Web maps `nativeID` -> DOM `id`, so we target ids here.
 */
function WorkoutWebStyles() {
  if (Platform.OS !== "web") return null;
  return (
    <style>{`
      #fitplan-chip-bar {
        display: flex !important;
        flex-direction: row !important;
        overflow-x: auto !important;
        overflow-y: hidden !important;
        -webkit-overflow-scrolling: touch;
        scrollbar-width: none;
        -ms-overflow-style: none;
        scroll-behavior: smooth;
        overscroll-behavior-x: contain;
      }
      #fitplan-chip-bar::-webkit-scrollbar { display: none; width: 0; height: 0; }
      #fitplan-chip-bar > * { flex-shrink: 0; }
      #fitplan-rest-timer-num {
        display: flex !important;
        align-items: center !important;
        justify-content: center !important;
        text-align: center;
        font-variant-numeric: tabular-nums;
        line-height: 1 !important;
      }
    `}</style>
  );
}

/**
 * Non-blocking rest timer: a compact bar that sits above the bottom action
 * buttons so the athlete can still see and scroll their workout (next set,
 * previous numbers) while resting — unlike the old full-screen modal.
 */
function RestTimerBar({
  timeLeft,
  totalSeconds = DEFAULT_REST_TIME,
  onSkip,
  onAdjust,
}: {
  timeLeft: number;
  totalSeconds?: number;
  onSkip: () => void;
  onAdjust: (delta: number) => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const progress =
    totalSeconds > 0 ? Math.min(Math.max(timeLeft / totalSeconds, 0), 1) : 0;

  return (
    <Animated.View
      entering={FadeInDown.duration(200)}
      exiting={FadeOutDown.duration(150)}
      style={[styles.restBar, { backgroundColor: theme.backgroundDefault, borderColor: theme.border }]}
    >
      <View style={styles.restBarTrack} pointerEvents="none">
        <View
          style={[
            styles.restBarFill,
            { width: `${progress * 100}%`, backgroundColor: theme.primary },
          ]}
        />
      </View>
      <View style={styles.restBarRow}>
        <Feather name="clock" size={16} color={theme.primary} />
        <ThemedText style={styles.restBarTime}>{formatClock(timeLeft)}</ThemedText>
        <View style={styles.restBarSpacer} />
        <Pressable
          onPress={() => onAdjust(-15)}
          style={[styles.restBarStep, { borderColor: theme.border }]}
          hitSlop={6}
          accessibilityLabel={t("activeWorkout.restMinus15")}
          testID="button-rest-minus"
        >
          <ThemedText style={[styles.restBarStepText, { color: theme.text }]}>−15s</ThemedText>
        </Pressable>
        <Pressable
          onPress={() => onAdjust(15)}
          style={[styles.restBarStep, { borderColor: theme.border }]}
          hitSlop={6}
          accessibilityLabel={t("activeWorkout.restPlus15")}
          testID="button-rest-plus"
        >
          <ThemedText style={[styles.restBarStepText, { color: theme.text }]}>+15s</ThemedText>
        </Pressable>
        <Pressable
          onPress={onSkip}
          style={[styles.restBarSkip, { backgroundColor: theme.primary }]}
          hitSlop={6}
          accessibilityLabel={t("activeWorkout.skipRest")}
          testID="button-rest-skip"
        >
          <Feather name="skip-forward" size={16} color={theme.onChalk} />
        </Pressable>
      </View>
    </Animated.View>
  );
}

/**
 * A record is good news, not an interruption: a small banner under the status
 * bar that leaves the set grid usable, fades out on its own and closes on a
 * tap. The full-screen modal with a bouncing badge and a "Super!" button had
 * to be dismissed before the next set could be logged.
 */
function PRToast({
  pr,
  onClose,
  onShare,
}: {
  pr: PRRecord | null;
  onClose: () => void;
  onShare: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!pr) return;
    const timer = setTimeout(onClose, 4000);
    return () => clearTimeout(timer);
  }, [pr, onClose]);

  if (!pr) return null;

  return (
    <Animated.View
      entering={FadeInUp.duration(220)}
      exiting={FadeOutUp.duration(180)}
      style={[styles.prToastWrap, { top: insets.top + Spacing.sm }]}
      pointerEvents="box-none"
    >
      <Pressable
        onPress={onClose}
        style={[
          styles.prToast,
          { backgroundColor: theme.backgroundSecondary, borderColor: theme.hairlineStrong },
        ]}
        accessibilityRole="button"
        accessibilityLabel={t("activeWorkout.pr.title")}
        testID="toast-pr"
      >
        <View style={styles.prToastBadge}>
          <Feather name="award" size={14} color={PLATE_INK} />
        </View>
        <View style={styles.prToastCopy}>
          <ThemedText style={styles.prToastTitle}>{t("activeWorkout.pr.title")}</ThemedText>
          <ThemedText style={[styles.prToastLine, { color: theme.textSecondary }]} numberOfLines={1}>
            {t("activeWorkout.pr.line", {
              exercise: localizeExerciseName(pr.exerciseName, i18n.language),
              weight: pr.weight.toLocaleString(i18n.language, { maximumFractionDigits: 2 }),
              reps: pr.reps,
            })}
          </ThemedText>
        </View>
        <Pressable
          onPress={onShare}
          hitSlop={10}
          style={styles.prToastShare}
          accessibilityLabel={t("records.share")}
          testID="button-pr-share"
        >
          <Feather name="share" size={18} color={theme.text} />
        </Pressable>
      </Pressable>
    </Animated.View>
  );
}

type SummaryExerciseRow = {
  name: string;
  sets: number;
  best: string;
  last: string | null;
  improved: boolean;
};

function WorkoutSummary({
  visible,
  duration,
  totalSets,
  completedSets,
  totalVolume,
  prs,
  workoutName,
  deviations,
  onAnswerDeviation,
  exercises,
  onClose,
}: {
  /** What was done, exercise by exercise: best set and last time's. */
  exercises: SummaryExerciseRow[];
  visible: boolean;
  duration: number;
  totalSets: number;
  completedSets: number;
  totalVolume: number;
  prs: PRRecord[];
  workoutName: string;
  deviations: PlanDeviation[];
  onAnswerDeviation: (deviation: PlanDeviation, accept: boolean) => void;
  onClose: () => void;
}) {
  const { t, i18n } = useTranslation();
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  const handleShare = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

    const today = new Date().toLocaleDateString(i18n.language, {
      weekday: "long",
      month: "short",
      day: "numeric",
    });

    const prLine =
      prs.length > 0
        ? `\n${t("activeWorkout.shareText.prs", {
            list: prs.map((pr) => `${pr.exerciseName} (${formatKg(pr.weight)} kg × ${pr.reps})`).join(", "),
          })}`
        : "";

    const text =
      `${t("activeWorkout.shareText.complete", { name: workoutName })}\n` +
      `📅 ${today}\n` +
      t("activeWorkout.shareText.stats", {
        time: formatClock(duration),
        sets: completedSets,
        volume: totalVolume.toLocaleString(),
      }) +
      prLine +
      `\n\n${t("activeWorkout.shareText.tagline")}`;

    Share.share({ message: text });
  };

  // Render nothing when invisible — safe because this is a JS overlay,
  // not a native Modal. No UIKit presentation context to clean up.
  if (!visible) return null;

  const today = new Date().toLocaleDateString(i18n.language, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });

  // Use an absolute-fill overlay instead of a native <Modal>.
  // A native Modal that is force-unmounted (vs. properly dismissed) leaves
  // iOS's UIKit presentation context in a transitioning state, which causes
  // a blank/black frame when navigation.reset() fires in the same render.
  // A plain View overlay has no native presentation layer — navigation.reset()
  // can fire immediately and safely destroy the entire screen.
  //
  // Layout: what you did, not a centred badge on an empty screen. Headline,
  // one stats strip, new records, then every exercise with its best set
  // against last time's.
  return (
    <Animated.View
      entering={FadeIn.duration(220)}
      style={[StyleSheet.absoluteFillObject, styles.summaryOverlay]}
    >
      <ThemedView style={styles.summaryRoot}>
        <ScreenGradient />
        <ScrollView
          contentContainerStyle={[
            styles.summaryScroll,
            { paddingTop: insets.top + Spacing.xl, paddingBottom: insets.bottom + 120 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <ThemedText style={[styles.summaryEyebrow, { color: theme.textSecondary }]}>
            {today}
          </ThemedText>
          <ThemedText style={styles.summaryHeadline}>{workoutName}</ThemedText>
          <View style={styles.summaryDoneRow}>
            <Feather name="check-circle" size={15} color={theme.chalk} />
            <ThemedText style={[styles.summaryDoneText, { color: theme.textSecondary }]}>
              {t("postWorkout.workoutComplete")}
            </ThemedText>
          </View>

          <View style={[styles.summaryStrip, panelFrame(theme)]}>
            <PanelFill />
            {[
              { value: formatClock(duration), label: t("postWorkout.duration") },
              { value: String(completedSets), label: t("postWorkout.sets") },
              { value: totalVolume.toLocaleString(i18n.language), label: t("postWorkout.kgVolume") },
            ].map((item, i) => (
              <View
                key={i}
                style={[
                  styles.summaryStat,
                  i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.hairline },
                ]}
              >
                <ThemedText style={styles.summaryStatNum} numberOfLines={1}>
                  {item.value}
                </ThemedText>
                <ThemedText style={[styles.summaryStatCaption, { color: theme.textSecondary }]}>
                  {item.label}
                </ThemedText>
              </View>
            ))}
          </View>

          {prs.length > 0 ? (
            <>
              <ThemedText style={[styles.summarySection, { color: theme.textSecondary }]}>
                {t("progress.recordsTitle")}
              </ThemedText>
              <View style={[styles.summaryList, panelFrame(theme)]}>
                <PanelFill />
                {prs.map((pr, i) => (
                  <View
                    key={pr.exerciseName}
                    style={[styles.summaryRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline }]}
                  >
                    <Feather name="award" size={16} color={theme.plateMedium} />
                    <ThemedText style={styles.summaryRowName} numberOfLines={1}>
                      {pr.exerciseName}
                    </ThemedText>
                    <ThemedText style={styles.summaryRowBest}>
                      {formatKg(pr.weight)} kg × {pr.reps}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {exercises.length > 0 ? (
            <>
              <ThemedText style={[styles.summarySection, { color: theme.textSecondary }]}>
                {t("postWorkout.exercisesTitle")}
              </ThemedText>
              <View style={[styles.summaryList, panelFrame(theme)]} testID="summary-exercises">
                <PanelFill />
                {exercises.map((ex, i) => (
                  <View
                    key={i}
                    style={[styles.summaryRow, i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline }]}
                  >
                    <View style={styles.summaryRowText}>
                      <ThemedText style={styles.summaryRowName} numberOfLines={1}>
                        {ex.name}
                      </ThemedText>
                      <ThemedText style={[styles.summaryRowMeta, { color: theme.textSecondary }]} numberOfLines={1}>
                        {t("progress.setsCount", { count: ex.sets })}
                        {ex.last ? ` · ${t("activeWorkout.topSet.lastLabel")} ${ex.last}` : ""}
                      </ThemedText>
                    </View>
                    <View style={styles.summaryRowRight}>
                      {ex.improved ? <Feather name="trending-up" size={14} color={theme.chalk} /> : null}
                      <ThemedText style={styles.summaryRowBest}>{ex.best}</ThemedText>
                    </View>
                  </View>
                ))}
              </View>
            </>
          ) : null}

          {deviations[0] ? (
            <PlanHabitCard
              key={deviations[0].key}
              deviation={deviations[0]}
              onAnswer={(accept) => onAnswerDeviation(deviations[0], accept)}
            />
          ) : null}
        </ScrollView>

        <View style={[styles.summaryBar, { paddingBottom: insets.bottom + Spacing.lg }]}>
          <Pressable
            onPress={handleShare}
            style={({ pressed }) => [styles.summaryShareBtn, pressed && { opacity: 0.7 }]}
            accessibilityRole="button"
            accessibilityLabel={t("postWorkout.shareWorkout")}
            testID="button-share-workout"
          >
            <Feather name="share" size={20} color={theme.text} />
          </Pressable>
          <Pressable
            onPress={onClose}
            style={({ pressed }) => [styles.summaryDoneBtn, { backgroundColor: theme.chalk }, pressed && { opacity: 0.85 }]}
            accessibilityRole="button"
            testID="button-summary-done"
          >
            <ThemedText style={[styles.summaryDoneBtnText, { color: theme.onChalk }]}>
              {t("postWorkout.done")}
            </ThemedText>
          </Pressable>
        </View>
      </ThemedView>
    </Animated.View>
  );
}

/** "You always skip X — take it out of the plan?" One habit at a time. */
function PlanHabitCard({
  deviation,
  onAnswer,
}: {
  deviation: PlanDeviation;
  onAnswer: (accept: boolean) => void;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const localizeName = useLocalizeExerciseName();

  const question = (() => {
    switch (deviation.kind) {
      case "skip":
        return t("activeWorkout.planHabit.skip", { name: localizeName(deviation.exerciseName) });
      case "sets":
        return t("activeWorkout.planHabit.sets", {
          name: localizeName(deviation.exerciseName),
          to: deviation.to,
          from: deviation.from,
        });
      case "add":
        return t("activeWorkout.planHabit.add", {
          name: localizeName(deviation.exercise.name),
          sets: deviation.exercise.sets,
        });
      case "replace":
        return t("activeWorkout.planHabit.replace", {
          old: localizeName(deviation.exerciseName),
          name: localizeName(deviation.exercise.name),
        });
    }
  })();

  return (
    <Animated.View
      entering={FadeInUp.delay(450).duration(400)}
      style={styles.habitCard}
      testID="plan-habit-card"
    >
      <View style={styles.habitHeader}>
        <Feather name="zap" size={14} color={theme.chalk} />
        <ThemedText style={[styles.habitEyebrow, { color: theme.chalkDim }]}>
          {t("activeWorkout.planHabit.eyebrow")}
        </ThemedText>
      </View>
      <ThemedText style={[styles.habitQuestion, { color: theme.text }]}>{question}</ThemedText>
      <View style={styles.habitActions}>
        <Pressable
          onPress={() => onAnswer(false)}
          style={({ pressed }) => [styles.habitBtn, styles.habitBtnGhost, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          testID="button-plan-habit-no"
        >
          <ThemedText style={[styles.habitBtnText, { color: theme.text }]}>
            {t("activeWorkout.planHabit.no")}
          </ThemedText>
        </Pressable>
        <Pressable
          onPress={() => onAnswer(true)}
          style={({ pressed }) => [styles.habitBtn, { backgroundColor: theme.chalk }, pressed && { opacity: 0.8 }]}
          accessibilityRole="button"
          testID="button-plan-habit-yes"
        >
          <ThemedText style={[styles.habitBtnText, { color: theme.onChalk }]}>
            {t("activeWorkout.planHabit.yes")}
          </ThemedText>
        </Pressable>
      </View>
    </Animated.View>
  );
}

function QuickAdjustButton({
  label,
  onPress,
  type,
}: {
  label: string;
  onPress: () => void;
  type: "increase" | "decrease";
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  return (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
      style={[
        styles.quickAdjustButton,
        {
          backgroundColor:
            type === "increase"
              ? theme.primary + "15"
              : theme.backgroundSecondary,
          borderColor:
            type === "increase" ? theme.primary : theme.border,
        },
      ]}
    >
      <ThemedText
        style={[
          styles.quickAdjustText,
          {
            color:
              type === "increase"
                ? theme.primary
                : theme.textSecondary,
          },
        ]}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}


/** No workout runs this long: a draft started earlier restarts its clock when resumed. */

export default function ActiveWorkoutScreen() {
  const insets = useSafeAreaInsets();
  const workoutHeaderPaddingTop = notchSafeTopPadding(
    Platform.OS === "android"
      ? Math.max(insets.top, StatusBar.currentHeight ?? 0)
      : insets.top,
  );
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, i18n } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const route = useRoute<ActiveWorkoutRouteProp>();
  const [plan, setPlan] = useState<WorkoutPlan | null>(null);
  const [currentExerciseIndex, setCurrentExerciseIndex] = useState(0);
  const localizeName = useLocalizeExerciseName();
  const { overrides: measureOverrides, setMeasure, reload: reloadMeasureOverrides } = useMeasureOverrides();
  // The athlete's own exercises can be renamed right here: one created from a
  // half-typed search ("deadlift e") was otherwise stuck with that name.
  const [customExercises, setCustomExercises] = useState<CustomExercise[]>([]);
  useEffect(() => {
    void loadCustomExercises().then(setCustomExercises);
  }, []);
  const customFor = (name: string) =>
    customExercises.find((c) => c.name.trim().toLowerCase() === name.trim().toLowerCase());
  const renameInWorkout = (name: string) => {
    const custom = customFor(name);
    if (!custom) return;
    Alert.prompt(
      t("exercises.custom.renameTitle"),
      t("exercises.custom.renameMessage"),
      async (value) => {
        const to = (value ?? "").trim();
        const result = await renameCustomExercise(custom.id, to, isCatalogExerciseName);
        if (!result.ok) {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
          toast.error(t(result.reason === "taken" ? "exercises.custom.nameTaken" : "exercises.custom.nameEmpty"));
          return;
        }
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        setPlan((prev) => (prev ? renameExerciseInPlans([prev], name, to)[0] : prev));
        setCustomExercises(await loadCustomExercises());
        void reloadMeasureOverrides();
        scheduleDataSync();
      },
      "plain-text",
      name,
    );
  };
  const [currentSetIndex, setCurrentSetIndex] = useState(0);
  const [progress, setProgress] = useState<ExerciseProgress[]>([]);
  /** Exercise whose "done differently today" sheet is open. */
  const [variantIndex, setVariantIndex] = useState<number | null>(null);
  const [lastWeekProgress, setLastWeekProgress] = useState<ExerciseProgress[]>(
    []
  );
  const [allHistory, setAllHistory] = useState<WorkoutSession[]>([]);
  const [workoutStartedAt, setWorkoutStartedAt] = useState(Date.now());
  const [elapsedTime, setElapsedTime] = useState(0);
  const draftSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [showRestTimer, setShowRestTimer] = useState(false);
  const [restTimeLeft, setRestTimeLeft] = useState(DEFAULT_REST_TIME);
  /** Length of the running rest — the plan's own pause can differ from the default. */
  const [restTotal, setRestTotal] = useState<number | null>(null);
  /** null = follow the default (open until the first set is done). */
  const [warmupExpanded, setWarmupExpanded] = useState<boolean | null>(null);
  // Pause picked for an exercise (header chip), seconds, by exercise id;
  // remembered per exercise across workouts.
  const [restOverrides, setRestOverrides] = useState<Record<string, number>>({});
  // The active set row registers its check here so the wide footer button can
  // log the set — the one action repeated all session long.
  const activeSetCheck = useRef<(() => void) | null>(null);
  const registerActiveSetCheck = useCallback((fn: (() => void) | null) => {
    activeSetCheck.current = fn;
  }, []);
  const [currentPR, setCurrentPR] = useState<PRRecord | null>(null);
  const closePRToast = useCallback(() => setCurrentPR(null), []);
  const [sharePR, setSharePR] = useState<ShareableRecord | null>(null);
  const [prsThisSession, setPrsThisSession] = useState<PRRecord[]>([]);
  const [showSummary, setShowSummary] = useState(false);
  const [planDeviations, setPlanDeviations] = useState<PlanDeviation[]>([]);
  const [nextSetCoachMessage, setNextSetCoachMessage] = useState<string | null>(null);
  const [coachStateByExercise, setCoachStateByExercise] = useState<
    Record<string, ExerciseCoachState>
  >({});
  const sessionSuggestionsRef = useRef<Record<string, number>>({});
  const navFiredRef = useRef(false);
  const isSavingRef = useRef(false);
  const scrollRef = useRef<ScrollView>(null);
  const sectionOffsetsRef = useRef<Record<number, number>>({});
  // A restored workout opens at the exercise it was on, not at the top while
  // the bar highlights exercise 3.
  const restoreScrollToRef = useRef<number | null>(null);
  const timerEndTimeRef = useRef<number | null>(null);
  const scheduledNotifIdRef = useRef<string | null>(null);
  const [showExerciseDetail, setShowExerciseDetail] = useState(false);
  const [detailExerciseIndex, setDetailExerciseIndex] = useState(0);
  const [fitnessLevel, setFitnessLevel] = useState<FitnessLevel | null>(null);
  const [fitnessGoals, setFitnessGoals] = useState<FitnessGoal[]>([]);
  const [restTimerEnabled, setRestTimerEnabled] = useState(true);
  const [circuitMode, setCircuitMode] = useState(false);
  const [preferencesSnapshot, setPreferencesSnapshot] =
    useState<UserPreferences | null>(null);
  const buttonScale = useSharedValue(1);

  // Rest duration varies by goal: strength needs longer recovery than endurance/fat-loss
  const restDuration = useMemo(() => {
    if (fitnessGoals.includes("get_stronger")) return 180; // 3 min — heavy loads need CNS recovery
    if (fitnessGoals.includes("lose_fat"))     return 45;  // 45 s  — elevated HR is the goal
    return 90; // default: muscle / build_muscle
  }, [fitnessGoals]);

  /**
   * The pause picked in the header for this exercise wins, then the plan's
   * own ("90 Sek Pause"), then the goal default.
   */
  const restFor = (exercise: Exercise | undefined): number => {
    const picked = exercise ? restOverrides[exercise.id] : undefined;
    if (picked) return picked;
    return exercise?.restSeconds && exercise.restSeconds > 0 ? exercise.restSeconds : restDuration;
  };

  const animatedButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buttonScale.value }],
  }));

  // Cancels the pending rest notification and clears end-time tracking.
  const cancelRestNotification = () => {
    if (scheduledNotifIdRef.current) {
      Notifications.cancelScheduledNotificationAsync(scheduledNotifIdRef.current);
      scheduledNotifIdRef.current = null;
    }
    timerEndTimeRef.current = null;
  };

  // Schedules a notification for `seconds` from now and records the end time.
  const scheduleRestNotification = async (seconds: number) => {
    cancelRestNotification();
    timerEndTimeRef.current = Date.now() + seconds * 1000;
    try {
      const id = await Notifications.scheduleNotificationAsync({
        content: {
          title: t("activeWorkout.restNotificationTitle"),
          body: t("activeWorkout.restNotificationBody"),
          sound: true,
        },
        trigger: {
          type: SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds,
          repeats: false,
        },
      });
      scheduledNotifIdRef.current = id;
    } catch {
      // Notification permission may be denied — timer still works visually.
    }
  };

  const startRest = (seconds: number) => {
    if (!restTimerEnabled) return;
    setShowRestTimer(true);
    setRestTotal(seconds);
    setRestTimeLeft(seconds);
    scheduleRestNotification(seconds);
  };

  // Request notification permissions and set up AppState sync for background timer.
  useEffect(() => {
    Notifications.requestPermissionsAsync();

    // Play sound even when notification arrives while app is foregrounded,
    // but suppress the visual alert banner (the in-app modal is the UI).
    Notifications.setNotificationHandler({
      handleNotification: async () => ({
        shouldShowBanner: false,
        shouldShowList: false,
        shouldPlaySound: true,
        shouldSetBadge: false,
      }),
    });

    // When the app returns to foreground, correct the countdown for time
    // elapsed while the screen was locked (JS timers freeze on iOS background).
    const sub = AppState.addEventListener("change", (nextState: AppStateStatus) => {
      if (nextState === "active" && timerEndTimeRef.current !== null) {
        const remaining = Math.ceil((timerEndTimeRef.current - Date.now()) / 1000);
        if (remaining <= 0) {
          // Timer already fired while screen was off.
          scheduledNotifIdRef.current = null;
          timerEndTimeRef.current = null;
          setShowRestTimer(false);
          setRestTimeLeft(DEFAULT_REST_TIME);
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        } else {
          // Snap the countdown to the real remaining time.
          setRestTimeLeft(remaining);
        }
      }
    });

    return () => sub.remove();
  }, []);

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    // Finished: the summary shows the saved duration, not a clock that keeps going.
    if (showSummary) return;
    // The workout clock always runs. It used to stop whenever the rest timer
    // was switched off, so a whole session without rest timer saved 0:00.
    const tick = () => setElapsedTime(Math.floor((Date.now() - workoutStartedAt) / 1000));
    tick();
    const interval = setInterval(tick, 1000);
    return () => clearInterval(interval);
  }, [workoutStartedAt, showSummary]);

  const buildActiveWorkoutDraft = useCallback((): ActiveWorkoutDraft | null => {
    if (!plan) return null;
    return {
      version: 1,
      savedAt: new Date().toISOString(),
      route: {
        planId: route.params.planId,
        planName: route.params.planName,
        dayIndex: route.params.dayIndex,
      },
      plan,
      progress,
      lastWeekProgress,
      currentExerciseIndex,
      currentSetIndex,
      workoutStartedAt,
      showRestTimer,
      restTimeLeft,
      restTimerEndAt: timerEndTimeRef.current,
      prsThisSession,
      coachStateByExercise,
      sessionSuggestionsByExerciseId: { ...sessionSuggestionsRef.current },
      restTimerEnabled,
    };
  }, [
    plan,
    progress,
    lastWeekProgress,
    currentExerciseIndex,
    currentSetIndex,
    workoutStartedAt,
    showRestTimer,
    restTimeLeft,
    prsThisSession,
    coachStateByExercise,
    restTimerEnabled,
    route.params.planId,
    route.params.planName,
    route.params.dayIndex,
  ]);

  const pendingDraftSaveRef = useRef(false);
  const showSummaryRef = useRef(showSummary);
  showSummaryRef.current = showSummary;
  const buildDraftRef = useRef(buildActiveWorkoutDraft);
  buildDraftRef.current = buildActiveWorkoutDraft;

  // Stable, and reads the latest state through the ref. It used to depend on
  // the draft builder, which changes with the rest countdown every second —
  // so during a pause the 4 s debounce restarted every tick and never fired.
  // iOS killing the app mid-pause lost every set logged since the last save.
  const scheduleActiveWorkoutAutosave = useCallback(() => {
    if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    pendingDraftSaveRef.current = true;
    draftSaveTimerRef.current = setTimeout(() => {
      pendingDraftSaveRef.current = false;
      const draft = buildDraftRef.current();
      if (draft) {
        void saveActiveWorkoutDraft(draft).catch(() => {});
      }
    }, ACTIVE_WORKOUT_AUTOSAVE_MS);
  }, []);

  // Going to the background is the last reliable moment before iOS may kill
  // the app: write the draft now instead of waiting for the debounce.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (next: AppStateStatus) => {
      if (next === "active" || showSummaryRef.current) return;
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
      pendingDraftSaveRef.current = false;
      const draft = buildDraftRef.current();
      if (draft) void saveActiveWorkoutDraft(draft).catch(() => {});
    });
    return () => sub.remove();
  }, []);

  // Leaving the screen (minimise) cancels the debounced save above, so a set
  // logged in the last few seconds before leaving was lost. Flush it instead —
  // but never after the workout was finished, or the cleared draft would come
  // back as a phantom "workout in progress".
  useEffect(
    () => () => {
      if (!pendingDraftSaveRef.current || showSummaryRef.current) return;
      pendingDraftSaveRef.current = false;
      const draft = buildDraftRef.current();
      if (draft) void saveActiveWorkoutDraft(draft).catch(() => {});
    },
    [],
  );

  useEffect(() => {
    if (!plan || progress.length === 0 || showSummary) return;
    scheduleActiveWorkoutAutosave();
    return () => {
      if (draftSaveTimerRef.current) clearTimeout(draftSaveTimerRef.current);
    };
  }, [
    plan,
    progress,
    lastWeekProgress,
    currentExerciseIndex,
    currentSetIndex,
    workoutStartedAt,
    showRestTimer,
    // Not restTimeLeft: it ticks every second and kept resetting the
    // debounce. The draft stores the rest timer's end time instead.
    prsThisSession,
    coachStateByExercise,
    restTimerEnabled,
    showSummary,
    scheduleActiveWorkoutAutosave,
  ]);

  const currentExerciseName =
    plan?.days[route.params.dayIndex]?.exercises[currentExerciseIndex]?.name ??
    "";
  useEffect(() => {
    setShowExerciseDetail(false);
  }, [currentExerciseIndex, currentExerciseName]);

  // Hold the screen awake for the whole session. Expo does NOT do this on its
  // own — the comment that used to sit here claimed the platform handled it,
  // and nothing did, so on a phone the screen dimmed and locked between sets
  // and had to be unlocked again for every single entry. The hook releases on
  // unmount, so leaving the workout hands the screen back to the system.
  useKeepAwake();

  // Web needs its own path anyway: a browser wake lock is dropped whenever the
  // tab is hidden, so it has to be re-acquired when the tab becomes visible.
  useEffect(() => {
    if (Platform.OS !== "web") return;
    const nav = typeof navigator !== "undefined" ? (navigator as any) : null;
    if (!nav?.wakeLock?.request) return;

    let lock: any = null;
    let released = false;

    const acquire = async () => {
      try {
        if (document.visibilityState !== "visible") return;
        lock = await nav.wakeLock.request("screen");
        lock.addEventListener?.("release", () => {
          lock = null;
        });
      } catch {
        // User denied, unsupported, or tab not active — timer still works.
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === "visible" && !lock && !released) {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      released = true;
      document.removeEventListener("visibilitychange", onVisibility);
      try {
        void lock?.release?.();
      } catch {
        // ignore
      }
      lock = null;
    };
  }, []);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (showRestTimer && restTimeLeft > 0) {
      interval = setInterval(() => {
        setRestTimeLeft((prev) => {
          if (prev <= 1) {
            // Cancel the scheduled notification — the timer finished while the
            // app was in the foreground, so the notification is redundant.
            cancelRestNotification();
            setShowRestTimer(false);
            Haptics.notificationAsync(
              Haptics.NotificationFeedbackType.Success
            );
            return DEFAULT_REST_TIME;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [showRestTimer, restTimeLeft]);

  const loadData = async () => {
    try {
      const [plans, history, prefs] = await Promise.all([
        getWorkoutPlans(),
        getWorkoutHistory(),
        getUserPreferences(),
      ]);
      if (prefs?.fitnessLevel) setFitnessLevel(prefs.fitnessLevel);
      if (prefs?.fitnessGoals?.length) setFitnessGoals(prefs.fitnessGoals);
      setRestTimerEnabled(prefs?.restTimerEnabled !== false); // default true
      setPreferencesSnapshot(prefs);
      setAllHistory(history);

      const restored = route.params.restored === true;
      if (restored) {
        const draft = await loadActiveWorkoutDraft();
        if (
          draft &&
          draft.route.planId === route.params.planId &&
          draft.route.dayIndex === route.params.dayIndex
        ) {
          setPlan(draft.plan);
          setProgress(draft.progress);
          setLastWeekProgress(draft.lastWeekProgress);
          setCurrentExerciseIndex(draft.currentExerciseIndex);
          setCurrentSetIndex(draft.currentSetIndex);
          restoreScrollToRef.current = draft.currentExerciseIndex > 0 ? draft.currentExerciseIndex : null;
          // A draft untouched for hours was abandoned, not paused: resuming it
          // kept counting from the original start ("94:11:38") and finishing
          // it would have logged a four-day workout.
          // (savedAt can't tell: opening and minimising re-save the draft.)
          setWorkoutStartedAt(
            isLiveDraft(draft) ? draft.workoutStartedAt : Date.now(),
          );
          setShowRestTimer(draft.showRestTimer);
          setPrsThisSession(draft.prsThisSession);
          setCoachStateByExercise(draft.coachStateByExercise);
          const restoredDay = draft.plan.days[draft.route.dayIndex];
          if (restoredDay) {
            setRestOverrides(restOverridesFor(restoredDay.exercises, await loadRestByExercise()));
          }
          sessionSuggestionsRef.current = draft.sessionSuggestionsByExerciseId;
          if (draft.restTimerEnabled != null) {
            setRestTimerEnabled(draft.restTimerEnabled);
          }
          if (draft.restTimerEndAt != null) {
            timerEndTimeRef.current = draft.restTimerEndAt;
            const remaining = Math.ceil(
              (draft.restTimerEndAt - Date.now()) / 1000,
            );
            if (remaining > 0) {
              setRestTimeLeft(remaining);
            } else {
              setShowRestTimer(false);
              setRestTimeLeft(restDuration);
              timerEndTimeRef.current = null;
            }
          } else {
            setRestTimeLeft(draft.restTimeLeft);
          }
          return;
        }
      }

      const targetPlan = plans.find((p) => p.id === route.params.planId);
      if (!targetPlan) return;

      setPlan(targetPlan);

      const planExerciseNames = [
        ...new Set(
          targetPlan.days.flatMap((d) => d.exercises.map((e) => e.name)),
        ),
      ];
      prefetchWorkoutExerciseMedia(planExerciseNames);

      const day = targetPlan.days[route.params.dayIndex];

      // Each exercise's last time, in any plan or on any day — not only this
      // day of this plan, which left a lift done on another day without a
      // weight to start from.
      const lastEpList = lastPerformanceFor(day.exercises, history);

      const coachStates = await getCoachStatesForExercises(
        day.exercises.map((e) => e.name),
      );
      setCoachStateByExercise(coachStates);
      // Pauses picked for these exercises in earlier workouts.
      setRestOverrides(restOverridesFor(day.exercises, await loadRestByExercise()));

      const suggestions: Record<string, number> = {};
      for (const ex of day.exercises) {
        const lastEp = lastEpList.find((lep) => lep.exerciseId === ex.id);
        if (!lastEp?.sets?.length) continue;
        const key = ex.name.trim().toLowerCase();
        const coachState = coachStates[key] ?? {
          conservativeCyclesRemaining: 0,
          overrideStreak: 0,
        };
        const prog = computeAdaptiveProgression({
          exerciseName: ex.name,
          equipment: ex.equipment,
          targetRepsLabel: ex.reps,
          targetRepsNumber: ex.targetReps,
          plannedSetCount: ex.sets,
          lastSets: lastEp.sets,
          conservativeCyclesRemaining: coachState.conservativeCyclesRemaining,
        });
        if (prog) suggestions[ex.id] = prog.suggestedWeightKg;
      }
      sessionSuggestionsRef.current = suggestions;

      const initialProgress: ExerciseProgress[] = day.exercises.map((ex) => {
        const lastEp = lastEpList.find((lep) => lep.exerciseId === ex.id);
        const sets = Array.from({ length: ex.sets }, (_, i) => {
          const lw = lastEp?.sets?.[i];
          const hasLastWeek =
            lw != null &&
            ((typeof lw.weight === "string" && lw.weight.trim() !== "") ||
              (typeof lw.reps === "string" && lw.reps.trim() !== ""));
          if (hasLastWeek) {
            return { weight: "", reps: "", rating: null, completed: false };
          }
          const w =
            ex.targetWeight != null && Number.isFinite(ex.targetWeight)
              ? String(ex.targetWeight)
              : "";
          const r =
            ex.targetReps != null && Number.isFinite(ex.targetReps)
              ? String(ex.targetReps)
              : "";
          return { weight: w, reps: r, rating: null, completed: false };
        });
        return { exerciseId: ex.id, sets };
      });
      setProgress(initialProgress);

      setLastWeekProgress(lastEpList);
    } catch (error) {
      console.error("Error loading:", error);
    }
  };

  const dayIndex = route.params.dayIndex;

  const getProgressionForExercise = useCallback(
    (exerciseIndex: number): WeightRecommendation | null => {
      if (!plan || progress.length === 0) return null;
      const day = plan.days[dayIndex];
      const ex = day.exercises[exerciseIndex];
      if (!ex) return null;
      const ep = progress[exerciseIndex];
      const lastWeekExercise = lastWeekProgress.find(
        (lep) => lep.exerciseId === ep?.exerciseId,
      );
      if (!lastWeekExercise?.sets?.length) return null;
      const key = ex.name.trim().toLowerCase();
      const coachState = coachStateByExercise[key] ?? {
        conservativeCyclesRemaining: 0,
        overrideStreak: 0,
      };
      const result = computeAdaptiveProgression({
        exerciseName: ex.name,
        equipment: ex.equipment,
        targetRepsLabel: ex.reps,
        targetRepsNumber: ex.targetReps,
        plannedSetCount: ex.sets,
        lastSets: lastWeekExercise.sets,
        conservativeCyclesRemaining: coachState.conservativeCyclesRemaining,
      });
      if (!result) return null;
      return {
        recommendedWeight: result.recommendedWeight,
        recommendedReps: result.recommendedReps,
        reason: result.reason,
        confidence: result.confidence,
        contextKey: result.contextKey,
        contextParams: result.contextParams,
        suggestedWeightKg: result.suggestedWeightKg,
        previousWorkingWeightKg: result.previousWorkingWeightKg,
      };
    },
    [plan, progress, lastWeekProgress, coachStateByExercise, dayIndex],
  );

  const exerciseProgressionSuggestion = useMemo(
    () => getProgressionForExercise(currentExerciseIndex),
    [getProgressionForExercise, currentExerciseIndex],
  );

  const progressionCoachLabel = useMemo(() => {
    if (!exerciseProgressionSuggestion?.contextKey) return null;
    return t(
      `activeWorkout.coach.progression.${exerciseProgressionSuggestion.contextKey}`,
      kgParams(exerciseProgressionSuggestion.contextParams),
    );
  }, [exerciseProgressionSuggestion, t]);

  useEffect(() => {
    if (!exerciseProgressionSuggestion?.suggestedWeightKg || !plan) return;
    const ep = progress[currentExerciseIndex];
    if (ep) {
      sessionSuggestionsRef.current[ep.exerciseId] =
        exerciseProgressionSuggestion.suggestedWeightKg;
    }
  }, [currentExerciseIndex, exerciseProgressionSuggestion, plan, progress]);

  useEffect(() => {
    if (progressionCoachLabel) {
      setNextSetCoachMessage(progressionCoachLabel);
    } else {
      setNextSetCoachMessage(null);
    }
  }, [currentExerciseIndex, progressionCoachLabel]);

  const checkForPR = (
    exerciseName: string,
    weight: number,
    reps: number
  ) => {
    const sessionRecord = prsThisSession.find((pr) => pr.exerciseName === exerciseName);
    const isRecord = isRecordSet({
      baseline: recordBaseline(allHistory, exerciseName),
      sessionBest: sessionRecord ? sessionRecord.weight * sessionRecord.reps : 0,
      weight,
      reps,
    });
    if (!isRecord) return;

    setPrsThisSession((prev) =>
      prev.some((pr) => pr.exerciseName === exerciseName)
        ? prev.map((pr) =>
            pr.exerciseName === exerciseName ? { exerciseName, weight, reps } : pr
          )
        : [...prev, { exerciseName, weight, reps }]
    );
    // One banner per exercise and workout. Beating it again later in the
    // same workout just moves the PR mark in the set grid.
    if (sessionRecord) {
      Haptics.selectionAsync();
      return;
    }
    setCurrentPR({ exerciseName, weight, reps });
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  const handleUpdateSet = (
    exerciseIndex: number,
    setIndex: number,
    data: Partial<SetData>,
  ) => {
    setProgress((prev) => {
      const updated = [...prev];
      updated[exerciseIndex] = {
        ...updated[exerciseIndex],
        sets: updated[exerciseIndex].sets.map((s, i) =>
          i === setIndex ? { ...s, ...data } : s,
        ),
      };
      return updated;
    });
  };

  const handleToggleWarmup = (exerciseIndex: number, setIndex: number) => {
    Haptics.selectionAsync();
    const cur = progress[exerciseIndex]?.sets[setIndex];
    const nextType = cur?.setType === "warmup" ? "working" : "warmup";
    handleUpdateSet(exerciseIndex, setIndex, { setType: nextType });
  };

  const activateSet = (exerciseIndex: number, setIndex: number) => {
    setCurrentExerciseIndex(exerciseIndex);
    setCurrentSetIndex(setIndex);
  };

  const scrollToExercise = useCallback((exerciseIndex: number) => {
    const y = sectionOffsetsRef.current[exerciseIndex];
    if (y == null) return;
    scrollRef.current?.scrollTo({
      y: Math.max(0, y - Spacing.sm),
      animated: true,
    });
  }, []);

  const jumpToExercise = useCallback(
    (exerciseIndex: number) => {
      const ep = progress[exerciseIndex];
      const firstIncomplete = ep?.sets.findIndex((s) => !s.completed) ?? 0;
      const setIndex = firstIncomplete >= 0 ? firstIncomplete : 0;
      activateSet(exerciseIndex, setIndex);
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      requestAnimationFrame(() => scrollToExercise(exerciseIndex));
    },
    [progress, scrollToExercise],
  );

  const moveExerciseInWorkout = useCallback(
    (fromIndex: number, direction: -1 | 1) => {
      if (!plan) return;
      const toIndex = fromIndex + direction;
      const dayIndex = route.params.dayIndex;
      const exerciseCount = plan.days[dayIndex].exercises.length;
      if (toIndex < 0 || toIndex >= exerciseCount) return;

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);

      setPlan((prev) => {
        if (!prev) return prev;
        const days = [...prev.days];
        const dayCopy = {
          ...days[dayIndex],
          exercises: [...days[dayIndex].exercises],
        };
        [dayCopy.exercises[fromIndex], dayCopy.exercises[toIndex]] = [
          dayCopy.exercises[toIndex],
          dayCopy.exercises[fromIndex],
        ];
        days[dayIndex] = dayCopy;
        return { ...prev, days };
      });

      setProgress((prev) => {
        const next = [...prev];
        [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
        return next;
      });

      setLastWeekProgress((prev) => {
        const next = [...prev];
        [next[fromIndex], next[toIndex]] = [next[toIndex], next[fromIndex]];
        return next;
      });

      setCurrentExerciseIndex((prev) => {
        if (prev === fromIndex) return toIndex;
        if (prev === toIndex) return fromIndex;
        return prev;
      });

      scheduleActiveWorkoutAutosave();
      requestAnimationFrame(() => scrollToExercise(toIndex));
      consumeFirstUseHint("exercise-reorder").then((isFirstUse) => {
        if (isFirstUse) toast.show(t("activeWorkout.exerciseReorderedFirstUse"));
      });
    },
    [plan, route.params.dayIndex, scheduleActiveWorkoutAutosave, scrollToExercise, t],
  );

  const handleRemoveSet = useCallback(
    (exerciseIndex: number, setIndex: number) => {
      const dayIndex = route.params.dayIndex;
      if (!plan || plan.days[dayIndex].exercises[exerciseIndex].sets <= 1) return;

      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);

      setPlan((prev) => {
        if (!prev) return prev;
        const days = [...prev.days];
        const dayCopy = {
          ...days[dayIndex],
          exercises: days[dayIndex].exercises.map((ex, i) =>
            i === exerciseIndex ? { ...ex, sets: ex.sets - 1 } : ex,
          ),
        };
        days[dayIndex] = dayCopy;
        return { ...prev, days };
      });

      setProgress((prev) => {
        const updated = [...prev];
        updated[exerciseIndex] = {
          ...updated[exerciseIndex],
          sets: updated[exerciseIndex].sets.filter((_, i) => i !== setIndex),
        };
        return updated;
      });

      setCurrentSetIndex((prev) =>
        exerciseIndex === currentExerciseIndex && prev >= setIndex && prev > 0
          ? prev - 1
          : prev,
      );

      scheduleActiveWorkoutAutosave();
    },
    [plan, route.params.dayIndex, currentExerciseIndex, scheduleActiveWorkoutAutosave],
  );

  const buildExerciseFromCatalog = useCallback(
    (item: PickerExercise, keepSetsFrom?: Exercise): Exercise => {
      const target = defaultTargetFor(item.name, measureOverrides, item.measure);
      return {
        id: `${item.id}-${Date.now()}`,
        name: item.name,
        muscleGroup: item.muscle_group,
        equipment: item.equipment,
        sets: keepSetsFrom?.sets ?? target.sets,
        reps: keepSetsFrom?.reps ?? target.reps,
      };
    },
    [measureOverrides],
  );

  const buildEmptyProgressSets = (count: number): SetData[] =>
    Array.from({ length: count }, () => ({
      weight: "",
      reps: "",
      rating: null,
      completed: false,
    }));

  const handleSwapExercise = useCallback(
    (exerciseIndex: number, item: PickerExercise) => {
      const dayIndex = route.params.dayIndex;
      if (!plan) return;
      const previous = plan.days[dayIndex].exercises[exerciseIndex];
      const newExercise = buildExerciseFromCatalog(item, previous);

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      setPlan((prev) => {
        if (!prev) return prev;
        const days = [...prev.days];
        const dayCopy = {
          ...days[dayIndex],
          exercises: days[dayIndex].exercises.map((ex, i) =>
            i === exerciseIndex ? newExercise : ex,
          ),
        };
        days[dayIndex] = dayCopy;
        return { ...prev, days };
      });

      setProgress((prev) => {
        const updated = [...prev];
        updated[exerciseIndex] = {
          exerciseId: newExercise.id,
          sets: buildEmptyProgressSets(newExercise.sets),
        };
        return updated;
      });

      consumeFirstUseHint("exercise-swap").then((isFirstUse) => {
        toast.show(
          t(
            isFirstUse
              ? "activeWorkout.exerciseSwappedFirstUse"
              : "activeWorkout.exerciseSwapped",
            { name: localizeName(newExercise.name) },
          ),
        );
      });
      scheduleActiveWorkoutAutosave();
    },
    [plan, route.params.dayIndex, buildExerciseFromCatalog, scheduleActiveWorkoutAutosave, t, localizeName],
  );

  const handleAddExercise = useCallback(
    (item: PickerExercise) => {
      const dayIndex = route.params.dayIndex;
      if (!plan) return;
      const newExercise = buildExerciseFromCatalog(item);

      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);

      setPlan((prev) => {
        if (!prev) return prev;
        const days = [...prev.days];
        const dayCopy = {
          ...days[dayIndex],
          exercises: [...days[dayIndex].exercises, newExercise],
        };
        days[dayIndex] = dayCopy;
        return { ...prev, days };
      });

      setProgress((prev) => [
        ...prev,
        {
          exerciseId: newExercise.id,
          sets: buildEmptyProgressSets(newExercise.sets),
        },
      ]);

      toast.show(t("activeWorkout.exerciseAdded", { name: newExercise.name }));
      scheduleActiveWorkoutAutosave();
    },
    [plan, route.params.dayIndex, buildExerciseFromCatalog, scheduleActiveWorkoutAutosave, t],
  );

  const [pickerVisible, setPickerVisible] = useState(false);
  const [swapTargetIndex, setSwapTargetIndex] = useState<number | null>(null);
  // Muscle group of the exercise being swapped, so the picker can pre-filter to
  // sensible alternatives (e.g. swap a row → other back exercises in one tap).
  const [swapMuscleGroup, setSwapMuscleGroup] = useState<string | undefined>(undefined);

  const openSwapPicker = useCallback((exerciseIndex: number, muscleGroup?: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSwapTargetIndex(exerciseIndex);
    setSwapMuscleGroup(muscleGroup);
    setPickerVisible(true);
  }, []);

  const openAddPicker = useCallback(() => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSwapTargetIndex(null);
    setPickerVisible(true);
  }, []);

  const handlePickerSelect = useCallback(
    (item: PickerExercise) => {
      // Just created with "seconds": the set rows must know before they render.
      if (item.measure) void setMeasure(item.name, item.measure);
      if (swapTargetIndex !== null) {
        handleSwapExercise(swapTargetIndex, item);
      } else {
        handleAddExercise(item);
      }
    },
    [swapTargetIndex, handleSwapExercise, handleAddExercise, setMeasure],
  );

  /** The exercise's own menu: swap, variant, measure, move. */
  const openExerciseMenu = (exIdx: number, isHold: boolean) => {
    const exercises = plan?.days[route.params.dayIndex]?.exercises ?? [];
    const exercise = exercises[exIdx];
    if (!exercise) return;
    Haptics.selectionAsync();
    const options = [
      {
        label: t("activeWorkout.exerciseMenu.swap"),
        onPress: () => openSwapPicker(exIdx, exercise.muscleGroup),
      },
      {
        label: t("activeWorkout.exerciseMenu.variant"),
        onPress: () => setVariantIndex(exIdx),
      },
      {
        // Reps with weight or a hold in seconds — the name only guesses.
        label: t(isHold ? "activeWorkout.measure.toWeight" : "activeWorkout.measure.toTime"),
        onPress: () => void setMeasure(exercise.name, isHold ? "weight" : "time"),
      },
      ...(exIdx > 0
        ? [{ label: t("activeWorkout.moveExerciseUp"), onPress: () => moveExerciseInWorkout(exIdx, -1) }]
        : []),
      ...(exIdx < exercises.length - 1
        ? [{ label: t("activeWorkout.moveExerciseDown"), onPress: () => moveExerciseInWorkout(exIdx, 1) }]
        : []),
    ];
    showActionSheet({
      title: localizeName(exercise.name),
      options,
      cancelLabel: t("common.cancel"),
    });
  };

  /** Header chip: the pause after a set of the current exercise, or off. */
  const openRestPicker = () => {
    Haptics.selectionAsync();
    const exercise = plan?.days[route.params.dayIndex]?.exercises[currentExerciseIndex];
    const pick = (seconds: number) => {
      if (exercise) {
        setRestOverrides((prev) => ({ ...prev, [exercise.id]: seconds }));
        void saveRestForExercise(exercise.name, seconds);
      }
      if (!restTimerEnabled) void persistRestTimerPreference(true);
    };
    showActionSheet({
      title: t("activeWorkout.restPickerTitle"),
      message: exercise ? localizeName(exercise.name) : undefined,
      options: [
        ...REST_CHOICES.map((seconds) => ({
          label: formatClock(seconds),
          onPress: () => pick(seconds),
        })),
        {
          label: t("activeWorkout.restPickerOff"),
          destructive: true,
          onPress: () => void persistRestTimerPreference(false),
        },
      ],
      cancelLabel: t("common.cancel"),
    });
  };

  const persistRestTimerPreference = async (value: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRestTimerEnabled(value);
    if (!value) {
      cancelRestNotification();
      setShowRestTimer(false);
    }
    const updated = mergeRestTimerPreference(preferencesSnapshot, value);
    setPreferencesSnapshot(updated);
    await setUserPreferences(updated);
    toast.show(
      value ? t("activeWorkout.timerOn") : t("activeWorkout.timerOff"),
      "info",
      1500,
    );
  };

  const handleSetComplete = (
    exerciseIndex: number,
    setIndex: number,
    payload: {
      rating: SetRating;
      reps: number;
      targetMet: boolean;
      logged: { weight: string; reps: string };
    },
  ) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    if (!plan) return;
    void trackOnce("first_set_logged");
    const day = plan.days[route.params.dayIndex];
    const exercise = day.exercises[exerciseIndex];
    const exerciseProgress = progress[exerciseIndex];
    // `progress` in this closure predates the row's commit of what it showed.
    const completedSet = { ...exerciseProgress.sets[setIndex], ...payload.logged };

    // 80 kg on set 1 → set 2 starts at 80 kg, not at last week's number.
    const carry = carryOverToNextSet(
      completedSet,
      exerciseProgress.sets[setIndex + 1],
      isBodyweightExercise(exercise),
    );
    if (carry) handleUpdateSet(exerciseIndex, setIndex + 1, carry);
    const progression = getProgressionForExercise(exerciseIndex);
    const coachLabel = progression?.contextKey
      ? t(
          `activeWorkout.coach.progression.${progression.contextKey}`,
          kgParams(progression.contextParams),
        )
      : null;

    setCurrentExerciseIndex(exerciseIndex);
    setCurrentSetIndex(setIndex);

    const weight = parseFloat(completedSet.weight) || 0;
    const reps = parseInt(completedSet.reps) || 0;
    if (weight > 0 && reps > 0 && completedSet.setType !== "warmup") {
      checkForPR(exercise.name, weight, reps);
    }

    const moreSetsInExercise = setIndex < exercise.sets - 1;
    if (payload.rating === "green") {
      const key = exercise.name.trim().toLowerCase();
      void clearConservativeModeForExercise(exercise.name);
      setCoachStateByExercise((prev) => ({
        ...prev,
        [key]: { conservativeCyclesRemaining: 0, overrideStreak: 0 },
      }));
    }
    if (
      moreSetsInExercise &&
      payload.rating === "green" &&
      payload.targetMet &&
      progression?.confidence === "increase"
    ) {
      setNextSetCoachMessage(
        t("activeWorkout.coach.nextSetPlusWeight", { kg: formatKg(WEIGHT_SLIDER_STEP_KG) }),
      );
    } else if (coachLabel) {
      setNextSetCoachMessage(coachLabel);
    }

    if (circuitMode) {
      // Round-robin across exercises instead of finishing each one in full
      // first. Patch the just-finished set into a local copy before asking
      // "what's next" — the real setProgress(completed: true) update from the
      // row's onUpdate call may not have landed in this closure's `progress`
      // snapshot yet, and the rotation can wrap back onto this very exercise.
      const patched = day.exercises.map((_, i) => ({
        completedSets: progress[i].sets.map((s, j) =>
          (i === exerciseIndex && j === setIndex) || progress[i].closed ? true : s.completed,
        ),
      }));
      const next = findNextCircuitTarget(patched, exerciseIndex);
      if (next) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        startRest(restFor(exercise));
        setCurrentExerciseIndex(next.exerciseIndex);
        setCurrentSetIndex(next.setIndex);
        if (next.exerciseIndex !== exerciseIndex) {
          requestAnimationFrame(() => scrollToExercise(next.exerciseIndex));
        }
      }
      return;
    }

    // Superset: one set of each member in turn, the pause after the round.
    const members = supersetMembers(day.exercises, exerciseIndex);
    if (members) {
      const completed = day.exercises.map((_, i) =>
        progress[i].sets.map((s, j) =>
          (i === exerciseIndex && j === setIndex) || progress[i].closed ? true : s.completed,
        ),
      );
      const step = nextSupersetStep(members, completed, exerciseIndex);
      if (step.target) {
        if (step.rest) startRest(restFor(exercise));
        setCurrentExerciseIndex(step.target.exerciseIndex);
        setCurrentSetIndex(step.target.setIndex);
        if (step.target.exerciseIndex !== exerciseIndex) {
          requestAnimationFrame(() => scrollToExercise(step.target!.exerciseIndex));
        }
        return;
      }
      const next = nextOpenExercise(progress, Math.max(...members));
      if (!next) return;
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCurrentExerciseIndex(next.exerciseIndex);
      setCurrentSetIndex(next.setIndex);
      requestAnimationFrame(() => scrollToExercise(next.exerciseIndex));
      return;
    }

    if (setIndex < exercise.sets - 1) {
      startRest(restFor(exercise));
      setCurrentSetIndex(setIndex + 1);
    } else {
      const next = nextOpenExercise(progress, exerciseIndex);
      if (!next) return;
      Haptics.notificationAsync(
        Haptics.NotificationFeedbackType.Success
      );
      setCurrentExerciseIndex(next.exerciseIndex);
      setCurrentSetIndex(next.setIndex);
      requestAnimationFrame(() => scrollToExercise(next.exerciseIndex));
    }
  };

  /**
   * Swipe right on an open set that isn't the one you're on → log it with the
   * set before (or last time's). For catching up on sets done without the
   * phone; unlike the check it doesn't move you or start a rest.
   */
  const handleReplicateSet = (exerciseIndex: number, setIndex: number) => {
    const ep = progress[exerciseIndex];
    if (!plan || !ep) return;
    const lastSets = lastWeekProgress.find((l) => l.exerciseId === ep.exerciseId)?.sets;
    const source = replicateSource(ep.sets, setIndex, lastSets);
    if (!source) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      return;
    }
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    handleUpdateSet(exerciseIndex, setIndex, { ...source, rating: "yellow", completed: true });
    const exercise = plan.days[route.params.dayIndex].exercises[exerciseIndex];
    const weight = parseFloat(source.weight.replace(",", ".")) || 0;
    const reps = parseInt(source.reps) || 0;
    if (weight > 0 && reps > 0 && ep.sets[setIndex].setType !== "warmup") {
      checkForPR(exercise.name, weight, reps);
    }
  };

  /** "+ Satz": one more set at the load of the last one. */
  const handleAddSet = (exerciseIndex: number) => {
    if (!plan) return;
    const dayIndex = route.params.dayIndex;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const sets = progress[exerciseIndex]?.sets ?? [];
    const newSetIndex = sets.length;
    setPlan((prev) => {
      if (!prev) return prev;
      const days = [...prev.days];
      days[dayIndex] = {
        ...days[dayIndex],
        exercises: days[dayIndex].exercises.map((ex, i) =>
          i === exerciseIndex ? { ...ex, sets: ex.sets + 1 } : ex,
        ),
      };
      return { ...prev, days };
    });
    setProgress((prev) => {
      const updated = [...prev];
      const ep = updated[exerciseIndex];
      updated[exerciseIndex] = { ...ep, sets: [...ep.sets, appendedSet(ep.sets)] };
      return updated;
    });
    // Everything before it is done → the new set is the one to do now.
    if (sets.every((s) => s.completed)) activateSet(exerciseIndex, newSetIndex);
    scheduleActiveWorkoutAutosave();
  };

  /**
   * Swipe → "Fertig": the exercise is done even with sets left over (or
   * skipped outright, when none were done). The leftovers stay in state so
   * "Wieder öffnen" can bring them back.
   */
  const handleCloseExercise = (exerciseIndex: number) => {
    const ep = progress[exerciseIndex];
    if (!plan || !ep || isExerciseDone(ep)) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    const updated = progress.map((p, i) => (i === exerciseIndex ? { ...p, closed: true } : p));
    setProgress(updated);
    if (exerciseIndex === currentExerciseIndex) {
      const next = nextOpenExercise(updated, exerciseIndex) ?? nextOpenExercise(updated, -1);
      if (next) {
        setCurrentExerciseIndex(next.exerciseIndex);
        setCurrentSetIndex(next.setIndex);
        requestAnimationFrame(() => scrollToExercise(next.exerciseIndex));
      }
    }
    scheduleActiveWorkoutAutosave();
  };

  const handleReopenExercise = (exerciseIndex: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const ep = progress[exerciseIndex];
    setProgress((prev) =>
      prev.map((p, i) => (i === exerciseIndex ? { ...p, closed: false } : p)),
    );
    const firstOpen = ep?.sets.findIndex((s) => !s.completed) ?? -1;
    if (firstOpen >= 0) activateSet(exerciseIndex, firstOpen);
    scheduleActiveWorkoutAutosave();
  };

  // Mirror the workout onto the lock screen / Dynamic Island. Re-sent on every
  // set, exercise and rest change; the countdown itself runs natively, so it
  // keeps ticking while the phone is locked and JS is suspended.
  useEffect(() => {
    if (!plan || progress.length === 0 || showSummary) return;
    const day = plan.days[route.params.dayIndex];
    const exercise = day?.exercises[currentExerciseIndex];
    const exProgress = progress[currentExerciseIndex];
    if (!exercise || !exProgress) return;

    const working = progress.flatMap((ep) => liveSets(ep).filter((s) => s.setType !== "warmup"));
    const done = working.filter((s) => s.completed).length;
    const set = exProgress.sets[currentSetIndex];
    const setLabel = t("activeWorkout.liveActivity.set", {
      number: currentSetIndex + 1,
      total: exProgress.sets.length,
    });
    const weight = parseFloat(set?.weight ?? "") || 0;
    const reps = set?.reps || exercise.reps;
    // A bare "30" on the lock screen doesn't say whether it's reps or seconds.
    const unit = t(
      isTimedExercise(exercise.name, exercise.reps, measureOverrides)
        ? "activeWorkout.liveActivity.seconds"
        : "activeWorkout.liveActivity.reps",
    );
    const withUnit = /[a-zäöü]/i.test(reps) ? reps : `${reps} ${unit}`; // "30-45 Sek." already has one
    const target = weight > 0 ? `${formatKg(weight)} kg × ${reps}` : withUnit;
    const allDone = done === working.length && working.length > 0;
    const resting = showRestTimer && timerEndTimeRef.current !== null;

    void syncWorkoutActivity({
      title: allDone ? translateDayName(t, day.dayName) : localizeName(exercise.name),
      subtitle: allDone
        ? t("activeWorkout.liveActivity.allDone")
        : resting
          ? t("activeWorkout.liveActivity.restThen", { set: setLabel, target })
          : `${setLabel} · ${target}`,
      restEndsAt: resting ? timerEndTimeRef.current : null,
      progress: working.length > 0 ? done / working.length : 0,
    });
    // restTimeLeft is in the deps so ±15s (which moves the end time) re-syncs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, progress, currentExerciseIndex, currentSetIndex, showRestTimer, restTimeLeft, showSummary]);

  const handleSkipRest = () => {
    cancelRestNotification();
    setShowRestTimer(false);
    setRestTimeLeft(restDuration);
  };

  /** ±15s mid-rest — extend for a heavy set, cut it short when you're ready. */
  const handleAdjustRest = (delta: number) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setRestTimeLeft((prev) => {
      const next = Math.max(5, prev + delta);
      // Keep the background notification in sync with the new end time.
      void scheduleRestNotification(next);
      return next;
    });
  };

  const handleFinishWorkout = async () => {
    if (!plan) return;

    const totalSets = progress.reduce(
      (acc, ex) => acc + liveSets(ex).length,
      0
    );
    const completedSets = progress.reduce(
      (acc, ex) => acc + ex.sets.filter((s) => s.completed).length,
      0
    );

    if (completedSets < totalSets) {
      const shouldFinish = await confirmAlert(
        t("activeWorkout.incompleteTitle"),
        t("activeWorkout.incompleteMessage", {
          completed: completedSets,
          total: totalSets,
        }),
        {
          confirmText: t("activeWorkout.finish"),
          cancelText: t("activeWorkout.keepGoing"),
        },
      );
      if (shouldFinish) {
        saveAndShowSummary();
      }
    } else {
      saveAndShowSummary();
    }
  };

  const saveAndShowSummary = async () => {
    if (!plan || isSavingRef.current) return;
    isSavingRef.current = true;

    // Cancel any pending rest notification so it doesn't fire after the
    // workout is complete.
    cancelRestNotification();

    // Close all native Modals before showing the summary overlay.
    // Any native Modal still mounted when navigation.reset() fires will
    // leave UIKit in a bad state and produce a black screen on iOS.
    setShowRestTimer(false);
    setCurrentPR(null);
    setShowExerciseDetail(false);

    const day = plan.days[route.params.dayIndex];
    const enrichedProgress = progress.map((full) => {
      // Closed early: history keeps what was done, not the sets skipped.
      const ep = full.closed ? { ...full, sets: full.sets.filter((s) => s.completed) } : full;
      const suggested =
        sessionSuggestionsRef.current[ep.exerciseId] ??
        exerciseProgressionSuggestion?.suggestedWeightKg ??
        0;
      if (suggested <= 0) return ep;
      return {
        ...ep,
        coachMeta: buildExerciseCoachMeta(ep.sets, suggested),
      };
    });

    const session: WorkoutSession = {
      id: Date.now().toString(),
      planId: plan.id,
      planName: plan.name,
      dayName: day.dayName,
      completedAt: new Date().toISOString(),
      exercises: day.exercises,
      exerciseProgress: enrichedProgress,
      duration: elapsedTime,
    };

    try {
      await addWorkoutSession(session);
      trackWorkoutCompleted(session);
      // A skipped exercise wasn't lifted light — it wasn't lifted. Keep it
      // out of the progression bookkeeping.
      const skippedIds = new Set(
        enrichedProgress.filter((ep) => ep.closed && ep.sets.length === 0).map((ep) => ep.exerciseId),
      );
      await recordSessionCoachOutcomes(
        day.exercises.filter((e) => !skippedIds.has(e.id)).map((e) => ({ id: e.id, name: e.name })),
        enrichedProgress,
        sessionSuggestionsRef.current,
      );
    } catch (error) {
      console.error("Failed to save workout locally:", error);
      Alert.alert(
        t("activeWorkout.saveErrorTitle"),
        t("activeWorkout.saveErrorMessage"),
        [{ text: t("common.ok") }],
      );
    }

    void clearActiveWorkoutDraft().catch(() => {});
    void scheduleSessionSync(session).catch(() => {});
    // A logged mobility session cancels today's "noch nicht gedehnt" reminder.
    void syncMobilityReminders();

    // Habits the plan doesn't reflect yet (always skipping an exercise, always
    // a set short) — asked on the summary, never changed silently. Compared
    // against the stored plan: `plan` here carries this session's swaps.
    try {
      const [storedPlans, answered] = await Promise.all([
        getWorkoutPlans(),
        loadAnsweredDeviations(),
      ]);
      const stored = storedPlans.find((p) => p.id === plan.id);
      const storedDayIndex = stored?.days.findIndex((d) => d.dayName === day.dayName) ?? -1;
      if (stored && storedDayIndex >= 0) {
        setPlanDeviations(
          detectPlanDeviations(stored, storedDayIndex, [session, ...allHistory], answered).slice(0, 3),
        );
      }
    } catch {
      // optional extra — the summary shows without it
    }

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    setShowSummary(true);
  };

  /** Yes → write the habit into the stored plan; either way, never ask again. */
  const answerPlanDeviation = async (deviation: PlanDeviation, accept: boolean) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setPlanDeviations((prev) => prev.filter((d) => d.key !== deviation.key));
    void rememberAnsweredDeviation(deviation.key);
    if (!accept || !plan) return;
    try {
      const dayName = plan.days[route.params.dayIndex].dayName;
      const stored = (await getWorkoutPlans()).find((p) => p.id === plan.id);
      const storedDayIndex = stored?.days.findIndex((d) => d.dayName === dayName) ?? -1;
      if (!stored || storedDayIndex < 0) return;
      await saveWorkoutPlan(applyPlanDeviation(stored, storedDayIndex, deviation));
      scheduleDataSync();
      toast.show(t("activeWorkout.planHabit.applied"), "success", 2000);
    } catch {
      toast.error(t("activeWorkout.planHabit.failed"));
    }
  };

  const calculateTotalVolume = () => {
    // Round the total — half-kg weights (e.g. 22.5 × 8) otherwise surface as
    // "2,812.5 kg" in the summary, which reads like a glitch.
    const raw = progress.reduce((total, ep) => {
      return (
        total +
        ep.sets
          .filter((s) => s.completed && s.setType !== "warmup")
          .reduce((setTotal, s) => {
            const weight = parseFloat(s.weight) || 0;
            const reps = parseInt(s.reps) || 0;
            return setTotal + weight * reps;
          }, 0)
      );
    }, 0);
    return Math.round(raw);
  };

  if (!plan || progress.length === 0) {
    return (
      <ThemedView style={styles.loadingContainer}>
        <ThemedText>{t("common.loading")}</ThemedText>
      </ThemedView>
    );
  }

  const day = plan.days[route.params.dayIndex];
  const detailExercise = day.exercises[detailExerciseIndex] ?? day.exercises[0];
  const daySupersetLabels = supersetLabels(day.exercises);

  // Warm-up sets don't count toward the working-set progress ("1/23").
  const totalSets = progress.reduce(
    (acc, ex) => acc + liveSets(ex).filter((s) => s.setType !== "warmup").length,
    0
  );
  const completedSets = progress.reduce(
    (acc, ex) =>
      acc + ex.sets.filter((s) => s.completed && s.setType !== "warmup").length,
    0
  );
  const warmupOpen = warmupExpanded ?? completedSets === 0;
  const progressPercent =
    totalSets > 0 ? (completedSets / totalSets) * 100 : 0;

  const workoutComplete = progress.every(isExerciseDone);
  const currentEp = progress[currentExerciseIndex];
  const activeSet = currentEp && !currentEp.closed ? currentEp.sets[currentSetIndex] : undefined;
  const activeSetOpen = !!activeSet && !activeSet.completed;

  return (
    <ThemedView style={styles.container}>
      <ScreenGradient />
      <WorkoutWebStyles />
      {/* This screen presents as a native fullScreenModal, a separate iOS
          view-controller layer above the app root — the root-mounted
          NativeToastHost (AppNative.tsx) is composited underneath it and
          never visible here. Mount a second instance inside this screen's
          own tree so toasts (exercise swap, reorder, etc.) render on top of
          it. Both subscribe to the same toast bus, so this is safe even
          though two hosts briefly co-exist while a toast is active. */}
      <NativeToastHost />
      <PRToast
        pr={currentPR}
        onClose={closePRToast}
        onShare={() => {
          if (!currentPR) return;
          setSharePR({
            ...currentPR,
            date: new Date().toISOString(),
            estimated1RM: estimate1RM(currentPR.weight, currentPR.reps),
          });
          setCurrentPR(null);
        }}
      />
      <ShareRecordSheet record={sharePR} onClose={() => setSharePR(null)} />
      <ExerciseVariantSheet
        visible={variantIndex !== null}
        exerciseName={variantIndex !== null ? localizeName(day.exercises[variantIndex]?.name ?? "") : ""}
        variant={variantIndex !== null ? progress[variantIndex]?.variant : undefined}
        onClose={() => setVariantIndex(null)}
        onSave={(variant) => {
          const idx = variantIndex;
          if (idx === null) return;
          setProgress((prev) =>
            prev.map((p, i) => (i === idx ? { ...p, variant: hasVariant(variant) ? variant : undefined } : p)),
          );
        }}
      />
      <ExerciseDetailModal
        visible={showExerciseDetail}
        exerciseName={detailExercise.name}
        muscleGroup={detailExercise.muscleGroup}
        onClose={() => setShowExerciseDetail(false)}
      />
      <ExercisePickerModal
        visible={pickerVisible}
        title={
          swapTargetIndex !== null
            ? t("activeWorkout.swapExerciseTitle")
            : t("activeWorkout.addExerciseTitle")
        }
        initialMuscleGroup={swapTargetIndex !== null ? swapMuscleGroup : undefined}
        excludeNames={
          new Set(
            (plan?.days[route.params.dayIndex]?.exercises ?? []).map((e) => e.name),
          )
        }
        onClose={() => {
          setPickerVisible(false);
          setSwapTargetIndex(null);
        }}
        onSelect={handlePickerSelect}
      />
      <WorkoutSummary
        visible={showSummary}
        exercises={
          showSummary
            ? day.exercises.flatMap((exercise, exIdx): SummaryExerciseRow[] => {
                const ep = progress[exIdx];
                const done = ep?.sets.filter((s) => s.completed && s.setType !== "warmup") ?? [];
                if (!ep || done.length === 0) return [];
                const isHold = isTimedExercise(exercise.name, exercise.reps, measureOverrides);
                const repsOnly = isHold || isBodyweightExercise(exercise);
                const fmt = (s: SetData) =>
                  isHold
                    ? `${s.reps} s`
                    : repsOnly
                      ? t("activeWorkout.topSet.reps", { count: parseInt(s.reps) || 0 })
                      : `${formatKg(s.weight)} kg × ${s.reps}`;
                const best = topSet(done, repsOnly);
                const lastEx = lastWeekProgress.find((l) => l.exerciseId === ep.exerciseId);
                const lastBest = lastEx ? topSet(lastEx.sets, repsOnly) : null;
                return [
                  {
                    name: localizeName(exercise.name),
                    sets: done.length,
                    best: best ? fmt(best) : "—",
                    last: lastBest ? fmt(lastBest) : null,
                    improved: !!(best && lastBest && beatsTopSet(best, lastBest, repsOnly)),
                  },
                ];
              })
            : []
        }
        duration={elapsedTime}
        totalSets={totalSets}
        completedSets={completedSets}
        totalVolume={calculateTotalVolume()}
        prs={prsThisSession}
        deviations={planDeviations}
        onAnswerDeviation={answerPlanDeviation}
        workoutName={
          plan?.days[route.params.dayIndex]?.dayName
            ? translateDayName(t, plan.days[route.params.dayIndex].dayName)
            : t("activeWorkout.genericWorkoutName")
        }
        onClose={() => {
          if (navFiredRef.current) return;
          navFiredRef.current = true;
          navigation.reset({ index: 0, routes: [{ name: "Main" }] });
        }}
      />

      <View style={styles.mainContainer} pointerEvents="box-none">
        <View
          pointerEvents="box-none"
          style={[
            styles.header,
            {
              paddingTop: workoutHeaderPaddingTop,
              marginTop: HEADER_SAFE_MARGIN_TOP,
              paddingBottom: Spacing.md,
            },
          ]}
        >
          <View style={styles.headerTop} pointerEvents="box-none">
            {/* Minimise, not cancel: the session keeps running (it is autosaved
                and resumable from the plan list), and an X read as "discard". */}
            <Pressable
              onPress={() => navigation.goBack()}
              style={styles.backButton}
              testID="button-back"
              accessibilityRole="button"
              accessibilityLabel={t("activeWorkout.minimize")}
            >
              <Feather name="chevron-down" size={26} color={theme.text} />
            </Pressable>
            <View style={styles.headerInfo}>
              <ThemedText
                style={styles.dayTitle}
                numberOfLines={1}
                adjustsFontSizeToFit
                minimumFontScale={0.85}
              >
                {translateDayName(t, day.dayName)}
              </ThemedText>
              {/* The workout's clocks and its two settings in one line, all
                  in view: session time, the pause after a set, circuit order.
                  They used to hide behind "…" or fill a row of their own. */}
              <View style={styles.headerChips}>
                <View style={styles.timerBadge}>
                  <Feather name="clock" size={12} color={theme.textSecondary} />
                  <ThemedText style={[styles.timerBadgeText, { color: theme.text }]}>
                    {formatClock(elapsedTime)}
                  </ThemedText>
                </View>
                <Pressable
                  onPress={openRestPicker}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.headerChip,
                    { borderColor: theme.controlOutline },
                    pressed && { opacity: 0.7 },
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={t("activeWorkout.restChipA11y")}
                  testID="button-rest-chip"
                >
                  <Feather name="watch" size={12} color={theme.text} />
                  <ThemedText style={[styles.headerChipText, { color: theme.text }]}>
                    {restTimerEnabled
                      ? t("activeWorkout.restChip", { time: formatClock(restFor(day.exercises[currentExerciseIndex])) })
                      : t("activeWorkout.restChipOff")}
                  </ThemedText>
                </Pressable>
                <Pressable
                  onPress={() => {
                    Haptics.selectionAsync();
                    const on = !circuitMode;
                    setCircuitMode(on);
                    // Explain the mode at the moment it's tried.
                    toast.info(t(on ? "activeWorkout.circuitOnHint" : "activeWorkout.circuitOffHint"));
                  }}
                  hitSlop={8}
                  style={({ pressed }) => [
                    styles.headerChip,
                    circuitMode
                      ? { backgroundColor: theme.chalk, borderColor: theme.chalk }
                      : { borderColor: theme.controlOutline },
                    pressed && { opacity: 0.7 },
                  ]}
                  accessibilityRole="switch"
                  accessibilityLabel={t("activeWorkout.circuitMode")}
                  accessibilityHint={t("activeWorkout.circuitModeHint")}
                  accessibilityState={{ checked: circuitMode }}
                  testID="switch-circuit-mode"
                >
                  <Feather name="refresh-cw" size={12} color={circuitMode ? theme.onChalk : theme.text} />
                  <ThemedText style={[styles.headerChipText, { color: circuitMode ? theme.onChalk : theme.text }]}>
                    {t("activeWorkout.circuitChip")}
                  </ThemedText>
                </Pressable>
              </View>
            </View>
            {/* Finish lives top-right, where iOS lifting apps put it: the
                bottom bar is for the next set, not for leaving. */}
            <Pressable
              onPress={handleFinishWorkout}
              hitSlop={8}
              style={({ pressed }) => [styles.headerFinish, pressed && { opacity: 0.7 }]}
              testID="button-header-finish"
              accessibilityRole="button"
              accessibilityLabel={t(workoutComplete ? "activeWorkout.finishWorkout" : "activeWorkout.finishEarly")}
            >
              <ThemedText style={[styles.headerFinishText, { color: workoutComplete ? theme.chalk : theme.textSecondary }]}>
                {t("activeWorkout.finish")}
              </ThemedText>
            </Pressable>
          </View>


          <View style={styles.progressBarContainer}>
            <View
              style={[
                styles.progressBarBg,
                { backgroundColor: theme.border },
              ]}
            >
              <Animated.View
                entering={FadeIn.duration(300)}
                style={[
                  styles.progressBarFill,
                  { width: `${progressPercent}%` },
                ]}
              >
                <View
                  style={[styles.progressGradient, { backgroundColor: theme.chalk }]}
                />
              </Animated.View>
            </View>
          </View>

          <ScrollView
            horizontal
            nativeID="fitplan-chip-bar"
            showsHorizontalScrollIndicator={false}
            style={styles.exerciseChipBar}
            contentContainerStyle={styles.exerciseChipBarContent}
            keyboardShouldPersistTaps="handled"
          >
            {day.exercises.map((exercise, exIdx) => {
              const ep = progress[exIdx];
              const completedCount =
                ep?.sets.filter((s) => s.completed).length ?? 0;
              const totalCount = ep?.sets.length ?? exercise.sets;
              // A closed exercise reads "2/3" but tinted done — finished early.
              const isDone = ep ? isExerciseDone(ep) : false;
              const isCurrent = exIdx === currentExerciseIndex;
              const localizedName = localizeName(exercise.name);
              // The full name — wrapping to two lines, not cut at 13 letters.
              const shortName = localizedName;

              const ink = isCurrent ? theme.onChalk : isDone ? theme.textSecondary : theme.text;

              // One chalk pill marks "you are here"; the rest stay unboxed so
              // the bar reads as a path, not a row of identical cards.
              return (
                <Pressable
                  key={exercise.id}
                  onPress={() => jumpToExercise(exIdx)}
                  style={[
                    styles.exerciseChip,
                    isCurrent && { backgroundColor: theme.chalk },
                  ]}
                  testID={`chip-exercise-${exIdx}`}
                  accessibilityRole="button"
                  accessibilityLabel={t("activeWorkout.exerciseChipLabel", {
                    name: exercise.name,
                    completed: completedCount,
                    total: totalCount,
                  })}
                  accessibilityState={{ selected: isCurrent }}
                >
                  {isDone ? (
                    <Feather name="check" size={13} color={ink} />
                  ) : (
                    <ThemedText style={[styles.exerciseChipNumber, { color: isCurrent ? theme.onChalk : theme.textSecondary }]}>
                      {exIdx + 1}
                    </ThemedText>
                  )}
                  <ThemedText
                    style={[styles.exerciseChipLabel, { color: ink }]}
                    numberOfLines={1}
                  >
                    {shortName}
                  </ThemedText>
                  {completedCount > 0 && !isDone ? (
                    <ThemedText style={[styles.exerciseChipMeta, { color: isCurrent ? theme.onChalk : theme.textSecondary }]}>
                      {completedCount}/{totalCount}
                    </ThemedText>
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <KeyboardAwareScrollViewCompat
          ref={scrollRef}
          style={styles.scrollContent}
          contentContainerStyle={styles.scrollContentContainer}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >

          {day.warmup ? (
            // Open until the first set is done, then one quiet line.
            <Pressable
              onPress={() => setWarmupExpanded(!warmupOpen)}
              style={[styles.warmupCard, { borderLeftColor: theme.border }]}
              testID="card-warmup"
              accessibilityRole="button"
              accessibilityState={{ expanded: warmupOpen }}
            >
              <View style={styles.warmupHeader}>
                <Feather name="sunrise" size={13} color={theme.textSecondary} />
                <ThemedText style={[styles.warmupTitle, { color: theme.textSecondary }]}>
                  {t("activeWorkout.warmup")}
                </ThemedText>
                <Feather
                  name={warmupOpen ? "chevron-up" : "chevron-down"}
                  size={14}
                  color={theme.textSecondary}
                />
              </View>
              <ThemedText
                style={[styles.warmupText, { color: theme.textSecondary }]}
                numberOfLines={warmupOpen ? undefined : 1}
              >
                {day.warmup}
              </ThemedText>
            </Pressable>
          ) : null}

          {day.exercises.map((exercise, exIdx) => {
            const ep = progress[exIdx];
            if (!ep) return null;
            const supersetLabel = daySupersetLabels[exIdx];
            const lastWeekExercise = lastWeekProgress.find(
              (lep) => lep.exerciseId === ep.exerciseId,
            );
            const progression = getProgressionForExercise(exIdx);
            // "Log with weight" chosen explicitly means a kg field, even for a
            // move the catalogue files as bodyweight (weighted hyperextension).
            const isBodyweight =
              measureOverrides[exercise.name.trim().toLowerCase()] === "weight"
                ? false
                : isBodyweightExercise(exercise);
            const isHold = isTimedExercise(exercise.name, exercise.reps, measureOverrides);
            const isCurrentExercise = exIdx === currentExerciseIndex;
            const doneCount = ep.sets.filter((s) => s.completed).length;
            const exerciseDone = isExerciseDone(ep);
            // "Zuletzt bester Satz 90 kg × 5 → heute 92.5 kg × 5" — progress at
            // a glance instead of reading it off the previous column set by set.
            const lastTop = lastWeekExercise ? topSet(lastWeekExercise.sets, isBodyweight || isHold) : null;
            const todayTop = lastTop ? topSet(ep.sets, isBodyweight || isHold) : null;
            const formatTop = (s: SetData) =>
              isHold
                ? `${s.reps} s`
                : isBodyweight
                  ? t("activeWorkout.topSet.reps", { count: parseInt(s.reps) || 0 })
                  : `${formatKg(s.weight)} kg × ${s.reps}`;
            const beatLast = !!(todayTop && lastTop && beatsTopSet(todayTop, lastTop, isBodyweight || isHold));

            return (
              <View
                key={exercise.id}
                style={[
                  styles.exerciseSection,
                  isCurrentExercise
                    ? styles.exerciseSectionActive
                    : styles.exerciseSectionIdle,
                ]}
                testID={`exercise-section-${exIdx}`}
                onLayout={(e) => {
                  sectionOffsetsRef.current[exIdx] = e.nativeEvent.layout.y;
                  if (restoreScrollToRef.current === exIdx) {
                    restoreScrollToRef.current = null;
                    requestAnimationFrame(() => scrollToExercise(exIdx));
                  }
                }}
              >
                {/* A floating panel; the exercise you're on leans warm. */}
                <LinearGradient
                  pointerEvents="none"
                  colors={
                    isCurrentExercise
                      ? [theme.panelWarm, theme.panelTop, theme.panelBottom]
                      : [theme.panelTop, theme.panelBottom]
                  }
                  start={{ x: 0, y: 0 }}
                  end={isCurrentExercise ? { x: 1, y: 1 } : { x: 0, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                {/* Swipe the header right to call the exercise done with sets
                    left over — or to skip it when none were done. Right-swipe
                    keeps it apart from the left-swipe that deletes a set. */}
                <Swipeable
                  enabled={!exerciseDone}
                  overshootLeft={false}
                  leftThreshold={60}
                  onSwipeableOpen={(_direction, swipeable) => {
                    swipeable.close();
                    handleCloseExercise(exIdx);
                  }}
                  renderLeftActions={() => (
                    <View style={styles.swipeFinishAction}>
                      <Feather
                        name={doneCount > 0 ? "check" : "skip-forward"}
                        size={18}
                        color={theme.iron}
                      />
                      <ThemedText style={[styles.swipeFinishLabel, { color: theme.iron }]}>
                        {t(doneCount > 0 ? "activeWorkout.finishExercise" : "activeWorkout.skipExercise")}
                      </ThemedText>
                    </View>
                  )}
                >
                <View
                  style={[
                    styles.exerciseHeader,
                    {
                      // Padding, not margin: the gap has to slide with the header.
                      marginBottom: 0,
                      paddingBottom: Spacing.sm,
                    },
                  ]}
                  accessibilityActions={
                    exerciseDone ? undefined : [{ name: "activate", label: t("activeWorkout.finishExercise") }]
                  }
                  onAccessibilityAction={() => handleCloseExercise(exIdx)}
                >
                  <View style={styles.exerciseHeaderRow}>
                    <View style={styles.exerciseHeaderText}>
                      {customFor(exercise.name) ? (
                        <Pressable
                          onPress={() => renameInWorkout(exercise.name)}
                          accessibilityRole="button"
                          accessibilityHint={t("exercises.custom.renameTitle")}
                          style={styles.exerciseNameRow}
                          testID={`button-rename-exercise-${exIdx}`}
                        >
                          <ThemedText style={[styles.exerciseName, styles.exerciseNameFlex]} numberOfLines={2}>
                            {localizeName(exercise.name)}
                          </ThemedText>
                          <Feather name="edit-2" size={14} color={theme.textSecondary} style={styles.exerciseNameEdit} />
                        </Pressable>
                      ) : (
                        <ThemedText style={styles.exerciseName} numberOfLines={2}>
                          {localizeName(exercise.name)}
                        </ThemedText>
                      )}
                    </View>

                    <ExerciseDbThumb
                      exerciseName={exercise.name}
                      style={[
                        styles.exerciseThumbnail,
                        {
                          backgroundColor:
                            getMuscleGroupMeta(exercise.muscleGroup).color + "12",
                        },
                      ]}
                      onPress={() => {
                        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                        setDetailExerciseIndex(exIdx);
                        setShowExerciseDetail(true);
                      }}
                      testID={`button-exercise-thumbnail-${exIdx}`}
                    />
                    {/* Everything done to an exercise now and then — swap,
                        variant, seconds or weight, order — in one menu, the
                        way iOS lifting apps do it. It was six controls. */}
                    <Pressable
                      onPress={() => openExerciseMenu(exIdx, isHold)}
                      hitSlop={8}
                      style={({ pressed }) => [styles.exerciseMenuBtn, pressed && styles.exerciseReorderBtnPressed]}
                      accessibilityRole="button"
                      accessibilityLabel={t("activeWorkout.exerciseMenu.a11y", { name: localizeName(exercise.name) })}
                      testID={`button-exercise-menu-${exIdx}`}
                    >
                      <Feather name="more-horizontal" size={20} color={theme.text} />
                    </Pressable>
                  </View>
                    <View style={styles.exerciseMeta}>
                      {/* Imported exercises often carry no muscle group: an
                          empty row here left a blank line under the name. */}
                      {supersetLabel || translateMuscleGroup(t, exercise.muscleGroup) ? (
                      <View style={styles.metaTopRow}>
                        {supersetLabel ? (
                          <ThemedText
                            style={[
                              styles.supersetChip,
                              { color: theme.text, borderColor: theme.controlOutline },
                            ]}
                            testID={`chip-superset-${exIdx}`}
                          >
                            {t("activeWorkout.supersetChip", { label: supersetLabel })}
                          </ThemedText>
                        ) : null}
                        <ThemedText
                          style={[
                            styles.metaMuscleLabel,
                            { color: theme.chalkDim, flexShrink: 1 },
                          ]}
                          numberOfLines={1}
                        >
                          {translateMuscleGroup(t, exercise.muscleGroup)}
                        </ThemedText>
                      </View>
                      ) : null}
                      <ThemedText
                        style={[styles.targetSetsLine, { color: theme.textSecondary }]}
                        numberOfLines={1}
                      >
                        {t(
                          isHold
                            ? "activeWorkout.setsSecondsSummary"
                            : "activeWorkout.setsRepsSummary",
                          {
                            sets: exercise.sets,
                            // Hold targets are stored like "30-45s"; the summary
                            // already appends "Sek.", so drop the trailing unit.
                            reps: isHold
                              ? exercise.reps.replace(/\s*s(?:ek\.?)?$/i, "")
                              : exercise.reps,
                          },
                        )}
                        {exercise.perSide ? t("activeWorkout.perSideSuffix") : ""}
                      </ThemedText>
                      {/* A variant in use stays in view; setting one is in
                          the exercise menu. */}
                      {hasVariant(ep.variant) ? (
                        <Pressable
                          onPress={() => {
                            Haptics.selectionAsync();
                            setVariantIndex(exIdx);
                          }}
                          hitSlop={6}
                          style={[styles.measureToggle, styles.variantChip, { backgroundColor: theme.chalk, borderColor: theme.chalk }]}
                          accessibilityRole="button"
                          testID={`button-variant-${exIdx}`}
                        >
                          <Feather name="sliders" size={12} color={theme.onChalk} />
                          <ThemedText
                            style={[styles.measureToggleText, styles.variantText, { color: theme.onChalk }]}
                            numberOfLines={1}
                          >
                            {variantSummary(t, ep.variant)}
                          </ThemedText>
                        </Pressable>
                      ) : null}
                      {!hasVariant(ep.variant) && hasVariant(lastWeekExercise?.variant) ? (
                        <ThemedText style={[styles.exerciseCue, { color: theme.chalkDim }]}>
                          {t("activeWorkout.variant.lastTime", {
                            variant: variantSummary(t, lastWeekExercise?.variant),
                          })}
                        </ThemedText>
                      ) : null}
                      {lastTop ? (
                        // What to beat, where the eye already is: last
                        // time's best set, then today's target or result.
                        <View style={styles.topSetRow} testID={`top-set-${exIdx}`}>
                          <ThemedText style={[styles.topSetLabel, { color: theme.chalkDim }]}>
                            {t("activeWorkout.topSet.lastLabel")}
                          </ThemedText>
                          <ThemedText style={[styles.topSetText, { color: theme.text }]}>
                            {formatTop(lastTop)}
                          </ThemedText>
                          {!todayTop && progression?.recommendedWeight ? (
                            <>
                              <Feather name="arrow-right" size={13} color={theme.chalkDim} />
                              <ThemedText style={[styles.topSetText, { color: theme.text }]}>
                                {t("activeWorkout.topSet.target", {
                                  set: `${formatKg(progression.recommendedWeight)} kg${
                                    progression.recommendedReps ? ` × ${progression.recommendedReps}` : ""
                                  }`,
                                })}
                              </ThemedText>
                            </>
                          ) : null}
                          {todayTop ? (
                            <>
                              <Feather
                                name={beatLast ? "trending-up" : "arrow-right"}
                                size={13}
                                color={beatLast ? theme.chalk : theme.chalkDim}
                              />
                              <ThemedText
                                style={[
                                  styles.topSetText,
                                  { color: beatLast ? theme.chalk : theme.chalkDim },
                                ]}
                              >
                                {t("activeWorkout.topSet.today", { set: formatTop(todayTop) })}
                              </ThemedText>
                            </>
                          ) : null}
                        </View>
                      ) : null}
                      {isCurrentExercise && nextSetCoachMessage ? (
                        <View style={styles.coachLine} testID="coach-line">
                          <Feather name="zap" size={13} color={theme.textSecondary} style={styles.coachLineIcon} />
                          <ThemedText style={[styles.coachLineText, { color: theme.textSecondary }]}>
                            {nextSetCoachMessage}
                          </ThemedText>
                        </View>
                      ) : null}
                      {exercise.notes ? (
                        <ThemedText style={[styles.exerciseCue, { color: theme.chalkDim }]}>
                          {exercise.notes}
                        </ThemedText>
                      ) : null}
                      {exercise.alternative ? (
                        <View style={styles.exerciseAltRow}>
                          <Feather name="corner-down-right" size={12} color={theme.chalkDim} />
                          <ThemedText style={[styles.exerciseCue, { color: theme.chalkDim }]}>
                            {exercise.alternative}
                          </ThemedText>
                        </View>
                      ) : null}
                    </View>
                </View>
                </Swipeable>

                {ep.closed && doneCount === 0 ? null : (
                <View
                  style={[
                    styles.setsContainer,
                    { overflow: "hidden" },
                  ]}
                >
                  <HevySetGridHeader isBodyweight={isBodyweight} isHold={isHold} />
                  {ep.sets.map((setData, setIdx) => {
                    // Closed early: the skipped sets stay in state for
                    // "Wieder öffnen" but leave the card.
                    if (ep.closed && !setData.completed) return null;
                    const isActiveSet =
                      exIdx === currentExerciseIndex && setIdx === currentSetIndex;
                    const exercisePR = prsThisSession.find(
                      (p) => p.exerciseName === exercise.name,
                    );
                    const isSetPR =
                      setData.completed &&
                      setData.setType !== "warmup" &&
                      !!exercisePR &&
                      (parseFloat(setData.weight) || 0) === exercisePR.weight &&
                      (parseInt(setData.reps) || 0) === exercisePR.reps;
                    const row = (
                      <HevySetRowWithPrefill
                        key={setIdx}
                        setIndex={setIdx}
                        setData={setData}
                        lastWeekData={lastWeekExercise?.sets[setIdx] || null}
                        isBodyweight={isBodyweight}
                        isActive={isActiveSet}
                        isPR={isSetPR}
                        isHold={isHold}
                        targetReps={
                          exercise.targetReps != null &&
                          Number.isFinite(exercise.targetReps)
                            ? String(exercise.targetReps)
                            : exercise.reps
                        }
                        gear={gearFor(exercise.name, exercise.equipment)}
                        progressionWeight={progression?.recommendedWeight ?? null}
                        progressionReps={progression?.recommendedReps ?? null}
                        onActivate={() => activateSet(exIdx, setIdx)}
                        onToggleWarmup={() => handleToggleWarmup(exIdx, setIdx)}
                        onUpdate={(data) => handleUpdateSet(exIdx, setIdx, data)}
                        onComplete={(payload) =>
                          handleSetComplete(exIdx, setIdx, payload)
                        }
                        registerCheck={isActiveSet ? registerActiveSetCheck : undefined}
                      />
                    );
                    const canReplicate = !setData.completed && !isActiveSet;
                    if (ep.sets.length <= 1 && !canReplicate) return row;
                    return (
                      <Swipeable
                        key={setIdx}
                        // Micro-sliders under the active, uncompleted row also drag
                        // horizontally — disable the swipe gesture there so the two
                        // don't fight over the same touch.
                        enabled={!(isActiveSet && !setData.completed)}
                        overshootLeft={false}
                        overshootRight={false}
                        leftThreshold={60}
                        rightThreshold={40}
                        onSwipeableOpen={(direction, swipeable) => {
                          if (direction !== "left") return;
                          swipeable.close();
                          handleReplicateSet(exIdx, setIdx);
                        }}
                        renderLeftActions={
                          canReplicate
                            ? () => (
                                <View style={styles.swipeFinishAction}>
                                  <Feather name="copy" size={18} color={theme.iron} />
                                  <ThemedText style={[styles.swipeFinishLabel, { color: theme.iron }]}>
                                    {t("activeWorkout.swipeLog")}
                                  </ThemedText>
                                </View>
                              )
                            : undefined
                        }
                        renderRightActions={ep.sets.length <= 1 ? undefined : () => (
                          <Pressable
                            onPress={() => handleRemoveSet(exIdx, setIdx)}
                            style={styles.swipeDeleteAction}
                            accessibilityRole="button"
                            accessibilityLabel={t("activeWorkout.removeSet")}
                            testID={`button-remove-set-${exIdx}-${setIdx}`}
                          >
                            <Feather name="trash-2" size={18} color="#FFFFFF" />
                          </Pressable>
                        )}
                      >
                        {row}
                      </Swipeable>
                    );
                  })}
                </View>
                )}

                {ep.closed ? (
                  <View style={styles.exerciseFooterRow}>
                    <ThemedText
                      style={[styles.exerciseFooterNote, { color: theme.textSecondary }]}
                      numberOfLines={1}
                    >
                      {doneCount > 0
                        ? t("activeWorkout.exerciseClosed", { done: doneCount, total: ep.sets.length })
                        : t("activeWorkout.exerciseSkipped")}
                    </ThemedText>
                    <Pressable
                      onPress={() => handleReopenExercise(exIdx)}
                      hitSlop={8}
                      style={({ pressed }) => [styles.exerciseFooterBtn, pressed && { opacity: 0.6 }]}
                      accessibilityRole="button"
                      testID={`button-reopen-exercise-${exIdx}`}
                    >
                      <Feather name="rotate-ccw" size={14} color={theme.text} />
                      <ThemedText style={[styles.exerciseFooterBtnText, { color: theme.text }]}>
                        {t("activeWorkout.reopenExercise")}
                      </ThemedText>
                    </Pressable>
                  </View>
                ) : (
                  <Pressable
                    onPress={() => handleAddSet(exIdx)}
                    style={({ pressed }) => [styles.addSetBtn, pressed && { opacity: 0.6 }]}
                    accessibilityRole="button"
                    accessibilityLabel={t("activeWorkout.addSet")}
                    testID={`button-add-set-${exIdx}`}
                  >
                    <Feather name="plus" size={15} color={theme.text} />
                    <ThemedText style={[styles.addSetBtnText, { color: theme.text }]}>
                      {t("activeWorkout.addSet")}
                    </ThemedText>
                  </Pressable>
                )}
              </View>
            );
          })}

          <Pressable
            onPress={openAddPicker}
            style={({ pressed }) => [
              styles.addExerciseBtn,
              { borderColor: theme.border },
              pressed && { opacity: 0.6 },
            ]}
            accessibilityRole="button"
            accessibilityLabel={t("activeWorkout.addExercise")}
            testID="button-add-exercise"
          >
            <Feather name="plus" size={18} color={theme.text} />
            <ThemedText style={[styles.addExerciseBtnText, { color: theme.text }]}>
              {t("activeWorkout.addExercise")}
            </ThemedText>
          </Pressable>
        </KeyboardAwareScrollViewCompat>

        <View
          style={[
            styles.bottomBar,
            {
              borderTopColor: theme.hairline,
              paddingBottom: insets.bottom + Spacing.lg,
            },
          ]}
        >
          {showRestTimer ? (
            <RestTimerBar
              timeLeft={restTimeLeft}
              totalSeconds={Math.max(restTotal ?? restDuration, restTimeLeft)}
              onSkip={handleSkipRest}
              onAdjust={handleAdjustRest}
            />
          ) : null}
          {workoutComplete ? (
            <AnimatedPressable
              onPress={handleFinishWorkout}
              onPressIn={() => {
                buttonScale.value = withSpring(0.96, {
                  damping: 15,
                  stiffness: 150,
                });
              }}
              onPressOut={() => {
                buttonScale.value = withSpring(1, {
                  damping: 15,
                  stiffness: 150,
                });
              }}
              style={animatedButtonStyle}
              testID="button-finish"
            >
              <View style={[styles.finishButton, { backgroundColor: theme.primary }]}>
                <Feather name="check" size={20} color={theme.onChalk} />
                <ThemedText style={styles.finishButtonText}>
                  {t("activeWorkout.finishWorkout")}
                </ThemedText>
              </View>
            </AnimatedPressable>
          ) : (
            <View style={styles.bottomBarActions}>
              {/* The label and the emphasis both follow progress. This button
                  said "Früh beenden" at every point in the session, including
                  the moment every set was done — so the only way to finish a
                  workout you had just completed was a control telling you that
                  you were quitting early. Once everything is logged, finishing
                  IS the action, and it is filled to say so. */}
              {/* The wide filled slot always shows what to do NEXT. It used to
                  hold "Früh beenden": the rarest and most consequential action
                  in the session got the most width, dead centre, right where
                  the thumb rests, while advancing — the thing you do between
                  every exercise — was a bare chevron at the edge. Ending early
                  is an escape hatch and is now sized like one. */}
              {workoutComplete ? (
                <Pressable
                  onPress={handleFinishWorkout}
                  style={[
                    styles.skipButton,
                    styles.skipButtonFlex,
                    { borderColor: theme.chalk, backgroundColor: theme.chalk },
                  ]}
                  testID="button-skip-finish"
                  accessibilityRole="button"
                  accessibilityLabel={t("activeWorkout.finishWorkout")}
                >
                  <ThemedText
                    style={[styles.skipButtonText, { color: theme.onChalk }]}
                  >
                    {t("activeWorkout.finishWorkout")}
                  </ThemedText>
                </Pressable>
              ) : (
                <>
                  {/* While a set is open the wide button logs it — the thing
                      done dozens of times a session, where the thumb rests.
                      It turns into "next exercise" once the exercise is done. */}
                  {activeSetOpen ? (
                  <Pressable
                    onPress={() => activeSetCheck.current?.()}
                    style={[
                      styles.skipButton,
                      styles.skipButtonFlex,
                      styles.primaryNextBtn,
                      { borderColor: theme.chalk, backgroundColor: theme.chalk },
                    ]}
                    testID="button-check-set"
                    accessibilityRole="button"
                    accessibilityLabel={t("activeWorkout.checkSet", { number: currentSetIndex + 1 })}
                  >
                    <Feather name="check" size={18} color={theme.onChalk} />
                    <ThemedText
                      style={[styles.skipButtonText, { color: theme.onChalk }]}
                    >
                      {t("activeWorkout.checkSet", { number: currentSetIndex + 1 })}
                    </ThemedText>
                  </Pressable>
                  ) : (
                  <Pressable
                    onPress={() => {
                      if (currentExerciseIndex < day.exercises.length - 1) {
                        jumpToExercise(currentExerciseIndex + 1);
                      }
                    }}
                    disabled={currentExerciseIndex >= day.exercises.length - 1}
                    style={[
                      styles.skipButton,
                      styles.skipButtonFlex,
                      styles.primaryNextBtn,
                      {
                        borderColor: theme.chalk,
                        backgroundColor: theme.chalk,
                        opacity:
                          currentExerciseIndex >= day.exercises.length - 1
                            ? 0.35
                            : 1,
                      },
                    ]}
                    testID="button-next-exercise"
                    accessibilityRole="button"
                    accessibilityLabel={t("activeWorkout.nextExercise")}
                  >
                    <ThemedText
                      style={[styles.skipButtonText, { color: theme.onChalk }]}
                    >
                      {t("activeWorkout.nextExercise")}
                    </ThemedText>
                    <Feather name="chevron-right" size={18} color={theme.iron} />
                  </Pressable>
                  )}
                </>
              )}
            </View>
          )}
        </View>
      </View>
    </ThemedView>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  container: {
    flex: 1,
  },
  mainContainer: {
    flex: 1,
  },
  scrollContent: {
    flex: 1,
  },
  scrollContentContainer: {
    flexGrow: 1,
    paddingBottom: Spacing["2xl"],
    paddingTop: Spacing.sm,
  },
  measureToggle: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    marginTop: 6,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
    borderWidth: 1,
  },
  measureToggleText: {
    fontSize: 12,
    fontWeight: "600",
  },
  variantText: {
    flexShrink: 1,
  },
  exerciseNameRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  exerciseNameFlex: {
    flexShrink: 1,
  },
  exerciseNameEdit: {
    marginTop: 10,
  },
  exerciseSection: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
    borderRadius: 20,
    overflow: "hidden",
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairline,
    borderTopWidth: 1,
    borderTopColor: c.panelEdge,
    backgroundColor: c.panelBottom,
  },
  exerciseSectionActive: {
    // "Which exercise am I on?" reads in peripheral vision: the current panel
    // is warm and edged in the signal colour — the screen's one orange.
    borderColor: c.signal,
    borderTopColor: c.signal,
    borderWidth: 1,
    borderTopWidth: 1,
  },
  exerciseSectionIdle: {},
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  header: {
    paddingHorizontal: Spacing.lg,
    paddingBottom: Spacing.md,
  },
  headerTop: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  backButton: {
    width: 40,
    height: 40,
    alignItems: "center",
    justifyContent: "center",
  },
  headerInfo: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: Spacing.sm,
    minWidth: 0,
  },
  dayTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
    textAlign: "center",
    width: "100%",
  },
  headerFinish: {
    minWidth: 40,
    height: 40,
    alignItems: "flex-end",
    justifyContent: "center",
  },
  headerFinishText: {
    fontSize: 15,
    fontWeight: "600",
  },
  exerciseMenuBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: Spacing.xs,
  },
  variantChip: {
    alignSelf: "flex-start",
    marginTop: Spacing.xs,
  },
  headerChips: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 2,
    marginTop: 2,
  },
  headerChip: {
    // Quiet text controls, not outlined pills: three bordered capsules under
    // the title were the busiest thing on the screen.
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    height: 26,
    paddingHorizontal: 8,
    borderRadius: BorderRadius.full,
  },
  headerChipText: {
    fontSize: 13,
    fontWeight: "500",
  },
  timerBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: 8,
  },
  timerBadgeText: {
    fontSize: 13,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  progressBarContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
  },
  progressBarBg: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    overflow: "hidden",
  },
  progressBarFill: {
    height: "100%",
    borderRadius: 2,
  },
  progressGradient: {
    flex: 1,
  },
  progressLabel: {
    fontSize: 13,
    fontWeight: "600",
  },
  exerciseChipBar: {
    marginTop: Spacing.sm,
    // Scroll edge to edge, but line the first chip up with the pills above.
    marginHorizontal: -Spacing.lg,
  },
  exerciseChipBarContent: {
    paddingHorizontal: Spacing.lg,
    gap: Spacing.xs,
  },
  exerciseChip: {
    flexDirection: "row",
    alignItems: "center",
    height: 34,
    paddingHorizontal: 12,
    borderRadius: BorderRadius.full,
    maxWidth: 210,
    gap: 6,
  },
  exerciseChipTop: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
  },
  exerciseChipNumber: {
    fontSize: 12,
    lineHeight: 16,
    fontVariant: ["tabular-nums"],
    fontWeight: "600",
  },
  exerciseChipLabel: {
    flexShrink: 1,
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600",
  },
  exerciseChipDots: {
    flexDirection: "row",
    gap: 4,
  },
  exerciseChipDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  exerciseChipMeta: {
    fontSize: 12,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  exerciseReorderBtnPressed: {
    opacity: 0.55,
  },
  swipeDeleteAction: {
    width: 72,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: "#EF4444",
  },
  // Chalk = action. Fills the swiped-open strip behind the exercise header.
  swipeFinishAction: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingHorizontal: HEVY.pad,
    backgroundColor: c.chalk,
  },
  swipeFinishLabel: {
    fontSize: 15,
    fontWeight: "700",
  },
  topSetRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    alignSelf: "flex-start",
    columnGap: 8,
    rowGap: 2,
    marginTop: 6,
  },
  topSetLabel: {
    fontSize: 11,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  topSetText: {
    // Proportional with even digits: the mono face was so wide at this size
    // that "Letztes Mal 16 kg × 8 → Ziel 15 kg × 8" broke onto two lines.
    fontSize: 15,
    lineHeight: 20,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  addSetBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairlineStrong,
  },
  addSetBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  exerciseFooterRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.md,
    paddingHorizontal: HEVY.pad,
    paddingVertical: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: c.hairlineStrong,
  },
  exerciseFooterNote: {
    flex: 1,
    fontSize: 13,
  },
  exerciseFooterBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  exerciseFooterBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  addExerciseBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    marginHorizontal: HEVY.pad,
    marginTop: Spacing.md,
    marginBottom: Spacing.xl,
    paddingVertical: 14,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    borderStyle: "dashed",
  },
  addExerciseBtnText: {
    fontSize: 15,
    fontWeight: "600",
  },
  bottomBarActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  bottomNavBtn: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  skipButtonFlex: {
    flex: 1,
  },
  exerciseNavigation: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
  },
  navButton: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  exerciseIndicator: {
    flex: 1,
    alignItems: "center",
  },
  exerciseCounter: {
    fontSize: 13,
    fontWeight: "500",
  },
  exerciseContent: {
    flex: 1,
    paddingHorizontal: Spacing.lg,
  },
  exerciseHeader: {
    paddingTop: Spacing.md,
    paddingHorizontal: HEVY.pad,
    marginBottom: Spacing.sm,
  },
  exerciseHeaderRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.md,
    pointerEvents: "box-none",
  },
  exerciseHeaderText: {
    flex: 1,
    minWidth: 0,
  },
  exerciseThumbnailTouchLayer: {
    zIndex: 999,
    elevation: 999,
    minWidth: 44,
    minHeight: 44,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  exerciseThumbnail: {
    width: 36,
    height: 36,
    borderRadius: 18,
    overflow: "hidden",
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 0.5,
    borderColor: c.hairlineStrong,
  },
  setCompleteCheckbox: {
    borderWidth: 1,
  },
  exerciseThumbnailImage: {
    width: 36,
    height: 36,
  },
  exerciseName: {
    // Sentence case at 22: in capitals at 26 a long name ("Kettlebell
    // Bulgarian Split Squat") took three lines and pushed the sets down.
    fontSize: 22,
    lineHeight: 27,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
    letterSpacing: 0.2,
    marginBottom: 2,
    flexShrink: 1,
    flexWrap: "wrap",
  },
  exerciseMeta: {
    flexDirection: "column",
    alignItems: "flex-start",
    gap: 4,
    marginTop: 2,
  },
  metaTopRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  supersetChip: {
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 0.3,
    paddingHorizontal: 6,
    paddingVertical: 1,
    borderRadius: BorderRadius.xs,
    borderWidth: 1,
    overflow: "hidden",
  },
  exerciseCue: {
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  exerciseAltRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  warmupCard: {
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.md,
    paddingLeft: Spacing.md,
    paddingVertical: 2,
    borderLeftWidth: 2,
    gap: 4,
  },
  warmupHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  warmupTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: "700",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  warmupText: {
    fontSize: 14,
    lineHeight: 20,
  },
  metaMuscleLabel: {
    fontSize: 13,
    fontWeight: "500",
    textTransform: "uppercase",
    letterSpacing: 0.4,
  },
  targetSetsLine: {
    fontSize: 14,
    fontWeight: "500",
  },
  coachLine: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 6,
    marginTop: 2,
  },
  coachLineIcon: {
    marginTop: 3,
  },
  coachLineText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
  },
  coachHintBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: Spacing.md,
  },
  coachHintText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: "500",
  },
  setsContainer: {
    marginTop: Spacing.sm,
  },
  setRowInactive: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    opacity: 0.85,
  },
  setRowCompleted: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  setNumber: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.md,
  },
  setNumberText: {
    fontSize: 13,
    fontWeight: "600",
  },
  upcomingText: {
    fontSize: 14,
  },
  completedSetText: {
    fontSize: 15,
    fontWeight: "500",
    flex: 1,
  },
  completedRating: {
    width: 12,
    height: 12,
    borderRadius: BorderRadius.sm,
  },
  activeSetContainer: {
    borderRadius: BorderRadius.lg,
    padding: Spacing.lg,
  },
  activeSetHeader: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  setNumberLarge: {
    width: 44,
    height: 44,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
    marginRight: Spacing.md,
  },
  activeSetInfo: {
    flex: 1,
  },
  activeSetTitle: {
    fontSize: 17,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
    marginBottom: 2,
  },
  lastWeekBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  lastWeekLabel: {
    fontSize: 13,
  },
  lastWeekRatingDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  progressionBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 4,
    borderRadius: BorderRadius.sm,
    marginTop: 4,
    alignSelf: "flex-start",
  },
  progressionText: {
    fontSize: 11,
    fontWeight: "600",
  },
  inputsRow: {
    flexDirection: "row",
    gap: Spacing.md,
    marginBottom: Spacing.lg,
  },
  inputWrapper: {
    flex: 1,
  },
  inputLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "500",
  },
  plateButton: {
    width: 24,
    height: 24,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  sliderSection: {
    gap: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  sliderWrapper: {
    gap: Spacing.sm,
  },
  sliderLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  sliderValueContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  sliderValue: {
    fontSize: 24,
    lineHeight: 29,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  sliderValueHero: {
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "800",
    fontFamily: "Oswald_700Bold",
  },
  sliderUnit: {
    fontSize: 14,
    fontWeight: "500",
  },
  slider: {
    width: "100%",
    height: 40,
  },
  inputBox: {
    flexDirection: "row",
    alignItems: "center",
    borderRadius: BorderRadius.md,
    height: 56,
    paddingHorizontal: Spacing.lg,
  },
  inputText: {
    flex: 1,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  inputUnit: {
    fontSize: 16,
    marginLeft: Spacing.xs,
  },
  ratingSection: {
    alignItems: "center",
  },
  ratingQuestion: {
    fontSize: 15,
    fontWeight: "500",
    marginBottom: Spacing.md,
  },
  ratingButtonsRow: {
    flexDirection: "row",
    gap: Spacing.md,
  },
  ratingButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.lg,
    gap: Spacing.xs,
    minWidth: 80,
  },
  ratingText: {
    fontSize: 13,
    fontWeight: "600",
  },
  ratingHint: {
    fontSize: 12,
    marginTop: Spacing.sm,
  },
  bottomBar: {
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  restBar: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.md,
    overflow: "hidden",
  },
  restBarTrack: {
    height: 3,
    width: "100%",
    backgroundColor: "rgba(0,0,0,0.06)",
  },
  restBarFill: {
    height: 3,
  },
  restBarRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: Spacing.md,
    paddingVertical: 10,
  },
  restBarTime: {
    fontSize: 24,
    lineHeight: 30,
    fontFamily: "IBMPlexMono_500Medium",
  },
  restBarSpacer: {
    flex: 1,
  },
  restBarStep: {
    // Filled quiet controls; outlined boxes next to a filled skip made three
    // different button styles in one row.
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
    backgroundColor: "rgba(236,233,225,0.08)",
  },
  restBarStepText: {
    fontSize: 13,
    fontWeight: "700",
  },
  restBarSkip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: BorderRadius.full,
  },
  nextButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.lg,
    gap: Spacing.sm,
  },
  finishButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.lg,
    gap: Spacing.sm,
  },
  finishButtonText: {
    color: c.onChalk,
    fontSize: 17,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  primaryNextBtn: {
    flexDirection: "row",
    gap: Spacing.xs,
  },
  finishEarlyBtn: {
    minHeight: 52,
    paddingHorizontal: Spacing.md,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  finishEarlyText: {
    fontSize: 13,
    fontWeight: "600",
  },
  skipButton: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 52,
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    // Transparent on the near-black ground, with a divider-weight outline,
    // this read as grey text floating on the page rather than a button.
    backgroundColor: c.ironElevated2,
  },
  skipButtonText: {
    fontSize: 16,
    fontWeight: "600",
  },
  manualModalOverlay: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: Spacing.xl,
  },
  manualModalBackdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },
  manualModalCard: {
    width: "100%",
    maxWidth: SCREEN_WIDTH - 40,
    borderRadius: BorderRadius.xl,
    padding: Spacing.xl,
    borderWidth: StyleSheet.hairlineWidth,
    zIndex: 2,
  },
  manualModalTitle: {
    fontSize: 18,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
    marginBottom: Spacing.xs,
  },
  manualModalHint: {
    fontSize: 13,
    marginBottom: Spacing.md,
    lineHeight: 18,
  },
  manualModalInput: {
    borderWidth: 1,
    borderRadius: BorderRadius.md,
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    fontSize: 22,
    fontWeight: "600",
    marginBottom: Spacing.lg,
  },
  manualModalActions: {
    flexDirection: "row",
    gap: Spacing.md,
    justifyContent: "flex-end",
    alignItems: "center",
  },
  manualModalBtnGhost: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.lg,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
  },
  manualModalBtnPrimary: {
    borderRadius: BorderRadius.md,
    overflow: "hidden",
  },
  manualModalBtnGradient: {
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: BorderRadius.md,
  },
  prToastWrap: {
    position: "absolute",
    left: Spacing.lg,
    right: Spacing.lg,
    zIndex: 100,
  },
  prToast: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.sm,
    paddingLeft: Spacing.md,
    paddingRight: Spacing.sm,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOpacity: 0.35,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
  },
  prToastBadge: {
    // Same mark as the PR badge in the set grid.
    width: 28,
    height: 28,
    borderRadius: 7,
    backgroundColor: c.plateMedium,
    alignItems: "center",
    justifyContent: "center",
  },
  prToastCopy: {
    flex: 1,
    minWidth: 0,
  },
  prToastTitle: {
    fontSize: 15,
    lineHeight: 20,
    fontFamily: FontFamily.displaySemi,
    letterSpacing: 0.3,
  },
  prToastLine: {
    fontSize: 13,
    lineHeight: 18,
  },
  prToastShare: {
    width: 36,
    height: 36,
    alignItems: "center",
    justifyContent: "center",
  },

  summaryRoot: {
    flex: 1,
  },
  summaryScroll: {
    paddingHorizontal: Spacing.lg,
  },
  summaryEyebrow: {
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  summaryHeadline: {
    fontSize: 30,
    lineHeight: 36,
    fontFamily: "Oswald_700Bold",
    marginTop: 6,
  },
  summaryDoneRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginTop: 4,
    marginBottom: Spacing.xl,
  },
  summaryDoneText: {
    fontSize: 15,
  },
  summaryStrip: {
    flexDirection: "row",
    paddingVertical: Spacing.lg,
    overflow: "hidden",
  },
  summaryStat: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  summaryStatNum: {
    fontSize: 22,
    lineHeight: 28,
    fontFamily: "IBMPlexMono_500Medium",
  },
  summaryStatCaption: {
    fontSize: 12,
  },
  summarySection: {
    fontSize: 13,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
    marginTop: Spacing.xl,
    marginBottom: Spacing.sm,
  },
  summaryList: {
    overflow: "hidden",
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    paddingVertical: 14,
    marginHorizontal: Spacing.lg,
  },
  summaryRowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  summaryRowName: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
  },
  summaryRowMeta: {
    fontSize: 13,
  },
  summaryRowRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  summaryRowBest: {
    marginLeft: "auto",
    fontSize: 16,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  summaryBar: {
    position: "absolute",
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: "row",
    gap: Spacing.sm,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.md,
  },
  summaryShareBtn: {
    width: 56,
    height: 56,
    borderRadius: BorderRadius.lg,
    borderWidth: 1,
    borderColor: c.controlOutline,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryDoneBtn: {
    flex: 1,
    height: 56,
    borderRadius: BorderRadius.lg,
    alignItems: "center",
    justifyContent: "center",
  },
  summaryDoneBtnText: {
    fontSize: 17,
    fontWeight: "700",
  },
  summaryOverlay: {
    // Sits above all workout content; zIndex keeps it above sibling views.
    // No elevation needed because it's within the same RN view hierarchy.
    zIndex: 200,
  },
  summaryContainer: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
  },
  summaryBadge: {
    width: 100,
    height: 100,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: Spacing.xl,
  },
  summaryTitle: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
    textAlign: "center",
    marginBottom: Spacing.sm,
  },
  summarySubtitle: {
    fontSize: 16,
    textAlign: "center",
    marginBottom: Spacing["2xl"],
  },
  summaryStats: {
    flexDirection: "row",
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  summaryStatCard: {
    flex: 1,
    alignItems: "center",
    padding: Spacing.lg,
    borderRadius: BorderRadius.lg,
    gap: Spacing.sm,
  },
  summaryStatValue: {
    fontSize: 20,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  summaryStatLabel: {
    fontSize: 12,
  },
  prSummaryBadge: {
    marginBottom: Spacing.xl,
  },
  prSummaryGradient: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.md,
    paddingHorizontal: Spacing.xl,
    borderRadius: BorderRadius.full,
    gap: Spacing.sm,
  },
  summaryBottom: {
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
    paddingHorizontal: Spacing.lg,
    paddingTop: Spacing.lg,
  },
  summaryButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.lg,
  },
  summaryButtonText: {
    color: c.onChalk,
    fontSize: 17,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  shareableCard: {
    // The container centres its children; without stretch the card sized to
    // its content and ran off both screen edges (logo and date cut off).
    alignSelf: "stretch",
    borderRadius: BorderRadius.xl,
    overflow: "hidden",
    marginHorizontal: Spacing.lg,
    marginBottom: Spacing.xl,
  },
  shareCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
  },
  shareCardLogo: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  shareCardDate: {
    color: c.chalkDim,
    fontSize: 12,
  },
  shareCardContent: {
    alignItems: "center",
    paddingVertical: Spacing.xl,
    paddingHorizontal: Spacing.lg,
  },
  shareCardBadge: {
    marginBottom: Spacing.md,
  },
  shareCardTitle: {
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
    textAlign: "center",
  },
  shareCardSubtitle: {
    fontSize: 14,
    marginTop: Spacing.xs,
    marginBottom: Spacing.lg,
  },
  shareCardStats: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: Spacing.lg,
  },
  shareCardStat: {
    alignItems: "center",
    flex: 1,
  },
  shareCardStatValue: {
    fontSize: 20,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  shareCardStatLabel: {
    fontSize: 11,
    marginTop: 2,
  },
  shareCardStatDivider: {
    width: 1,
    height: 30,
  },
  shareCardPRList: {
    marginTop: Spacing.md,
    gap: Spacing.xs,
    alignSelf: "stretch",
  },
  shareCardPR: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.sm,
    backgroundColor: "rgba(255,215,0,0.1)",
    borderRadius: BorderRadius.md,
  },
  shareCardPRText: {
    fontSize: 13,
    fontWeight: "600",
    color: c.plateMedium,
    flexShrink: 1,
  },
  shareActions: {
    alignSelf: "stretch",
    paddingHorizontal: Spacing.lg,
    marginBottom: Spacing.lg,
  },
  habitCard: {
    alignSelf: "stretch",
    marginHorizontal: Spacing.lg,
    padding: Spacing.lg,
    gap: Spacing.sm,
    borderRadius: BorderRadius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.hairlineStrong,
    backgroundColor: c.ironElevated2,
  },
  habitHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  habitEyebrow: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  habitQuestion: {
    fontSize: 15,
    lineHeight: 21,
  },
  habitActions: {
    flexDirection: "row",
    gap: Spacing.sm,
    marginTop: Spacing.xs,
  },
  habitBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
    borderRadius: BorderRadius.md,
  },
  habitBtnGhost: {
    borderWidth: 1,
    borderColor: c.hairlineStrong,
  },
  habitBtnText: {
    fontSize: 14,
    fontWeight: "600",
  },
  shareButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.lg,
    borderWidth: 1.5,
    borderColor: c.primary,
  },
  shareButtonText: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  plateModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.5)",
    alignItems: "center",
    justifyContent: "center",
  },
  plateModalContent: {
    width: SCREEN_WIDTH - 64,
    borderRadius: BorderRadius.xl,
    padding: Spacing.xl,
  },
  plateHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  plateTitle: {
    fontSize: 18,
    lineHeight: 24,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  plateBarSection: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.md,
  },
  plateLabel: {
    fontSize: 14,
  },
  plateValue: {
    fontSize: 18,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  plateDivider: {
    paddingVertical: Spacing.md,
  },
  plateDividerLine: {
    height: 1,
  },
  plateResultSection: {
    marginBottom: Spacing.xl,
  },
  plateResult: {
    marginTop: Spacing.md,
  },
  plateVisual: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.xs,
    marginBottom: Spacing.md,
  },
  plateChip: {
    height: 36,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  plateChipText: {
    color: c.onChalk,
    fontSize: 12,
    fontWeight: "700",
  },
  plateDescription: {
    fontSize: 15,
    fontWeight: "500",
  },
  plateCloseButton: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  logSection: {
    alignItems: "center",
    gap: Spacing.sm,
  },
  logButtonWrapper: {
    alignSelf: "center",
    minWidth: 180,
    marginTop: 16,
  },
  logButton: {
    paddingVertical: 18,
    paddingHorizontal: 40,
    borderRadius: BorderRadius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  logHint: {
    fontSize: 12,
    textAlign: "center",
  },
  difficultySection: {
    alignItems: "center",
    gap: Spacing.sm,
  },
  difficultyPrompt: {
    fontSize: 13,
    marginBottom: 2,
  },
  difficultyRow: {
    flexDirection: "row",
    gap: Spacing.sm,
    width: "100%",
  },
  difficultyBtn: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1.5,
    gap: 4,
  },
  difficultyEmoji: {
    fontSize: 22,
  },
  difficultyLabel: {
    fontSize: 12,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  difficultyBack: {
    paddingVertical: Spacing.xs,
    paddingHorizontal: Spacing.md,
  },
  difficultyBackText: {
    fontSize: 13,
  },
  quickAdjustRow: {
    flexDirection: "row",
    gap: Spacing.xs,
    marginTop: Spacing.sm,
  },
  quickAdjustButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.sm,
    borderWidth: 1,
  },
  quickAdjustText: {
    fontSize: 13,
    fontWeight: "600",
  },
  targetCard: {
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    padding: Spacing.md,
    marginBottom: Spacing.md,
  },
  targetHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  targetIconContainer: {
    width: 28,
    height: 28,
    borderRadius: BorderRadius.sm,
    backgroundColor: c.primary + "20",
    alignItems: "center",
    justifyContent: "center",
  },
  targetTitle: {
    fontSize: 13,
    fontWeight: "600",
    textTransform: "uppercase",
    letterSpacing: 0.5,
  },
  targetContent: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: Spacing.xs,
    marginBottom: Spacing.xs,
  },
  targetWeight: {
    fontSize: 28,
    lineHeight: 34,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  targetReps: {
    fontSize: 16,
    fontWeight: "500",
  },
  targetReason: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.xs,
  },
  targetReasonText: {
    fontSize: 12,
  },
  firstTimeHint: {
    fontSize: 13,
    lineHeight: 18,
  },
  completedSetInfo: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
  },
  performanceBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 3,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.xs,
  },
  performanceBadgeText: {
    fontSize: 11,
    fontWeight: "600",
  },
});
