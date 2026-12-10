import React, { useState, useMemo, useEffect, useCallback, useRef, useLayoutEffect } from "react";
import {
  View,
  StyleSheet,
  FlatList,
  Pressable,
  TextInput,
  Modal,
  ScrollView,
  ActivityIndicator,
  Alert,
  Dimensions,
  ViewToken,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useHeaderHeight } from "@react-navigation/elements";
import { useNavigation } from "@react-navigation/native";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { Feather } from "@expo/vector-icons";
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  FadeInDown,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";
import { useTranslation } from "react-i18next";
import { ThemedText } from "@/components/ThemedText";
import { useTheme } from "@/hooks/useTheme";
import { Spacing, BorderRadius, Colors } from "@/constants/theme";
import type { Palette } from "@/constants/palettes";
import { PanelFill, panelFrame } from "@/components/surface/Panel";
import { paddingTopUnderHeader } from "@/lib/paddingTopUnderHeader";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { getWorkoutHistory, WorkoutSession } from "@/lib/storage";
import { prewarmExerciseMedia } from "@/services/exerciseMedia";
import ExerciseDetailModal from "@/components/ExerciseDetailModal";
import { getApiUrl } from "@/lib/query-client";
import { useExerciseCatalog } from "@/hooks/useExerciseCatalog";
import { ServerExerciseThumb } from "@/components/ServerExerciseThumb";
import { getExerciseDisplayName } from "@/lib/exerciseDisplayName";
import { exerciseHistory } from "@/lib/exerciseHistory";
import { formatKg } from "@/lib/formatWeight";
import { formatVolume } from "@/lib/strengthProgress";
import { translateMuscleGroup, translateEquipment, isMobilityExercise, broadMuscleGroup } from "@/lib/exerciseTaxonomy";
import { searchExercises, searchExercisesDetailed } from "@shared/exerciseSearch";
import {
  CUSTOM_EXERCISES_KEY,
  isTimedExercise,
  loadCustomExercises as loadStoredCustomExercises,
  loadMeasureOverrides,
  renameCustomExercise,
  setMeasureOverride,
} from "@/lib/customExercises";
import { confirmAlert } from "@/lib/confirmAlert";
import { toast } from "@/lib/toast";
import { scheduleDataSync } from "@/lib/dataSync";

const SCREEN_WIDTH = Dimensions.get("window").width;

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

interface ExerciseItem {
  id: string;
  name: string;
  /** German display name from exercise_translations; canonical `name` stays English for matching/history. */
  nameDe?: string;
  muscleGroup: string;
  equipment: string;
  isCustom?: boolean;
}

interface APIExercise {
  name: string;
  force: string;
  level: string;
  mechanic: string;
  equipment: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  instructions: string[];
  category: string;
}

// The key lives with the shared custom-exercise store now.

