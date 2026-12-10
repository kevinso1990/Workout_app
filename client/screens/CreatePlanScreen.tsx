import React, { useState, useMemo } from "react";
import {
  View,
  StyleSheet,
  TextInput,
  Pressable,
  ScrollView,
  ActivityIndicator,
  Platform,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "@react-navigation/elements";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { Feather } from "@expo/vector-icons";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  FadeInDown,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";

import { ThemedText } from "@/components/ThemedText";
import { useTheme } from "@/hooks/useTheme";
import { PanelFill, panelFrame } from "@/components/surface/Panel";
import { Spacing, BorderRadius, Colors } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { paddingTopUnderHeader } from "@/lib/paddingTopUnderHeader";
import {
  saveWorkoutPlan,
  getUserPreferences,
  type WorkoutPlan,
} from "@/lib/storage";
import { scheduleDataSync } from "@/lib/dataSync";
import {
  createPlanInstantly,
  refinePlanInBackground,
} from "@/lib/planRefinement";
import { toast } from "@/lib/toast";
import { defaultPlanName } from "@/lib/defaultPlanName";
import { RootStackParamList } from "@/navigation/RootStackNavigator";
import { hapticError, hapticLight, hapticSuccess } from "@/lib/safeHaptics";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

const DAYS = [1, 2, 3, 4, 5, 6, 7];

function DayPill({
  day,
  selected,
  onPress,
}: {
  day: number;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.9, { damping: 15, stiffness: 200 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 200 });
  };

  return (
    <AnimatedPressable
      onPress={onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={animatedStyle}
      testID={`button-day-${day}`}
    >
      {selected ? (
        <View style={[styles.dayPill, { backgroundColor: theme.primary }]}>
          <ThemedText style={styles.dayPillTextSelected}>{day}</ThemedText>
        </View>
      ) : (
        <View
          style={[
            styles.dayPill,
            { backgroundColor: theme.backgroundSecondary },
          ]}
        >
          <ThemedText style={[styles.dayPillText, { color: theme.text }]}>
            {day}
          </ThemedText>
        </View>
      )}
    </AnimatedPressable>
  );
}

export default function CreatePlanScreen() {
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const [mode, setMode] = useState<"generate" | "manual" | null>(null);
  const [planName, setPlanName] = useState("");
  const [daysPerWeek, setDaysPerWeek] = useState(3);
  const [isLoading, setIsLoading] = useState(false);
  const buttonScale = useSharedValue(1);

  const animatedButtonStyle = useAnimatedStyle(() => ({
    transform: [{ scale: buttonScale.value }],
  }));

  const handleDaySelect = (day: number) => {
    hapticLight();
    setDaysPerWeek(day);
  };

  const handleSelectMode = (selected: "generate" | "manual") => {
    hapticLight();
    // Pre-fill a name so the create button works straight away — a greyed-out
    // button with no explanation read as broken. The field's clear button
    // (and select-on-tap) make replacing it one step.
    setPlanName((current) => current || defaultPlanName());
    setMode(selected);
  };

  const handleBackToModeSelect = () => {
    hapticLight();
    setMode(null);
  };

  const handleCreateManual = async () => {
    if (!planName.trim()) {
      hapticError();
      return;
    }

    setIsLoading(true);
    try {
      const now = new Date().toISOString();
      const plan: WorkoutPlan = {
        id: Date.now().toString(),
        name: planName.trim(),
        daysPerWeek,
        days: Array.from({ length: daysPerWeek }, (_, i) => ({
          dayName: t("createPlan.dayLabel", { count: i + 1 }),
          exercises: [],
        })),
        createdAt: now,
        lastModified: now,
      };
      await saveWorkoutPlan(plan);
      scheduleDataSync();
      hapticSuccess();
      // replace, not navigate: EditPlanScreen's save button does a single
      // goBack() — pushing would land that back-navigation on this empty
      // creation form instead of wherever the user came from.
      navigation.replace("EditPlan", { planId: plan.id });
    } catch (error) {
      console.error("Error creating manual plan:", error);
      hapticError();
    } finally {
      setIsLoading(false);
    }
  };

  const handleCreate = async () => {
    if (!planName.trim()) {
      hapticError();
      return;
    }

    setIsLoading(true);
    try {
      const prefs = await getUserPreferences();
      // Template-first — the plan exists the moment the button is tapped, and
      // the AI refines it afterwards if it is reachable.
      const input = {
        frequency: daysPerWeek,
        experience: prefs?.fitnessLevel ?? "beginner",
        goal: prefs?.fitnessGoals?.[0] ?? "build_muscle",
        equipment: prefs?.equipment ?? null,
        focusMuscles: prefs?.focusMuscles,
        planName: planName.trim(),
        avoidExercises: prefs?.avoidExercises,
      } as const;

      const plan = createPlanInstantly(input);
      await saveWorkoutPlan(plan);
      void refinePlanInBackground(plan.id, input, plan.lastModified, () => {
        toast.success(t("plans.refinedByAi"));
      });
      scheduleDataSync();
      hapticSuccess();
      if (navigation.canGoBack()) {
        navigation.goBack();
      } else {
        navigation.navigate("Main");
      }
    } catch (error) {
      console.error("Error creating plan:", error);
      hapticError();
    } finally {
      setIsLoading(false);
    }
  };

  const isValid = planName.trim().length > 0;

  if (mode === null) {
    return (
      <ScrollView
        style={[styles.container, { backgroundColor: theme.backgroundRoot }]}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: paddingTopUnderHeader(
              headerHeight,
              insets.top,
              Spacing.xl,
            ),
            paddingBottom: insets.bottom + Spacing.xl,
          },
        ]}
      >
        <Animated.View
          entering={FadeInDown.delay(100).duration(400)}
          style={styles.section}
        >
          {/* The bar carries the title now; the body only explains. */}
          <ThemedText style={[styles.hint, { color: theme.textSecondary }]}>
            {t("createPlan.subtitle")}
          </ThemedText>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(200).duration(400)}>
          <Pressable
            onPress={() => handleSelectMode("generate")}
            style={[styles.modeCard, panelFrame(theme)]}
            testID="button-mode-generate"
          >
            <PanelFill />
            <Feather
              name="zap"
              size={20}
              color={theme.text}
              style={styles.modeCardIcon}
            />
            <View style={styles.modeCardTextContainer}>
              <ThemedText style={styles.modeCardTitle}>
                {t("createPlan.generateTitle")}
              </ThemedText>
              <ThemedText
                style={[styles.modeCardDesc, { color: theme.textSecondary }]}
              >
                {t("createPlan.generateDesc")}
              </ThemedText>
            </View>
            <Feather
              name="chevron-right"
              size={20}
              color={theme.textSecondary}
            />
          </Pressable>
        </Animated.View>

        <Animated.View entering={FadeInDown.delay(300).duration(400)}>
          <Pressable
            onPress={() => handleSelectMode("manual")}
            style={[styles.modeCard, panelFrame(theme)]}
            testID="button-mode-manual"
          >
            <PanelFill />
            <Feather
              name="edit-3"
              size={20}
              color={theme.text}
              style={styles.modeCardIcon}
            />
            <View style={styles.modeCardTextContainer}>
              <ThemedText style={styles.modeCardTitle}>
                {t("createPlan.manualTitle")}
              </ThemedText>
              <ThemedText
                style={[styles.modeCardDesc, { color: theme.textSecondary }]}
              >
                {t("createPlan.manualDesc")}
              </ThemedText>
            </View>
            <Feather
              name="chevron-right"
              size={20}
              color={theme.textSecondary}
            />
          </Pressable>
        </Animated.View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      keyboardDismissMode="on-drag"
      style={[styles.container, { backgroundColor: theme.backgroundRoot }]}
      contentContainerStyle={[
        styles.content,
        {
          paddingTop: paddingTopUnderHeader(
            headerHeight,
            insets.top,
            Spacing.xl,
          ),
          paddingBottom: insets.bottom + Spacing.xl,
        },
      ]}
      keyboardShouldPersistTaps="handled"
    >
      <Animated.View
        entering={FadeInDown.delay(50).duration(300)}
        style={styles.backRow}
      >
        <Pressable
          onPress={handleBackToModeSelect}
          style={styles.backButton}
          testID="button-back-to-mode-select"
        >
          <Feather name="chevron-left" size={18} color={theme.textSecondary} />
          <ThemedText
            style={[styles.backButtonText, { color: theme.textSecondary }]}
          >
            {t("createPlan.back")}
          </ThemedText>
        </Pressable>
      </Animated.View>

      <Animated.View
        entering={FadeInDown.delay(100).duration(400)}
        style={styles.section}
      >
        <ThemedText style={styles.label}>{t("planBuilder.newPlan")}</ThemedText>
        <TextInput
          returnKeyType="done"
          clearButtonMode="while-editing"
          style={[
            styles.input,
            {
              backgroundColor: theme.backgroundDefault,
              color: theme.text,
              borderColor: theme.border,
            },
          ]}
          placeholder={t("planBuilder.planNamePlaceholder")}
          placeholderTextColor={theme.textSecondary}
          value={planName}
          onChangeText={setPlanName}
          selectTextOnFocus
          autoFocus={Platform.OS !== "web"}
          testID="input-plan-name"
        />
      </Animated.View>

      <Animated.View
        entering={FadeInDown.delay(200).duration(400)}
        style={styles.section}
      >
        <ThemedText style={styles.label}>
          {t("createPlan.labelFrequency")}
        </ThemedText>
        <ThemedText style={[styles.hint, { color: theme.textSecondary }]}>
          {t("createPlan.frequencyHint")}
        </ThemedText>
        <View style={styles.pillsContainer}>
          {DAYS.map((day) => (
            <DayPill
              key={day}
              day={day}
              selected={daysPerWeek === day}
              onPress={() => handleDaySelect(day)}
            />
          ))}
        </View>
      </Animated.View>

      {mode === "generate" && (
        <Animated.View
          entering={FadeInDown.delay(300).duration(400)}
          style={styles.previewSection}
        >
          <ThemedText style={styles.label}>
            {t("createPlan.recommendedSplit")}
          </ThemedText>
          <View
            style={[
              styles.previewCard,
              { backgroundColor: theme.backgroundDefault },
            ]}
          >
            <Feather
              name="info"
              size={16}
              color={theme.primary}
              style={styles.previewIcon}
            />
            <ThemedText
              style={[styles.previewText, { color: theme.textSecondary }]}
            >
              {daysPerWeek === 1
                ? t("createPlan.splitPreview.fullBody")
                : daysPerWeek === 2
                  ? t("createPlan.splitPreview.upperLower")
                  : daysPerWeek === 3
                    ? t("createPlan.splitPreview.pushPullLegs")
                    : daysPerWeek === 4
                      ? t("createPlan.splitPreview.upperLowerX2")
                      : daysPerWeek === 5
                        ? t("createPlan.splitPreview.pushPullLegsUpperLower")
                        : daysPerWeek === 6
                          ? t("createPlan.splitPreview.pushPullLegsX2")
                          : t("createPlan.splitPreview.fullWeek")}
            </ThemedText>
          </View>
        </Animated.View>
      )}

      <Animated.View
        entering={FadeInDown.delay(400).duration(400)}
        style={styles.buttonSection}
      >
        <AnimatedPressable
          onPress={mode === "manual" ? handleCreateManual : handleCreate}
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
          disabled={!isValid || isLoading}
          style={[
            animatedButtonStyle,
            { opacity: isValid && !isLoading ? 1 : 0.5 },
          ]}
          testID="button-create-plan"
        >
          <View style={[styles.button, { backgroundColor: theme.primary }]}>
            {isLoading ? (
              <ActivityIndicator color={theme.onChalk} />
            ) : (
              <ThemedText style={styles.buttonText}>
                {mode === "manual"
                  ? t("plans.createPlan")
                  : t("createPlan.generateNow")}
              </ThemedText>
            )}
          </View>
        </AnimatedPressable>
      </Animated.View>
    </ScrollView>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    content: {
      paddingHorizontal: Spacing.lg,
    },
    section: {
      marginBottom: Spacing["2xl"],
    },
    modeCard: {
      flexDirection: "row",
      alignItems: "center",
      padding: Spacing.lg,
      marginBottom: Spacing.md,
      overflow: "hidden",
    },
    modeCardIcon: {
      marginRight: Spacing.md,
    },
    modeCardTextContainer: {
      flex: 1,
    },
    modeCardTitle: {
      fontSize: 16,
      fontWeight: "600",
      fontFamily: "Archivo_600SemiBold",
      marginBottom: 2,
    },
    modeCardDesc: {
      fontSize: 13,
      lineHeight: 18,
    },
    backRow: {
      marginBottom: Spacing.md,
    },
    backButton: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
    },
    backButtonText: {
      fontSize: 14,
      marginLeft: 2,
    },
    label: {
      fontSize: 17,
      fontWeight: "600",
      fontFamily: "Archivo_600SemiBold",
      marginBottom: Spacing.sm,
    },
    hint: {
      fontSize: 14,
      marginBottom: Spacing.lg,
    },
    input: {
      height: Spacing.inputHeight,
      borderRadius: BorderRadius.sm,
      paddingHorizontal: Spacing.lg,
      fontSize: 16,
      borderWidth: 1,
    },
    pillsContainer: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: Spacing.md,
    },
    dayPill: {
      width: 48,
      height: 48,
      borderRadius: BorderRadius.md,
      alignItems: "center",
      justifyContent: "center",
    },
    dayPillText: {
      fontSize: 18,
      fontWeight: "600",
      fontFamily: "Archivo_600SemiBold",
    },
    dayPillTextSelected: {
      color: c.onChalk,
      fontSize: 18,
      fontWeight: "600",
      fontFamily: "Archivo_600SemiBold",
    },
    previewSection: {
      marginBottom: Spacing["3xl"],
    },
    previewCard: {
      flexDirection: "row",
      alignItems: "center",
      padding: Spacing.lg,
      borderRadius: BorderRadius.md,
    },
    previewIcon: {
      marginRight: Spacing.md,
    },
    previewText: {
      flex: 1,
      fontSize: 14,
      lineHeight: 20,
    },
    buttonSection: {
      marginTop: "auto",
    },
    button: {
      height: Spacing.buttonHeight,
      borderRadius: BorderRadius.full,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonText: {
      color: c.onChalk,
      fontSize: 17,
      fontWeight: "600",
      fontFamily: "Archivo_600SemiBold",
    },
  });
