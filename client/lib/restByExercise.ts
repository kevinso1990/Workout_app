import AsyncStorage from "@react-native-async-storage/async-storage";

import type { Exercise } from "@/lib/storage";
import { exerciseKey } from "@/lib/lastPerformance";

const KEY = "rest_by_exercise_v1";

/** Pause the athlete picked per exercise, seconds, keyed by exercise name. */
export type RestByExercise = Record<string, number>;

export async function loadRestByExercise(): Promise<RestByExercise> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as RestByExercise) : {};
  } catch {
    return {};
  }
}

/** Remembers the pause for this exercise in every plan and on every day. */
export async function saveRestForExercise(name: string, seconds: number): Promise<void> {
  const all = await loadRestByExercise();
  all[exerciseKey(name)] = seconds;
  await AsyncStorage.setItem(KEY, JSON.stringify(all));
}

/** The saved pauses of a workout's exercises, keyed by those exercises' ids. */
export function restOverridesFor(exercises: Exercise[], saved: RestByExercise): Record<string, number> {
  const out: Record<string, number> = {};
  for (const ex of exercises) {
    const seconds = saved[exerciseKey(ex.name)];
    if (seconds && seconds > 0) out[ex.id] = seconds;
  }
  return out;
}