const EXERCISE_LIBRARY: ExerciseItem[] = [
  { id: "1", name: "Bench Press", muscleGroup: "Chest", equipment: "Barbell" },
  { id: "2", name: "Incline Dumbbell Press", muscleGroup: "Chest", equipment: "Dumbbells" },
  { id: "3", name: "Decline Bench Press", muscleGroup: "Chest", equipment: "Barbell" },
  { id: "4", name: "Cable Flyes", muscleGroup: "Chest", equipment: "Cable" },
  { id: "5", name: "Push-ups", muscleGroup: "Chest", equipment: "Bodyweight" },
  { id: "6", name: "Dumbbell Flyes", muscleGroup: "Chest", equipment: "Dumbbells" },
  { id: "7", name: "Chest Dips", muscleGroup: "Chest", equipment: "Bodyweight" },
  { id: "8", name: "Machine Chest Press", muscleGroup: "Chest", equipment: "Machine" },
  { id: "9", name: "Pec Deck", muscleGroup: "Chest", equipment: "Machine" },
  { id: "10", name: "Landmine Press", muscleGroup: "Chest", equipment: "Barbell" },
  { id: "11", name: "Squat", muscleGroup: "Legs", equipment: "Barbell" },
  { id: "12", name: "Front Squat", muscleGroup: "Legs", equipment: "Barbell" },
  { id: "13", name: "Leg Press", muscleGroup: "Legs", equipment: "Machine" },
  { id: "14", name: "Lunges", muscleGroup: "Legs", equipment: "Dumbbells" },
  { id: "15", name: "Bulgarian Split Squat", muscleGroup: "Legs", equipment: "Dumbbells" },
  { id: "16", name: "Leg Extension", muscleGroup: "Legs", equipment: "Machine" },
  { id: "17", name: "Leg Curl", muscleGroup: "Legs", equipment: "Machine" },
  { id: "18", name: "Romanian Deadlift", muscleGroup: "Legs", equipment: "Barbell" },
  { id: "19", name: "Goblet Squat", muscleGroup: "Legs", equipment: "Dumbbells" },
  { id: "20", name: "Hack Squat", muscleGroup: "Legs", equipment: "Machine" },
  { id: "21", name: "Step-ups", muscleGroup: "Legs", equipment: "Dumbbells" },
  { id: "22", name: "Hip Thrust", muscleGroup: "Legs", equipment: "Barbell" },
  { id: "23", name: "Calf Raises", muscleGroup: "Legs", equipment: "Machine" },
  { id: "24", name: "Seated Calf Raises", muscleGroup: "Legs", equipment: "Machine" },
  { id: "25", name: "Deadlift", muscleGroup: "Back", equipment: "Barbell" },
  { id: "26", name: "Sumo Deadlift", muscleGroup: "Back", equipment: "Barbell" },
  { id: "27", name: "Barbell Rows", muscleGroup: "Back", equipment: "Barbell" },
  { id: "28", name: "Pendlay Rows", muscleGroup: "Back", equipment: "Barbell" },
  { id: "29", name: "Dumbbell Rows", muscleGroup: "Back", equipment: "Dumbbells" },
  { id: "30", name: "Lat Pulldown", muscleGroup: "Back", equipment: "Cable" },
  { id: "31", name: "Pull-ups", muscleGroup: "Back", equipment: "Bodyweight" },
  { id: "32", name: "Chin-ups", muscleGroup: "Back", equipment: "Bodyweight" },
  { id: "33", name: "Seated Cable Row", muscleGroup: "Back", equipment: "Cable" },
  { id: "34", name: "T-Bar Row", muscleGroup: "Back", equipment: "Barbell" },
  { id: "35", name: "Machine Row", muscleGroup: "Back", equipment: "Machine" },
  { id: "36", name: "Straight Arm Pulldown", muscleGroup: "Back", equipment: "Cable" },
  { id: "37", name: "Shrugs", muscleGroup: "Back", equipment: "Dumbbells" },
  { id: "38", name: "Hyperextensions", muscleGroup: "Back", equipment: "Bodyweight" },
  { id: "39", name: "Overhead Press", muscleGroup: "Shoulders", equipment: "Barbell" },
  { id: "40", name: "Dumbbell Shoulder Press", muscleGroup: "Shoulders", equipment: "Dumbbells" },
  { id: "41", name: "Arnold Press", muscleGroup: "Shoulders", equipment: "Dumbbells" },
  { id: "42", name: "Lateral Raises", muscleGroup: "Shoulders", equipment: "Dumbbells" },
  { id: "43", name: "Cable Lateral Raises", muscleGroup: "Shoulders", equipment: "Cable" },
  { id: "44", name: "Front Raises", muscleGroup: "Shoulders", equipment: "Dumbbells" },
  { id: "45", name: "Face Pulls", muscleGroup: "Shoulders", equipment: "Cable" },
  { id: "46", name: "Reverse Flyes", muscleGroup: "Shoulders", equipment: "Dumbbells" },
  { id: "47", name: "Upright Rows", muscleGroup: "Shoulders", equipment: "Barbell" },
  { id: "48", name: "Machine Shoulder Press", muscleGroup: "Shoulders", equipment: "Machine" },
  { id: "49", name: "Push Press", muscleGroup: "Shoulders", equipment: "Barbell" },
  { id: "50", name: "Bicep Curls", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "51", name: "Barbell Curls", muscleGroup: "Arms", equipment: "Barbell" },
  { id: "52", name: "Hammer Curls", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "53", name: "Preacher Curls", muscleGroup: "Arms", equipment: "Barbell" },
  { id: "54", name: "Concentration Curls", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "55", name: "Cable Curls", muscleGroup: "Arms", equipment: "Cable" },
  { id: "56", name: "Incline Dumbbell Curls", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "57", name: "Spider Curls", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "58", name: "Tricep Pushdowns", muscleGroup: "Arms", equipment: "Cable" },
  { id: "59", name: "Skull Crushers", muscleGroup: "Arms", equipment: "Barbell" },
  { id: "60", name: "Overhead Tricep Extension", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "61", name: "Tricep Dips", muscleGroup: "Arms", equipment: "Bodyweight" },
  { id: "62", name: "Close Grip Bench Press", muscleGroup: "Arms", equipment: "Barbell" },
  { id: "63", name: "Diamond Push-ups", muscleGroup: "Arms", equipment: "Bodyweight" },
  { id: "64", name: "Tricep Kickbacks", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "65", name: "Rope Pushdowns", muscleGroup: "Arms", equipment: "Cable" },
  { id: "66", name: "Wrist Curls", muscleGroup: "Arms", equipment: "Dumbbells" },
  { id: "67", name: "Crunches", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "68", name: "Plank", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "69", name: "Russian Twists", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "70", name: "Leg Raises", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "71", name: "Hanging Leg Raises", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "72", name: "Ab Wheel Rollout", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "73", name: "Cable Crunches", muscleGroup: "Core", equipment: "Cable" },
  { id: "74", name: "Mountain Climbers", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "75", name: "Dead Bug", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "76", name: "Bird Dog", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "77", name: "Side Plank", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "78", name: "Bicycle Crunches", muscleGroup: "Core", equipment: "Bodyweight" },
  { id: "79", name: "Kettlebell Swings", muscleGroup: "Full Body", equipment: "Kettlebell" },
  { id: "80", name: "Clean and Press", muscleGroup: "Full Body", equipment: "Barbell" },
  { id: "81", name: "Thrusters", muscleGroup: "Full Body", equipment: "Barbell" },
  { id: "82", name: "Burpees", muscleGroup: "Full Body", equipment: "Bodyweight" },
  { id: "83", name: "Box Jumps", muscleGroup: "Full Body", equipment: "Bodyweight" },
  { id: "84", name: "Battle Ropes", muscleGroup: "Full Body", equipment: "Cable" },
  { id: "85", name: "Farmers Walk", muscleGroup: "Full Body", equipment: "Dumbbells" },
];

const MUSCLE_GROUPS = ["All", "Chest", "Back", "Shoulders", "Legs", "Arms", "Core", "Full Body"];
// Browse filter adds "Mobility" (a name-derived stretch category) — NOT offered
// in the create-custom-exercise modal, which only uses real muscle groups.
const FILTER_GROUPS = [...MUSCLE_GROUPS, "Mobility"];
const EQUIPMENT_OPTIONS = ["Barbell", "Dumbbells", "Cable", "Machine", "Bodyweight", "Kettlebell", "Other"];

function FilterChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);

  return (
    <Pressable
      onPress={onPress}
      style={[
        styles.filterChip,
        {
          backgroundColor: selected
            ? theme.primary
            : theme.chipIdle,
        },
      ]}
    >
      <ThemedText
        style={[
          styles.filterChipText,
          { color: selected ? theme.onChalk : theme.text },
        ]}
      >
        {label}
      </ThemedText>
    </Pressable>
  );
}


function ExerciseCardBase({
  exercise,
  index,
  onLongPress,
  onPress,
  onDetailPress,
}: {
  exercise: ExerciseItem;
  index: number;
  onLongPress?: () => void;
  onPress?: () => void;
  onDetailPress?: () => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, i18n } = useTranslation();
  const scale = useSharedValue(1);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ scale: scale.value }],
  }));

  const handlePressIn = () => {
    scale.value = withSpring(0.98, { damping: 15, stiffness: 200 });
  };

  const handlePressOut = () => {
    scale.value = withSpring(1, { damping: 15, stiffness: 200 });
  };

  const handlePress = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    onPress?.();
  };

  return (
    <Animated.View
      entering={FadeInDown.delay(Math.min(index * 20, 200)).duration(250)}
    >
      <AnimatedPressable
        onPress={handlePress}
        onLongPress={onLongPress}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        style={[
          animatedStyle,
          styles.exerciseRow,
          index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline },
        ]}
        testID={`card-exercise-${exercise.id}`}
      >
        {/* A list row, not a grid tile: 1 000+ exercises are scanned by
            name, and a two-column grid of centred cards showed four per
            screen. Thumbnail opens the demo, the row opens the history. */}
        <ServerExerciseThumb
          exerciseName={exercise.name}
          style={styles.rowThumb}
          onPress={onDetailPress}
          testID={`thumb-server-${exercise.id}`}
        />
        <View style={styles.rowText}>
          <ThemedText style={styles.exerciseName} numberOfLines={2}>
            {getExerciseDisplayName(exercise, i18n.language)}
          </ThemedText>
          <ThemedText style={[styles.rowMeta, { color: theme.textSecondary }]} numberOfLines={1}>
            {translateMuscleGroup(t, exercise.muscleGroup)} · {translateEquipment(t, exercise.equipment)}
            {exercise.isCustom ? ` · ${t("exercisesScreen.createModal.customBadge")}` : ""}
          </ThemedText>
        </View>
      </AnimatedPressable>
    </Animated.View>
  );
}

