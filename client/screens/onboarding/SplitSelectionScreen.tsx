import React, { useState, useMemo } from "react";
import { useTranslation } from "react-i18next";
import {
  View,
  StyleSheet,
  Pressable,
  ScrollView,
  Platform,
  Alert,
} from "react-native";
import { Feather } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  FadeInDown,
} from "react-native-reanimated";
import { useNavigation, CommonActions } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";

import { BrandLogo } from "@/components/brand/BrandLogo";
import { OnboardingHeading } from "@/components/onboarding/OnboardingHeading";
import { ThemedText } from "@/components/ThemedText";
import { OnboardingFooter } from "@/components/onboarding/OnboardingFooter";
import { HEVY } from "@/constants/hevyLayout";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius, Colors } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { OnboardingStackParamList } from "@/navigation/OnboardingStackNavigator";
import { screenHeaderSafeAreaStyle } from "@/lib/paddingTopUnderHeader";
import { useOnboarding } from "@/context/OnboardingContext";
import {
  setOnboardingComplete,
  setUserPreferences,
  saveWorkoutPlan,
} from "@/lib/storage";
import { scheduleDataSync } from "@/lib/dataSync";
import {
  createPlanInstantly,
  refinePlanInBackground,
} from "@/lib/planRefinement";
import { toast } from "@/lib/toast";
import {
  getRecommendedSplit,
  SPLIT_OPTIONS,
  type SplitOption,
} from "@/lib/onboardingUtils";
import { resetToRootMain } from "@/lib/navigationHelpers";
import { hapticLight, hapticSuccess, hapticError } from "@/lib/safeHaptics";
import { translateDayName as translateDayLabel } from "@/lib/dayNameLabel";

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);
const isWeb = Platform.OS === "web";
const CardShell = isWeb ? View : Animated.View;
const PreviewShell = isWeb ? View : Animated.View;

function SplitCard({
  split,
  selected,
  disabled,
  recommended,
  onPress,
  index,
}: {
  split: SplitOption;
  selected: boolean;
  disabled: boolean;
  recommended: boolean;
  onPress: () => void;
  index: number;
}) {
  const { t } = useTranslation();
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    if (!disabled) {
      scale.value = withSpring(0.98, { damping: 15, stiffness: 200 });
    }
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 200 });
  };

  const dayLine = split.days
    .map((day) => translateDayLabel(t, day))
    .join(" · ");

  return (
    <CardShell
      {...(isWeb
        ? {}
        : { entering: FadeInDown.delay(100 + index * 80).duration(400) })}
    >
      <AnimatedPressable
        onPress={onPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        disabled={disabled}
        accessibilityRole="radio"
        accessibilityState={{ checked: selected, disabled }}
        style={[
          animatedStyle,
          styles.splitCard,
          {
            // Same answer row as every other onboarding step: filled, chalk
            // ring when chosen. Unavailable splits say why instead of fading.
            backgroundColor: theme.chipIdle,
            borderColor: selected ? theme.primary : "transparent",
          },
        ]}
        testID={`button-split-${split.id}`}
      >
        <View style={styles.splitInfo}>
          <View style={styles.splitTitleRow}>
            <ThemedText
              style={[
                styles.splitName,
                disabled && { color: theme.textSecondary },
              ]}
            >
              {t(`onboarding.splitOptions.${split.id}.name`, {
                defaultValue: split.name,
              })}
            </ThemedText>
            {recommended ? (
              <View
                style={[
                  styles.recommendedBadge,
                  { borderColor: theme.controlOutline },
                ]}
              >
                <ThemedText style={styles.recommendedBadgeText}>
                  {t("onboarding.recommended", { defaultValue: "Recommended" })}
                </ThemedText>
              </View>
            ) : null}
          </View>
          <ThemedText
            style={[styles.splitDescription, { color: theme.textSecondary }]}
          >
            {disabled
              ? t("onboarding.splitMinDays", {
                  count: split.minDays,
                  defaultValue: "From {{count}} training days a week",
                })
              : t(`onboarding.splitOptions.${split.id}.description`, {
                  defaultValue: split.description,
                })}
          </ThemedText>
          {/* One-day rotations ("Ganzkörper") would only repeat the name. */}
          {!disabled && split.days.length > 1 ? (
            <ThemedText
              style={[styles.splitDays, { color: theme.textSecondary }]}
            >
              {dayLine}
            </ThemedText>
          ) : null}
        </View>
        {!disabled ? (
          <View
            style={[
              styles.radioOuter,
              selected
                ? { backgroundColor: theme.primary, borderColor: theme.primary }
                : { borderColor: theme.controlOutline },
            ]}
          >
            {selected ? (
              <Feather name="check" size={14} color={theme.onChalk} />
            ) : null}
          </View>
        ) : null}
      </AnimatedPressable>
    </CardShell>
  );
}

