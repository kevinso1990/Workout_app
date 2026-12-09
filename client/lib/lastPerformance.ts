import type { Exercise, ExerciseProgress, SetData, WorkoutSession } from "@/lib/storage";

/** "Bench Press ", "bench  press" → one key. */
export function exerciseKey(name: string): string {
  return name.trim().toLowerCase().replace(/\s+/g, " ");
}

function hasLoggedSet(sets: SetData[] | undefined): boolean {
  return (sets ?? []).some(
    (s) => s.completed && (String(s.weight ?? "").trim() !== "" || String(s.reps ?? "").trim() !== ""),
  );
}

/**
 * The last time each exercise was actually done, whatever plan or day it was
 * in. Looking only at the same plan *and* the same day missed most of it: the
 * same lift sits on several days of a rotation, in a "kurz" and a "lang"
 * version, or in a newly imported plan — and the next workout opened with no
 * weight to start from.
 *
 * Returns one entry per exercise of `exercises` that has a history, keyed by
 * that exercise's id (so callers can look it up like the workout's own
 * progress).
 */
export function lastPerformanceFor(
  exercises: Exercise[],
  history: WorkoutSession[],
): ExerciseProgress[] {
  const wanted = new Map<string, string>();
  for (const ex of exercises) wanted.set(exerciseKey(ex.name), ex.id);

  const newestFirst = [...history].sort(
    (a, b) => new Date(b.completedAt).getTime() - new Date(a.completedAt).getTime(),
  );
  const found = new Map<string, ExerciseProgress>();
  for (const session of newestFirst) {
    if (found.size === wanted.size) break;
    const progress = session.exerciseProgress ?? [];
    progress.forEach((ep, i) => {
      const done = session.exercises.find((e) => e.id === ep.exerciseId) ?? session.exercises[i];
      if (!done) return;
      const id = wanted.get(exerciseKey(done.name));
      if (!id || found.has(id) || !hasLoggedSet(ep.sets)) return;
      // Only the sets that were done: skipped ones would read as "0 × 0".
      found.set(id, { ...ep, exerciseId: id, sets: ep.sets.filter((s) => s.completed) });
    });
  }
  return [...found.values()];
}