/**
 * Memoised: the list re-renders on every keystroke in the search field and on
 * every filter tap, and without this each of the ~12 visible cards re-rendered
 * with its image. The props are primitives plus stable callbacks, so a shallow
 * compare is exactly right here.
 */
const ExerciseCard = React.memo(ExerciseCardBase);


function CreateExerciseModal({
  visible,
  initialName = "",
  onClose,
  onSave,
}: {
  visible: boolean;
  /** Prefills the name, e.g. with a search that found nothing. */
  initialName?: string;
  onClose: () => void;
  onSave: (exercise: Omit<ExerciseItem, "id">) => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [name, setName] = useState("");
  useEffect(() => {
    if (visible && initialName) setName(initialName);
  }, [visible, initialName]);
  const [muscleGroup, setMuscleGroup] = useState("Chest");
  const [equipment, setEquipment] = useState("Barbell");

  const handleSave = () => {
    if (name.trim()) {
      onSave({ name: name.trim(), muscleGroup, equipment, isCustom: true });
      setName("");
      setMuscleGroup("Chest");
      setEquipment("Barbell");
      onClose();
    }
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { backgroundColor: theme.backgroundDefault, paddingBottom: insets.bottom + Spacing.lg }]}>
          <View style={styles.modalHeader}>
            <ThemedText style={styles.modalTitle}>{t("exercisesScreen.createModal.title")}</ThemedText>
            <Pressable onPress={onClose}>
              <Feather name="x" size={24} color={theme.text} />
            </Pressable>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag" showsVerticalScrollIndicator={false}>
            <View style={styles.formGroup}>
              <ThemedText style={[styles.formLabel, { color: theme.textSecondary }]}>
                {t("exercisesScreen.createModal.nameLabel")}
              </ThemedText>
              <TextInput
                returnKeyType="done"
                clearButtonMode="while-editing"
                style={[styles.textInput, { backgroundColor: theme.backgroundSecondary, color: theme.text }]}
                value={name}
                onChangeText={setName}
                placeholder={t("exercisesScreen.customExercisePlaceholder")}
                placeholderTextColor={theme.textSecondary}
                testID="input-exercise-name"
              />
            </View>

            <View style={styles.formGroup}>
              <ThemedText style={[styles.formLabel, { color: theme.textSecondary }]}>
                {t("exercisesScreen.createModal.muscleGroupLabel")}
              </ThemedText>
              <View style={styles.optionsGrid}>
                {MUSCLE_GROUPS.filter(g => g !== "All").map((group) => (
                  <Pressable
                    key={group}
                    onPress={() => setMuscleGroup(group)}
                    style={[
                      styles.optionChip,
                      {
                        backgroundColor: muscleGroup === group ? theme.primary : theme.backgroundSecondary,
                      },
                    ]}
                  >
                    <ThemedText
                      style={[
                        styles.optionChipText,
                        { color: muscleGroup === group ? theme.onChalk : theme.text },
                      ]}
                    >
                      {translateMuscleGroup(t, group)}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>

            <View style={styles.formGroup}>
              <ThemedText style={[styles.formLabel, { color: theme.textSecondary }]}>
                {t("exercisesScreen.createModal.equipmentLabel")}
              </ThemedText>
              <View style={styles.optionsGrid}>
                {EQUIPMENT_OPTIONS.map((equip) => (
                  <Pressable
                    key={equip}
                    onPress={() => setEquipment(equip)}
                    style={[
                      styles.optionChip,
                      {
                        backgroundColor: equipment === equip ? theme.primary : theme.backgroundSecondary,
                      },
                    ]}
                  >
                    <ThemedText
                      style={[
                        styles.optionChipText,
                        { color: equipment === equip ? theme.onChalk : theme.text },
                      ]}
                    >
                      {translateEquipment(t, equip)}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            </View>
          </ScrollView>

          <Pressable
            onPress={handleSave}
            style={[styles.saveButton, { opacity: name.trim() ? 1 : 0.5 }]}
            disabled={!name.trim()}
            testID="button-save-exercise"
          >
            <ThemedText style={styles.saveButtonText}>{t("exercisesScreen.createModal.createButton")}</ThemedText>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

function APISearchModal({
  visible,
  onClose,
  onSelect,
}: {
  visible: boolean;
  onClose: () => void;
  onSelect: (exercise: Omit<ExerciseItem, "id">) => void;
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const [searchQuery, setSearchQuery] = useState("");
  const [results, setResults] = useState<APIExercise[]>([]);
  const [loading, setLoading] = useState(false);
  const [allExercises, setAllExercises] = useState<APIExercise[]>([]);

  useEffect(() => {
    if (visible && allExercises.length === 0) {
      fetchExercises();
    }
  }, [visible]);

  const fetchExercises = async () => {
    setLoading(true);
    try {
      const response = await fetch(
        "https://raw.githubusercontent.com/yuhonas/free-exercise-db/main/dist/exercises.json"
      );
      const data = await response.json();
      setAllExercises(data);
      setResults(data.slice(0, 20));
    } catch (error) {
      console.error("Error fetching exercises:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (searchQuery.trim() && allExercises.length > 0) {
      const ranked = searchExercises(
        allExercises,
        searchQuery,
        (ex) => [ex.name],
        (ex) => ex.primaryMuscles,
      ).slice(0, 30);
      setResults(ranked);
    } else if (allExercises.length > 0) {
      setResults(allExercises.slice(0, 20));
    }
  }, [searchQuery, allExercises]);

  const mapMuscleGroup = (muscles: string[]): string => {
    const muscle = muscles[0]?.toLowerCase() || "";
    if (muscle.includes("chest") || muscle.includes("pectorals")) return "Chest";
    if (muscle.includes("back") || muscle.includes("lats") || muscle.includes("traps")) return "Back";
    if (muscle.includes("shoulder") || muscle.includes("delt")) return "Shoulders";
    if (muscle.includes("quad") || muscle.includes("hamstring") || muscle.includes("glute") || muscle.includes("calf")) return "Legs";
    if (muscle.includes("bicep") || muscle.includes("tricep") || muscle.includes("forearm")) return "Arms";
    if (muscle.includes("ab") || muscle.includes("core") || muscle.includes("oblique")) return "Core";
    return "Full Body";
  };

  const mapEquipment = (equip: string | null): string => {
    if (!equip) return "Bodyweight";
    const e = equip.toLowerCase();
    if (e.includes("barbell")) return "Barbell";
    if (e.includes("dumbbell")) return "Dumbbells";
    if (e.includes("cable")) return "Cable";
    if (e.includes("machine")) return "Machine";
    if (e.includes("kettlebell")) return "Kettlebell";
    if (e === "body only" || e === "body weight") return "Bodyweight";
    return "Other";
  };

  const handleSelect = (exercise: APIExercise) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelect({
      name: exercise.name,
      muscleGroup: mapMuscleGroup(exercise.primaryMuscles),
      equipment: mapEquipment(exercise.equipment),
      isCustom: true,
    });
    onClose();
  };

  return (
    <Modal visible={visible} animationType="slide" transparent>
      <View style={styles.modalOverlay}>
        <View style={[styles.modalContent, { backgroundColor: theme.backgroundDefault, paddingBottom: insets.bottom + Spacing.lg }]}>
          <View style={styles.modalHeader}>
            <ThemedText style={styles.modalTitle}>Search Exercise Database</ThemedText>
            <Pressable onPress={onClose}>
              <Feather name="x" size={24} color={theme.text} />
            </Pressable>
          </View>

          <View style={[styles.apiSearchContainer, { backgroundColor: theme.backgroundSecondary }]}>
            <Feather name="search" size={20} color={theme.textSecondary} />
            <TextInput
              clearButtonMode="while-editing"
              returnKeyType="search"
              autoCorrect={false}
              autoCapitalize="none"
              style={[styles.apiSearchInput, { color: theme.text }]}
              value={searchQuery}
              onChangeText={setSearchQuery}
              placeholder={t("exercisesScreen.searchPlaceholder")}
              placeholderTextColor={theme.textSecondary}
              testID="input-api-search"
            />
          </View>

          <ThemedText style={[styles.apiSubtitle, { color: theme.textSecondary }]}>
            Tap an exercise to add it to your library
          </ThemedText>

          {loading ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color={theme.primary} />
              <ThemedText style={{ marginTop: Spacing.md, color: theme.textSecondary }}>
                Loading exercise database...
              </ThemedText>
            </View>
          ) : (
            <FlatList
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="on-drag"
              data={results}
              keyExtractor={(item, index) => `${item.name}-${index}`}
              renderItem={({ item }) => (
                <Pressable
                  onPress={() => handleSelect(item)}
                  style={[styles.apiResultItem, { backgroundColor: theme.backgroundSecondary }]}
                >
                  <View style={styles.apiResultInfo}>
                    <ThemedText style={styles.apiResultName}>{item.name}</ThemedText>
                    <ThemedText style={[styles.apiResultMeta, { color: theme.textSecondary }]}>
                      {item.primaryMuscles.join(", ")} • {item.equipment || "Bodyweight"}
                    </ThemedText>
                  </View>
                  <Feather name="plus-circle" size={24} color={theme.primary} />
                </Pressable>
              )}
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.apiResultsList}
            />
          )}
        </View>
      </View>
    </Modal>
  );
}

interface ExerciseStats {
  totalSessions: number;
  totalSets: number;
  totalReps: number;
  totalVolume: number;
  bestSet: { weight: number; reps: number; volume: number } | null;
  recentSessions: { date: string; volume: number; sets: number }[];
  volumeTrend: number;
}

function ExerciseProgressModal({
  visible,
  exercise,
  onClose,
  history,
}: {
  visible: boolean;
  exercise: ExerciseItem | null;
  onClose: () => void;
  history: WorkoutSession[];
}) {
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, i18n } = useTranslation();
  const insets = useSafeAreaInsets();

  const data = useMemo(
    () => (exercise ? exerciseHistory(history, exercise.name) : null),
    [exercise, history],
  );

  if (!exercise) return null;

  const lang = i18n.language;
  const shortDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang, { day: "numeric", month: "short" });
  const setText = (w: number, r: number) =>
    data?.repsOnly || w <= 0 ? `${r} ${t("activeWorkout.repsUnit")}` : `${formatKg(w)} kg × ${r}`;

  // Last 12 sessions; bars scaled over their own range so a 5 kg gain on a
  // 100 kg lift is visible instead of every bar sitting near the top.
  const chart = data ? data.sessions.slice(-12) : [];
  const values = chart.map((s) => s.metric);
  const lo = Math.min(...values);
  const hi = Math.max(...values);
  const barHeight = (v: number) => (hi === lo ? 0.6 : 0.2 + (0.8 * (v - lo)) / (hi - lo));
  const delta = chart.length >= 2 ? chart[chart.length - 1].metric - chart[0].metric : 0;
  const deltaText =
    delta === 0
      ? null
      : t("exercisesScreen.progressModal.since", {
          delta: `${delta > 0 ? "+" : "−"}${data?.repsOnly ? `${Math.abs(delta)} ${t("activeWorkout.repsUnit")}` : `${formatKg(Math.abs(delta))} kg`}`,
          date: shortDate(chart[0].date),
        });

  return (
    <Modal visible={visible} animationType="slide" transparent onRequestClose={onClose}>
      <View style={styles.modalOverlay}>
        <View
          style={[
            styles.progressModalContent,
            { backgroundColor: theme.backgroundDefault, paddingBottom: insets.bottom + Spacing.lg },
          ]}
        >
          <View style={styles.historyHeader}>
            <ServerExerciseThumb exerciseName={exercise.name} style={styles.historyThumb} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <ThemedText style={styles.historyTitle} numberOfLines={2}>
                {getExerciseDisplayName(exercise, lang)}
              </ThemedText>
              <ThemedText style={[styles.progressSubtitle, { color: theme.textSecondary }]} numberOfLines={1}>
                {translateMuscleGroup(t, exercise.muscleGroup)} · {translateEquipment(t, exercise.equipment)}
              </ThemedText>
            </View>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              style={[styles.historyClose, { backgroundColor: theme.chipIdle }]}
              testID="button-close-progress-modal"
              accessibilityLabel={t("exercisesScreen.progressModal.close")}
            >
              <Feather name="x" size={18} color={theme.text} />
            </Pressable>
          </View>

          {data ? (
            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ gap: Spacing.xl }}>
              {/* The record first: it is what someone opening a lift wants. */}
              <View>
                <ThemedText style={[styles.historyOverline, { color: theme.textSecondary }]}>
                  {t("exercisesScreen.progressModal.bestSet")}
                </ThemedText>
                <ThemedText style={styles.historyBest}>{setText(data.best.set.weight, data.best.set.reps)}</ThemedText>
                <ThemedText style={[styles.historyBestMeta, { color: theme.textSecondary }]}>
                  {data.repsOnly
                    ? shortDate(data.best.date)
                    : t("exercisesScreen.progressModal.e1rmLine", {
                        kg: formatKg(data.best.metric),
                        date: shortDate(data.best.date),
                      })}
                </ThemedText>
              </View>

              {chart.length >= 2 ? (
                <View style={[styles.historyPanel, panelFrame(theme)]}>
                  <PanelFill />
                  <View style={styles.historyChartHead}>
                    <ThemedText style={[styles.historyOverline, { color: theme.textSecondary }]}>
                      {data.repsOnly
                        ? t("exercisesScreen.progressModal.repsTitle")
                        : t("exercisesScreen.progressModal.e1rmTitle")}
                    </ThemedText>
                    {deltaText ? (
                      <ThemedText style={[styles.historyDelta, { color: theme.text }]}>{deltaText}</ThemedText>
                    ) : null}
                  </View>
                  <View style={styles.historyChart}>
                    {chart.map((s, i) => (
                      <View key={s.date + i} style={styles.historyBarSlot}>
                        <View
                          style={[
                            styles.historyBar,
                            {
                              height: `${barHeight(s.metric) * 100}%`,
                              backgroundColor: i === chart.length - 1 ? theme.chalk : theme.controlOutline,
                            },
                          ]}
                        />
                      </View>
                    ))}
                  </View>
                  <View style={styles.historyChartAxis}>
                    <ThemedText style={[styles.historyAxisText, { color: theme.textSecondary }]}>
                      {shortDate(chart[0].date)}
                    </ThemedText>
                    <ThemedText style={[styles.historyAxisText, { color: theme.textSecondary }]}>
                      {shortDate(chart[chart.length - 1].date)}
                    </ThemedText>
                  </View>
                </View>
              ) : null}

              <View style={[styles.historyStrip, panelFrame(theme)]}>
                <PanelFill />
                {[
                  [String(data.sessions.length), t("exercisesScreen.progressModal.sessions")],
                  [String(data.totalSets), t("exercisesScreen.progressModal.setsLabel")],
                  ...(data.repsOnly
                    ? []
                    : [[formatVolume(data.totalVolume, lang), t("exercisesScreen.progressModal.volumeLabel")]]),
                ].map(([value, label], i) => (
                  <View
                    key={label}
                    style={[
                      styles.historyStripCell,
                      i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: theme.hairline },
                    ]}
                  >
                    <ThemedText style={styles.historyStripValue}>{value}</ThemedText>
                    <ThemedText style={[styles.historyStripLabel, { color: theme.textSecondary }]}>{label}</ThemedText>
                  </View>
                ))}
              </View>

              {/* Every set of every session, newest first — the log itself,
                  not a volume number per day. */}
              <View>
                <ThemedText style={[styles.historyOverline, { color: theme.textSecondary, marginBottom: Spacing.sm }]}>
                  {t("exercisesScreen.progressModal.history")}
                </ThemedText>
                <View style={[styles.historyPanel, panelFrame(theme), { paddingVertical: 0 }]}>
                  <PanelFill />
                  {data.sessions
                    .slice()
                    .reverse()
                    .slice(0, 20)
                    .map((s, i) => (
                      <View
                        key={s.date + i}
                        style={[
                          styles.historyRow,
                          i > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: theme.hairline },
                        ]}
                      >
                        <ThemedText style={[styles.historyRowDate, { color: theme.textSecondary }]}>
                          {new Date(s.date).toLocaleDateString(lang, { weekday: "short", day: "numeric", month: "short" })}
                        </ThemedText>
                        <ThemedText style={styles.historyRowSets}>
                          {s.sets.map((x) => setText(x.weight, x.reps)).join("   ")}
                        </ThemedText>
                      </View>
                    ))}
                </View>
              </View>
            </ScrollView>
          ) : (
            <View style={styles.noDataContainer}>
              <ThemedText style={styles.noDataText}>{t("exercisesScreen.progressModal.noDataTitle")}</ThemedText>
              <ThemedText style={[styles.noDataSubtext, { color: theme.textSecondary }]}>
                {t("exercisesScreen.progressModal.noDataSubtitle")}
              </ThemedText>
            </View>
          )}
        </View>
      </View>
    </Modal>
  );
}

