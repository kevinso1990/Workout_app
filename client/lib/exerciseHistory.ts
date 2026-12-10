import type { WorkoutSession } from "@/lib/storage";
import { estimate1RM } from "@/lib/strengthProgress";

export type LoggedSet = { weight: number; reps: number };

export type ExerciseHistorySession = {
  date: string;
  sets: LoggedSet[];
  /** The set that best shows strength that day: highest e1RM, or most reps without load. */
  top: LoggedSet;
  /** e1RM of the top set, or its reps when the exercise is done without load. */
  metric: number;
  volume: number;
};

export type ExerciseHistory = {
  /** Oldest first, so a chart reads left to right. */
  sessions: ExerciseHistorySession[];
  /** True when no set carried load: the metric is reps, not kg. */
  repsOnly: boolean;
  best: { set: LoggedSet; metric: number; date: string };
  totalSets: number;
  totalVolume: number;
};

function parseNumber(value: string | undefined): number {
  const n = parseFloat(String(value ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
}

/**
 * One exercise's logged history. The old modal ranked the "record" by
 * weight × reps — 50 kg × 12 beat 80 kg × 5 — and charted session volume,
 * which drops whenever fewer sets are done and so showed red "−47 %" for a
 * lifter who got stronger. Strength is the top set's estimated 1RM.
 */
export function exerciseHistory(history: WorkoutSession[], exerciseName: string): ExerciseHistory | null {
  const key = exerciseName.trim().toLowerCase();
  const raw: { date: string; sets: LoggedSet[] }[] = [];

  for (const session of history) {
    session.exercises.forEach((ex, idx) => {
      if (ex.name.trim().toLowerCase() !== key) return;
      const sets = (session.exerciseProgress?.[idx]?.sets ?? [])
        .filter((s) => s.completed && s.setType !== "warmup")
        .map((s) => ({ weight: parseNumber(s.weight), reps: Math.round(parseNumber(s.reps)) }))
        .filter((s) => s.reps > 0);
      if (sets.length > 0) raw.push({ date: session.completedAt, sets });
    });
  }
  if (raw.length === 0) return null;

  const repsOnly = raw.every((r) => r.sets.every((s) => s.weight <= 0));
  const metricOf = (s: LoggedSet) => (repsOnly ? s.reps : estimate1RM(s.weight, s.reps));

  const sessions = raw
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .map(({ date, sets }) => {
      let top = sets[0];
      for (const s of sets) {
        const m = metricOf(s);
        const tm = metricOf(top);
        if (m > tm || (m === tm && s.weight > top.weight)) top = s;
      }
      return {
        date,
        sets,
        top,
        metric: metricOf(top),
        volume: sets.reduce((sum, s) => sum + s.weight * s.reps, 0),
      };
    });

  let best = { set: sessions[0].top, metric: sessions[0].metric, date: sessions[0].date };
  for (const s of sessions) {
    // Ties go to the later session: matching a best again is the news.
    if (s.metric >= best.metric) best = { set: s.top, metric: s.metric, date: s.date };
  }

  return {
    sessions,
    repsOnly,
    best,
    totalSets: sessions.reduce((n, s) => n + s.sets.length, 0),
    totalVolume: sessions.reduce((n, s) => n + s.volume, 0),
  };
}