export default function SplitSelectionScreen() {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const navigation =
    useNavigation<NativeStackNavigationProp<OnboardingStackParamList>>();
  const { state, getPreferences } = useOnboarding();

  const recommendedSplitId = getRecommendedSplit(
    state.fitnessLevel,
    state.workoutDaysPerWeek,
    state.fitnessGoals,
  );

  // Pre-select the recommended split so inexperienced users can just tap "Create Plan"
  const [selectedSplit, setSelectedSplit] = useState<string | null>(
    recommendedSplitId,
  );
  const [isLoading, setIsLoading] = useState(false);

  const handleSplitSelect = (splitId: string) => {
    hapticLight();
    setSelectedSplit(splitId);
  };

  /** Marks onboarding done and lands the user on the main app. */
  const finishToMain = async () => {
    await setOnboardingComplete(true);
    scheduleDataSync();
    if (!resetToRootMain()) {
      navigation.getParent()?.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: "Main" }],
        }),
      );
    }
  };

  const handleContinue = async () => {
    if (!selectedSplit) return;

    setIsLoading(true);
    try {
      await setUserPreferences(getPreferences());

      // Template-first: the deterministic generator already answers these
      // inputs well, so the plan is built locally and instantly instead of
      // holding the last onboarding screen open for up to 75s waiting on a
      // model. The AI then improves it in the background.
      const input = {
        frequency: state.workoutDaysPerWeek,
        experience: state.fitnessLevel ?? "beginner",
        goal: state.fitnessGoals[0] ?? "build_muscle",
        equipment: state.equipment,
        focusMuscles: state.focusMuscles,
        splitId: selectedSplit,
        commitments: state.weeklyCommitments,
        avoidExercises: state.avoidExercises,
      } as const;

      const plan = createPlanInstantly(input);
      await saveWorkoutPlan(plan);

      // Detached on purpose: onboarding finishes now, and the refinement lands
      // later (or never) without anyone waiting on it.
      void refinePlanInBackground(plan.id, input, plan.lastModified, () => {
        toast.success(t("plans.refinedByAi"));
      });
      hapticSuccess();
      await finishToMain();
    } catch (error) {
      // Never leave the user stranded at the end of onboarding with a silent
      // failure — they answered eight screens to get here. Explain it and
      // always offer a way forward (retry, or continue and create a plan later
      // from the Plans screen).
      console.error("Onboarding plan creation failed:", error);
      hapticError();
      Alert.alert(
        t("onboarding.planFailedTitle"),
        t("onboarding.planFailedMessage"),
        [
          {
            text: t("onboarding.planFailedRetry"),
            onPress: () => void handleContinue(),
          },
          {
            text: t("onboarding.planFailedSkip"),
            style: "cancel",
            onPress: () => void finishToMain(),
          },
        ],
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleBack = () => {
    navigation.goBack();
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.iron }]}>
      <ScrollView
        style={styles.scrollView}
        contentContainerStyle={[
          styles.content,
          {
            ...screenHeaderSafeAreaStyle(insets.top),
            paddingBottom: insets.bottom + Spacing.xl + 100,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <BrandLogo height={36} style={{ marginBottom: Spacing.lg }} />
        <Animated.View entering={FadeInDown.duration(400)}>
          <OnboardingHeading
            title={t("onboarding.splitTitle")}
            subtitle={t("onboarding.splitSubtitle", {
              days: state.workoutDaysPerWeek,
            })}
          />
        </Animated.View>

        <View style={styles.optionsContainer}>
          {SPLIT_OPTIONS.map((split, index) => (
            <SplitCard
              key={split.id}
              split={split}
              selected={selectedSplit === split.id}
              disabled={split.minDays > state.workoutDaysPerWeek}
              recommended={
                split.id === recommendedSplitId &&
                split.minDays <= state.workoutDaysPerWeek
              }
              onPress={() => handleSplitSelect(split.id)}
              index={index}
            />
          ))}
        </View>

        {selectedSplit ? (
          <PreviewShell
            {...(isWeb ? {} : { entering: FadeInDown.duration(300) })}
            style={styles.previewSection}
          >
            <ThemedText
              style={[styles.previewTitle, { color: theme.textSecondary }]}
            >
              {t("onboarding.splitSchedule").toUpperCase()}
            </ThemedText>
            <View
              style={[styles.previewCard, { backgroundColor: theme.chipIdle }]}
            >
              {(() => {
                const split = SPLIT_OPTIONS.find((s) => s.id === selectedSplit);
                if (!split) return null;
                const rawDays: string[] = [];
                for (let i = 0; i < state.workoutDaysPerWeek; i++) {
                  rawDays.push(split.days[i % split.days.length]);
                }
                const totalFb = rawDays.filter((d) => d === "Full Body").length;
                let fbIdx = 0;
                const displayDays = rawDays.map((d) => {
                  if (d === "Full Body") {
                    const label =
                      totalFb > 1
                        ? `Full Body ${["A", "B", "C"][fbIdx % 3]}`
                        : "Full Body";
                    fbIdx++;
                    return label;
                  }
                  return d;
                });
                return displayDays.map((day, i) => (
                  <View key={i} style={styles.previewDay}>
                    <ThemedText
                      style={[
                        styles.previewDayNumberText,
                        { color: theme.textSecondary },
                      ]}
                    >
                      {i + 1}
                    </ThemedText>
                    <ThemedText style={styles.previewDayName}>
                      {translateDayLabel(t, day)}
                    </ThemedText>
                  </View>
                ));
              })()}
            </View>
          </PreviewShell>
        ) : null}
      </ScrollView>

      <View
        style={[
          styles.bottomBar,
          {
            backgroundColor: theme.backgroundRoot,
            paddingBottom: insets.bottom + Spacing.lg,
          },
        ]}
      >
        <OnboardingFooter
          onBack={handleBack}
          onNext={handleContinue}
          nextLabel={t("onboarding.splitCreatePlan")}
          disabled={!selectedSplit}
          loading={isLoading}
          loadingLabel={t("onboarding.splitCreatingPlan")}
        />
      </View>
    </View>
  );
}

const makeStyles = (c: Palette) =>
  StyleSheet.create({
    container: {
      flex: 1,
    },
    scrollView: {
      flex: 1,
    },
    content: {
      paddingHorizontal: Spacing.lg,
    },
    title: {
      fontSize: 28,
      lineHeight: 36,
      fontWeight: "700",
      fontFamily: "Oswald_700Bold",
      textAlign: "center",
      marginBottom: Spacing.md,
    },
    subtitle: {
      fontSize: 15,
      textAlign: "center",
      marginBottom: Spacing["2xl"],
    },
    optionsContainer: {
      gap: Spacing.sm,
    },
    splitCard: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.md,
      paddingVertical: Spacing.md + 2,
      paddingHorizontal: Spacing.lg,
      borderRadius: BorderRadius.lg,
      borderWidth: 2,
    },
    splitTitleRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: Spacing.sm,
    },
    recommendedBadge: {
      borderWidth: 1,
      borderRadius: BorderRadius.full,
      paddingHorizontal: Spacing.sm,
      paddingVertical: 2,
    },
    recommendedBadgeText: {
      fontSize: 12,
      lineHeight: 16,
      fontWeight: "600",
    },
    splitInfo: {
      flex: 1,
      gap: 2,
    },
    splitName: {
      fontSize: 17,
      lineHeight: 22,
      fontWeight: "600",
    },
    splitDescription: {
      fontSize: 14,
      lineHeight: 19,
    },
    splitDays: {
      fontSize: 13,
      lineHeight: 18,
      marginTop: 2,
    },
    radioOuter: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 1.5,
      alignItems: "center",
      justifyContent: "center",
    },
    previewSection: {
      marginTop: Spacing["2xl"],
    },
    previewTitle: {
      fontSize: 13,
      fontWeight: "600",
      letterSpacing: 1,
      marginBottom: Spacing.sm,
    },
    previewCard: {
      padding: Spacing.lg,
      borderRadius: BorderRadius.lg,
      gap: Spacing.sm,
    },
    previewDay: {
      flexDirection: "row",
      alignItems: "center",
    },
    previewDayNumberText: {
      width: 24,
      fontSize: 15,
      fontFamily: "IBMPlexMono_500Medium",
    },
    previewDayName: {
      fontSize: 15,
      fontWeight: "500",
    },
    bottomBar: {
      position: "absolute",
      bottom: 0,
      left: 0,
      right: 0,
      paddingHorizontal: Spacing.lg,
      paddingTop: Spacing.lg,
    },
    backButton: {
      height: Spacing.buttonHeight,
      paddingHorizontal: Spacing["2xl"],
      borderRadius: BorderRadius.full,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      backgroundColor: c.ironElevated2,
    },
    backButtonText: {
      fontSize: 17,
      fontWeight: "600",
      fontFamily: "Oswald_600SemiBold",
    },
    continueButtonContainer: {
      flex: 1,
    },
    continueButton: {
      height: Spacing.buttonHeight,
      borderRadius: BorderRadius.full,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonText: {
      color: c.onChalk,
      fontSize: 17,
      fontWeight: "600",
      fontFamily: "Oswald_600SemiBold",
    },
    loadingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: Spacing.sm,
    },
  });