export default function ExercisesScreen() {
  const navigation = useNavigation();
  const insets = useSafeAreaInsets();
  const headerHeight = useHeaderHeight();
  const tabBarHeight = useBottomTabBarHeight();
  const { theme } = useTheme();
  const styles = useMemo(() => makeStyles(theme), [theme]);
  const { t, i18n } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedFilter, setSelectedFilter] = useState("All");
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createPrefill, setCreatePrefill] = useState("");
  const [showAPIModal, setShowAPIModal] = useState(false);
  const [customExercises, setCustomExercises] = useState<ExerciseItem[]>([]);
  const [selectedExercise, setSelectedExercise] = useState<ExerciseItem | null>(null);
  const [detailExercise, setDetailExercise] = useState<ExerciseItem | null>(null);
  const [workoutHistory, setWorkoutHistory] = useState<WorkoutSession[]>([]);
  const { catalog: catalogExercises, loading: catalogLoading } = useExerciseCatalog();

  useEffect(() => {
    loadCustomExercises();
    loadWorkoutHistory();
  }, []);


  const loadWorkoutHistory = async () => {
    try {
      const history = await getWorkoutHistory();
      setWorkoutHistory(history);
    } catch (error) {
      console.error("Error loading workout history:", error);
    }
  };

  // Shared with the workout's exercise picker (lib/customExercises), so an
  // exercise created mid-workout shows up here and can be renamed.
  const loadCustomExercises = async () => {
    setCustomExercises((await loadStoredCustomExercises()) as ExerciseItem[]);
  };

  const saveCustomExercise = async (exercise: Omit<ExerciseItem, "id">) => {
    const newExercise: ExerciseItem = {
      ...exercise,
      id: `custom-${Date.now()}`,
    };
    const updated = [...customExercises, newExercise];
    setCustomExercises(updated);
    await AsyncStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(updated));
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
  };

  // Stable identity: renderItem depends on this, and a fresh function each
  // render would defeat the card's memoisation entirely.
  const deleteCustomExercise = useCallback(
    async (id: string) => {
      const updated = customExercises.filter((ex) => ex.id !== id);
      setCustomExercises(updated);
      await AsyncStorage.setItem(CUSTOM_EXERCISES_KEY, JSON.stringify(updated));
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    },
    [customExercises],
  );

  const renameCustom = useCallback(
    (item: ExerciseItem) => {
      Alert.prompt(
        t("exercises.custom.renameTitle"),
        t("exercises.custom.renameMessage"),
        async (value) => {
          const catalogNames = new Set(catalogExercises.map((c) => c.name.toLowerCase()));
          const result = await renameCustomExercise(item.id, value ?? "", (n) =>
            catalogNames.has(n.trim().toLowerCase()),
          );
          if (!result.ok) {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
            toast.error(t(result.reason === "taken" ? "exercises.custom.nameTaken" : "exercises.custom.nameEmpty"));
            return;
          }
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
          void loadCustomExercises();
          scheduleDataSync();
        },
        "plain-text",
        item.name,
      );
    },
    [catalogExercises, t],
  );

  // Long press on one of your own exercises: rename it, switch how it is
  // measured, or delete it — delete used to fire straight away, unasked.
  const openCustomActions = useCallback(
    async (item: ExerciseItem) => {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
      const timed = isTimedExercise(item.name, null, await loadMeasureOverrides());
      Alert.alert(item.name, undefined, [
        { text: t("exercises.custom.rename"), onPress: () => renameCustom(item) },
        {
          text: t(timed ? "exercises.custom.measureWeight" : "exercises.custom.measureTime"),
          onPress: () => {
            void setMeasureOverride(item.name, timed ? "weight" : "time").then(() =>
              toast.success(t(timed ? "exercises.custom.nowWeight" : "exercises.custom.nowTime")),
            );
          },
        },
        {
          text: t("exercises.custom.delete"),
          style: "destructive",
          onPress: async () => {
            const ok = await confirmAlert(
              t("exercises.custom.deleteTitle", { name: item.name }),
              t("exercises.custom.deleteMessage"),
              { confirmText: t("exercises.custom.delete"), cancelText: t("common.cancel"), destructive: true },
            );
            if (ok) void deleteCustomExercise(item.id);
          },
        },
        { text: t("common.cancel"), style: "cancel" },
      ]);
    },
    [deleteCustomExercise, renameCustom, t],
  );

  const allExercises = useMemo(() => {
    // The bundled list only when there is truly no catalog — not for the
    // moment the cache takes to answer.
    const catalog: ExerciseItem[] =
      catalogExercises.length > 0 ? catalogExercises : catalogLoading ? [] : EXERCISE_LIBRARY;
    const customNames = new Set(customExercises.map((c) => c.name.toLowerCase()));
    // A-Z by the name on screen — sorted by the English name, the German list
    // looked unordered.
    const collator = new Intl.Collator(i18n.language, { sensitivity: "base" });
    const dedupedCatalog = catalog
      .filter((c) => !customNames.has(c.name.toLowerCase()))
      .map((c) => ({ c, label: getExerciseDisplayName(c, i18n.language) }))
      .sort((a, b) => collator.compare(a.label, b.label))
      .map(({ c }) => c);
    return [...customExercises, ...dedupedCatalog];
  }, [customExercises, catalogExercises, catalogLoading, i18n.language]);

  const filteredExercises = useMemo(() => {
    const armGroups = new Set(["Biceps", "Triceps", "Forearms", "Arms"]);
    return allExercises.filter((exercise) => {
      const matchesFilter =
        selectedFilter === "All"
          ? true
          : selectedFilter === "Arms"
            ? armGroups.has(exercise.muscleGroup)
            : selectedFilter === "Mobility"
              ? isMobilityExercise(exercise.name)
              : selectedFilter === "Back"
                ? broadMuscleGroup(exercise.muscleGroup) === "Back" || exercise.muscleGroup === "Traps"
                : broadMuscleGroup(exercise.muscleGroup) === selectedFilter;
      return matchesFilter;
    });
  }, [selectedFilter, allExercises]);

  // Word by word, in any order, typos and both languages forgiven — see
  // searchExercises. The German label counts too ("Kreuzheben").
  const { items: rankedExercises, partial: partialResults } = useMemo(
    () =>
      searchExercisesDetailed(
        filteredExercises,
        searchQuery,
        (ex) => [ex.name, ex.nameDe],
        (ex) => [ex.muscleGroup, ex.equipment],
      ),
    [filteredExercises, searchQuery],
  );
  // Own exercises among the results, not overall — "1 Übung (1 eigene)"
  // under a catalogue hit read as if the hit were your own.
  const shownCustomCount = useMemo(
    () => rankedExercises.filter((ex) => ex.isCustom).length,
    [rankedExercises],
  );

  // A search that finds nothing, or only part of what was typed, offers to
  // create exactly that exercise.
  const createFromSearch = (
    <Pressable
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        setCreatePrefill(searchQuery.trim());
        setShowCreateModal(true);
      }}
      style={[styles.emptyCreate, { borderColor: theme.hairlineStrong }]}
      testID="button-create-from-search"
    >
      <Feather name="plus" size={16} color={theme.text} />
      <ThemedText style={styles.emptyCreateText} numberOfLines={1}>
        {t("activeWorkout.picker.createCustom", { name: searchQuery.trim() })}
      </ThemedText>
    </Pressable>
  );

  const viewabilityConfig = useRef({ itemVisiblePercentThreshold: 50 }).current;

  const onViewableItemsChanged = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken[] }) => {
      const names = viewableItems.map(({ item }) => (item as ExerciseItem).name);
      if (names.length > 0) prewarmExerciseMedia(names);
    },
    []
  );

  const handleFilterPress = (filter: string) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    setSelectedFilter(filter);
  };

  // Create and online search live in the bar, as + does on the plans tab:
  // two full-width buttons above the search pushed the list below the fold.
  useLayoutEffect(() => {
    navigation.setOptions({
      headerLeft: () => (
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setCreatePrefill("");
            setShowCreateModal(true);
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={t("exercisesScreen.createAction")}
          testID="button-create-exercise"
        >
          <Feather name="plus" size={24} color={theme.text} />
        </Pressable>
      ),
      headerRight: () => (
        <Pressable
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
            setShowAPIModal(true);
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.headerBtn, pressed && { opacity: 0.6 }]}
          accessibilityRole="button"
          accessibilityLabel={t("exercisesScreen.browseAction")}
          testID="button-search-database"
        >
          <Feather name="globe" size={22} color={theme.text} />
        </Pressable>
      ),
    });
  }, [navigation, styles, t, theme.text]);

  const renderItem = useCallback(
    ({ item, index }: { item: ExerciseItem; index: number }) => (
      <ExerciseCard
        exercise={item}
        index={index}
        onLongPress={item.isCustom ? () => void openCustomActions(item) : undefined}
        onPress={() => setSelectedExercise(item)}
        onDetailPress={() => setDetailExercise(item)}
      />
    ),
    [openCustomActions],
  );

  return (
    <View style={styles.container}>
      <ExerciseDetailModal
        visible={detailExercise !== null}
        exerciseName={detailExercise?.name ?? ""}
        displayName={detailExercise ? getExerciseDisplayName(detailExercise, i18n.language) : undefined}
        muscleGroup={detailExercise?.muscleGroup ?? "Exercise"}
        onClose={() => setDetailExercise(null)}
      />
      <CreateExerciseModal
        visible={showCreateModal}
        initialName={createPrefill}
        onClose={() => setShowCreateModal(false)}
        onSave={saveCustomExercise}
      />
      <APISearchModal
        visible={showAPIModal}
        onClose={() => setShowAPIModal(false)}
        onSelect={saveCustomExercise}
      />
      <ExerciseProgressModal
        visible={selectedExercise !== null}
        exercise={selectedExercise}
        onClose={() => setSelectedExercise(null)}
        history={workoutHistory}
      />

      <FlatList
        style={styles.list}
        contentContainerStyle={[
          styles.listContent,
          {
            paddingTop: paddingTopUnderHeader(headerHeight, insets.top, Spacing.xl),
            paddingBottom: tabBarHeight + Spacing.xl,
          },
        ]}
        scrollIndicatorInsets={{ bottom: insets.bottom }}
        data={rankedExercises}
        renderItem={renderItem}
        keyExtractor={(item) => item.id}
        initialNumToRender={14}
        maxToRenderPerBatch={12}
        windowSize={7}
        removeClippedSubviews
        onViewableItemsChanged={onViewableItemsChanged}
        viewabilityConfig={viewabilityConfig}
        ListEmptyComponent={
          searchQuery.trim() ? (
            <View style={styles.emptyState}>
              <ThemedText style={[styles.emptyText, { color: theme.textSecondary }]}>
                {t("activeWorkout.picker.noResults")}
              </ThemedText>
              {createFromSearch}
            </View>
          ) : null
        }
        ListHeaderComponent={
          <View style={styles.headerContainer}>
            <View
              style={[
                styles.searchContainer,
                { backgroundColor: theme.well, borderColor: theme.hairline },
              ]}
            >
              <Feather name="search" size={20} color={theme.textSecondary} />
              <TextInput
                clearButtonMode="while-editing"
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
                style={[styles.searchInput, { color: theme.text }]}
                placeholder={t("planBuilder.searchPlaceholder")}
                placeholderTextColor={theme.textSecondary}
                value={searchQuery}
                onChangeText={setSearchQuery}
                testID="input-search-exercises"
              />
            </View>
            <FlatList
              horizontal
              data={FILTER_GROUPS}
              renderItem={({ item }) => (
                <FilterChip
                  label={translateMuscleGroup(t, item)}
                  selected={selectedFilter === item}
                  onPress={() => handleFilterPress(item)}
                />
              )}
              keyExtractor={(item) => item}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filtersContainer}
            />
            {rankedExercises.length > 0 ? (
              <ThemedText style={[styles.exerciseCount, { color: theme.textSecondary }]}>
                {t("exercises.exerciseCount", { count: rankedExercises.length })}
                {shownCustomCount > 0 ? t("exercises.customCount", { count: shownCustomCount }) : ""}
              </ThemedText>
            ) : null}
            {/* Nothing matches every typed word: what was typed probably isn't
                in the catalogue, so creating it comes before the near-misses. */}
            {partialResults && rankedExercises.length > 0 ? (
              <View style={styles.partialCreate}>{createFromSearch}</View>
            ) : null}
          </View>
        }
        showsVerticalScrollIndicator={false}
      />
    </View>
  );
}

const makeStyles = (c: Palette) => StyleSheet.create({
  container: {
    flex: 1,
  },
  list: {
    flex: 1,
  },
  listContent: {
    paddingHorizontal: Spacing.xl,
  },
  headerContainer: {
    marginBottom: Spacing.xs,
  },
  emptyState: {
    alignItems: "center",
    gap: Spacing.lg,
    paddingTop: Spacing.xl,
  },
  emptyText: {
    fontSize: 15,
  },
  emptyCreate: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    maxWidth: "100%",
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  partialCreate: {
    alignItems: "center",
    marginTop: Spacing.md,
  },
  emptyCreateText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: "600",
  },
  actionButtons: {
    flexDirection: "row",
    gap: Spacing.md,
    marginBottom: Spacing.md,
  },
  actionButton: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.sm,
    paddingVertical: Spacing.md,
    borderRadius: BorderRadius.md,
  },
  actionButtonText: {
    color: c.onChalk,
    fontSize: 14,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  searchContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
    height: 44,
    borderRadius: BorderRadius.full,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: Spacing.md,
    gap: Spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
  },
  filtersContainer: {
    gap: Spacing.sm,
    paddingVertical: Spacing.xs,
  },
  filterChip: {
    height: 32,
    justifyContent: "center",
    paddingHorizontal: 14,
    borderRadius: BorderRadius.full,
  },
  filterChipText: {
    fontSize: 14,
    lineHeight: 18,
    fontWeight: "600",
  },
  exerciseCount: {
    marginTop: Spacing.lg,
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  headerBtn: {
    paddingHorizontal: 16,
  },
  exerciseRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    paddingVertical: Spacing.md,
  },
  rowThumb: {
    width: 56,
    height: 56,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: c.backgroundSecondary,
  },
  rowText: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  exerciseName: {
    fontSize: 16,
    fontWeight: "600",
    lineHeight: 21,
  },
  rowMeta: {
    fontSize: 13,
  },
  muscleTag: {
    paddingHorizontal: Spacing.sm,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.xs,
    marginBottom: Spacing.xs,
  },
  muscleTagText: {
    fontSize: 12,
    fontWeight: "500",
  },
  equipmentText: {
    fontSize: 12,
  },
  customBadge: {
    marginTop: Spacing.xs,
    paddingHorizontal: Spacing.sm,
    paddingVertical: 2,
    borderRadius: BorderRadius.xs,
  },
  customBadgeText: {
    fontSize: 10,
    fontWeight: "600",
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.4)",
    justifyContent: "flex-end",
  },
  modalContent: {
    borderTopLeftRadius: BorderRadius["2xl"],
    borderTopRightRadius: BorderRadius["2xl"],
    padding: Spacing.xl,
    maxHeight: "85%",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.xl,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  formGroup: {
    marginBottom: Spacing.xl,
  },
  formLabel: {
    fontSize: 14,
    fontWeight: "500",
    marginBottom: Spacing.sm,
  },
  textInput: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
    fontSize: 16,
  },
  optionsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.sm,
  },
  optionChip: {
    paddingHorizontal: Spacing.lg,
    paddingVertical: Spacing.sm,
    borderRadius: BorderRadius.full,
  },
  optionChipText: {
    fontSize: 14,
    fontWeight: "500",
  },
  saveButton: {
    backgroundColor: c.primary,
    paddingVertical: Spacing.lg,
    borderRadius: BorderRadius.md,
    alignItems: "center",
    marginTop: Spacing.lg,
  },
  saveButtonText: {
    color: c.onChalk,
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  apiSearchContainer: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: Spacing.lg,
    height: Spacing.inputHeight,
    borderRadius: BorderRadius.md,
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  apiSearchInput: {
    flex: 1,
    fontSize: 16,
  },
  apiSubtitle: {
    fontSize: 13,
    marginBottom: Spacing.md,
  },
  loadingContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing["2xl"],
  },
  apiResultsList: {
    gap: Spacing.sm,
  },
  apiResultItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
  },
  apiResultInfo: {
    flex: 1,
  },
  apiResultName: {
    fontSize: 15,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
    marginBottom: 4,
  },
  apiResultMeta: {
    fontSize: 13,
  },
  historyHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  historyThumb: {
    width: 52,
    height: 52,
    borderRadius: 12,
    overflow: "hidden",
    backgroundColor: c.backgroundSecondary,
  },
  historyTitle: {
    fontSize: 20,
    lineHeight: 25,
    fontFamily: "Oswald_600SemiBold",
  },
  historyClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  historyOverline: {
    fontSize: 12,
    fontWeight: "600",
    letterSpacing: 0.6,
    textTransform: "uppercase",
  },
  historyBest: {
    marginTop: 6,
    fontSize: 34,
    lineHeight: 40,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
    letterSpacing: -0.5,
    color: c.chalk,
  },
  historyBestMeta: {
    marginTop: 2,
    fontSize: 14,
  },
  historyPanel: {
    padding: Spacing.lg,
    overflow: "hidden",
  },
  historyChartHead: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.sm,
    marginBottom: Spacing.md,
  },
  historyDelta: {
    fontSize: 13,
    fontWeight: "600",
    fontVariant: ["tabular-nums"],
  },
  historyChart: {
    height: 112,
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 6,
  },
  historyBarSlot: {
    flex: 1,
    height: "100%",
    justifyContent: "flex-end",
    alignItems: "center",
  },
  historyBar: {
    width: "100%",
    maxWidth: 16,
    borderRadius: 4,
  },
  historyChartAxis: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: Spacing.sm,
  },
  historyAxisText: {
    fontSize: 12,
  },
  historyStrip: {
    flexDirection: "row",
    paddingVertical: Spacing.lg,
    overflow: "hidden",
  },
  historyStripCell: {
    flex: 1,
    alignItems: "center",
    gap: 4,
  },
  historyStripValue: {
    fontSize: 20,
    lineHeight: 26,
    fontFamily: "IBMPlexMono_500Medium",
    color: c.chalk,
  },
  historyStripLabel: {
    fontSize: 12,
  },
  historyRow: {
    paddingVertical: Spacing.md,
    gap: 4,
  },
  historyRowDate: {
    fontSize: 13,
  },
  historyRowSets: {
    fontSize: 15,
    lineHeight: 22,
    fontWeight: "500",
    fontVariant: ["tabular-nums"],
  },
  progressModalContent: {
    borderTopLeftRadius: BorderRadius["2xl"],
    borderTopRightRadius: BorderRadius["2xl"],
    padding: Spacing.xl,
    maxHeight: "90%",
  },
  progressSubtitle: {
    fontSize: 14,
    marginTop: 4,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.md,
    marginBottom: Spacing.xl,
  },
  statCard: {
    width: (SCREEN_WIDTH - Spacing.xl * 2 - Spacing.md * 3) / 2,
    padding: Spacing.lg,
    borderRadius: BorderRadius.lg,
    alignItems: "center",
    gap: Spacing.xs,
  },
  statValue: {
    fontSize: 24,
    lineHeight: 29,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
  },
  statLabel: {
    fontSize: 12,
  },
  prCard: {
    padding: Spacing.lg,
    borderRadius: BorderRadius.lg,
    marginBottom: Spacing.xl,
  },
  prHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.sm,
    marginBottom: Spacing.sm,
  },
  prTitle: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  prValue: {
    fontSize: 20,
    fontWeight: "700",
    fontFamily: "Oswald_700Bold",
    marginBottom: 4,
  },
  prVolume: {
    fontSize: 14,
  },
  trendSection: {
    marginBottom: Spacing.xl,
  },
  trendHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: Spacing.lg,
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  trendBadge: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    paddingHorizontal: Spacing.md,
    paddingVertical: Spacing.xs,
    borderRadius: BorderRadius.full,
  },
  trendText: {
    fontSize: 13,
    fontWeight: "600",
  },
  chartContainer: {
    flexDirection: "row",
    alignItems: "flex-end",
    height: 120,
    gap: Spacing.xs,
  },
  chartBar: {
    flex: 1,
    alignItems: "center",
  },
  barContainer: {
    width: "100%",
    height: 100,
    justifyContent: "flex-end",
  },
  bar: {
    width: "100%",
    borderRadius: BorderRadius.xs,
    minHeight: 4,
  },
  barLabel: {
    fontSize: 9,
    marginTop: 4,
    textAlign: "center",
  },
  historySection: {
    gap: Spacing.sm,
  },
  historyItem: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: Spacing.lg,
    borderRadius: BorderRadius.md,
  },
  historyLeft: {
    gap: 2,
  },
  historyDate: {
    fontSize: 14,
    fontWeight: "500",
  },
  historySets: {
    fontSize: 12,
  },
  historyVolume: {
    fontSize: 16,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  // No flex: the sheet sizes to its content, and flex: 1 in it collapsed
  // this hint to nothing — the sheet showed an image over empty space.
  noDataContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing["2xl"],
    gap: Spacing.md,
  },
  noDataText: {
    fontSize: 18,
    fontWeight: "600",
    fontFamily: "Oswald_600SemiBold",
  },
  noDataSubtext: {
    fontSize: 14,
    textAlign: "center",
    paddingHorizontal: Spacing.xl,
  },
  cardExerciseImage: {
    width: "100%",
    height: 80,
    borderRadius: BorderRadius.sm,
    marginBottom: Spacing.sm,
    backgroundColor: c.backgroundSecondary,
  },
  progressModalImage: {
    width: "100%",
    height: 150,
    borderRadius: BorderRadius.md,
    marginBottom: Spacing.lg,
    backgroundColor: c.backgroundSecondary,
  },
  imageContainer: {
    width: "100%",
    position: "relative",
  },
  gifHintButton: {
    position: "absolute",
    bottom: Spacing.sm + 2,
    right: Spacing.xs,
    backgroundColor: "rgba(255,255,255,0.92)",
    borderRadius: BorderRadius.sm,
    padding: 2,
  },
});
