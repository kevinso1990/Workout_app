/**
 * Eight simulated weeks per plan, run through the same logic the workout
 * screen uses: today's session, last time's sets, the progression target the
 * set is prefilled with, records and the week streak. A simulated athlete with
 * a real strength curve follows the app's suggestions on real equipment
 * (kettlebells in 4 kg steps, dumbbells in 2 kg, plates in 2.5 kg).
 *
 * The invariants below are what an athlete would notice: a target their
 * equipment can't load, a weight cut for one missed rep, a lift that never
 * moves although they're getting stronger, a record every session.
 * SIM_REPORT=<path> writes the full week-by-week log. SIM_SEED=<dir> dates
 * the eight weeks to end yesterday and writes each plan with its history,
 * to load into a test simulator and look at the screens with real data.
 */
import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

import { computeAdaptiveProgression } from "@shared/coachProgression";
import type { ImportedWorkoutPlan } from "@/hooks/useWorkoutImport";
import { importedPlanToStorage } from "@/lib/importedPlan";
import { lastPerformanceFor } from "@/lib/lastPerformance";
import { isRecordSet, recordBaseline } from "@/lib/recordDetection";
import type { Exercise, SetData, WorkoutPlan, WorkoutSession } from "@/lib/storage";
import { todayOverview } from "@/lib/todayPlan";
import { weekStreak } from "@/lib/weekStreak";

type Gear = "barbell" | "dumbbell" | "kettlebell" | "cable" | "machine" | "bodyweight";

function gearOf(name: string): Gear {
  const n = name.toLowerCase();
  if (n.includes("kettlebell")) return "kettlebell";
  if (n.includes("dumbbell")) return "dumbbell";
  if (/pullup|plank|dead bug|push-up|stretch|bridge/.test(n)) return "bodyweight";
  if (/cable|pulldown|face pull/.test(n)) return "cable";
  if (/leg press|machine|curl|extension/.test(n)) return "machine";
  return "barbell";
}

const KETTLEBELLS = [8, 12, 16, 20, 24, 28, 32, 40];

/** The weight the athlete can actually pick up closest to `w`. */
function loadable(gear: Gear, w: number): number {
  switch (gear) {
    case "kettlebell":
      return KETTLEBELLS.reduce((best, k) => (Math.abs(k - w) < Math.abs(best - w) ? k : best));
    case "dumbbell":
      // 1 kg steps up to 10 kg, 2 kg above — the usual dumbbell rack.
      return w < 10 ? Math.max(1, Math.round(w)) : Math.round(w / 2) * 2;
    case "barbell":
      return Math.max(20, Math.round(w / 2.5) * 2.5);
    case "cable":
      return Math.max(2.5, Math.round(w / 2.5) * 2.5);
    case "machine":
      return Math.max(5, Math.round(w / 5) * 5);
    default:
      return 0;
  }
}

/** Deterministic noise so runs are comparable. */
function rng(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
}

function repRange(reps: string): [number, number] {
  const m = reps.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (m) return [parseInt(m[1], 10), parseInt(m[2], 10)];
  const n = parseInt(reps, 10) || 8;
  return [n, n];
}

interface Finding {
  plan: string;
  exercise: string;
  week: number;
  kind: "unloadable" | "cutForOneRep" | "noWeight" | "stuck";
  detail: string;
}

/** Monday eight weeks back, so the simulated weeks end yesterday. */
function seedStart(weeks: number): Date {
  const d = new Date();
  d.setHours(18, 0, 0, 0);
  d.setDate(d.getDate() - weeks * 7 - ((d.getDay() + 6) % 7));
  return d;
}

function simulate(id: string, source: ImportedWorkoutPlan, startE1: Record<string, number>, weeks = 8) {
  // A fixed Monday keeps the test deterministic; a seed ends yesterday.
  const start = process.env.SIM_SEED ? seedStart(weeks) : new Date(2026, 0, 5, 18);
  const { plan } = importedPlanToStorage(source, id, start);
  const plans: WorkoutPlan[] = [plan];
  const history: WorkoutSession[] = [];
  const e1 = { ...startE1 };
  const random = rng(42);
  const log: string[] = [`# ${source.planName}`];
  const findings: Finding[] = [];
  const records: number[] = [];
  const streaks: number[] = [];
  const increases: Record<string, number> = {};
  const directions: Record<string, string[]> = {};

  for (let day = 0; day < weeks * 7; day++) {
    const now = new Date(start);
    now.setDate(start.getDate() + day);
    const week = Math.floor(day / 7) + 1;
    if (now.getDay() === 0) streaks.push(weekStreak(history, now, plan.daysPerWeek).weeks);
    // Week 5: holiday. Week 3: one session skipped.
    if (week === 5) continue;
    const overview = todayOverview({ plans, commitments: [], mobilityWeekdays: [], history, now });
    const today = overview.strength;
    if (!today) continue;
    if (week === 3 && now.getDay() === 3) continue;
    const workoutDay = plan.days[today.dayIndex];
    const last = lastPerformanceFor(workoutDay.exercises, history);
    const progress: { exerciseId: string; sets: SetData[] }[] = [];
    let sessionRecords = 0;
    const line: string[] = [];

    for (const ex of workoutDay.exercises) {
      const gear = gearOf(ex.name);
      const [lo, hi] = repRange(ex.reps);
      const prev = last.find((l) => l.exerciseId === ex.id);
      const sets: SetData[] = [];
      if (gear === "bodyweight") {
        for (let i = 0; i < ex.sets; i++) sets.push({ weight: "", reps: String(hi), rating: null, completed: true });
        progress.push({ exerciseId: ex.id, sets });
        continue;
      }
      const prog = prev
        ? computeAdaptiveProgression({
            exerciseName: ex.name,
            targetRepsLabel: ex.reps,
            targetRepsNumber: ex.targetReps,
            plannedSetCount: ex.sets,
            lastSets: prev.sets,
            conservativeCyclesRemaining: 0,
          })
        : null;
      // What the set is prefilled with, as in HevySetRowWithPrefill.
      const suggested = prog?.recommendedWeight ?? (prev ? parseFloat(prev.sets[0]?.weight ?? "") || 0 : 0);
      if (prev && !suggested) findings.push({ plan: id, exercise: ex.name, week, kind: "noWeight", detail: "history but no weight" });
      // First time: the athlete picks ~70% of their max.
      const chosen = suggested > 0 ? suggested : (e1[ex.name] ?? 40) * 0.7;
      const w = loadable(gear, chosen);
      if (suggested > 0 && Math.abs(w - suggested) > 0.01) {
        findings.push({ plan: id, exercise: ex.name, week, kind: "unloadable", detail: `${suggested} kg → ${w} kg` });
      }
      const max = e1[ex.name] ?? 40;
      for (let i = 0; i < ex.sets; i++) {
        const form = random() < 0.2 ? -1 : random() > 0.85 ? 1 : 0;
        const capacity = Math.floor(30 * (max / w - 1)) + form - (i >= 2 ? 1 : 0);
        // They go for the reps the set is prefilled with, as far as they can.
        const goal = prog?.recommendedReps ?? hi;
        const reps = Math.max(1, Math.min(capacity, goal + (random() > 0.9 ? 1 : 0)));
        const baseline = recordBaseline(history, ex.name);
        const sessionBest = Math.max(0, ...sets.map((s) => (parseFloat(s.weight) || 0) * (parseInt(s.reps, 10) || 0)));
        if (isRecordSet({ baseline, sessionBest, weight: w, reps })) sessionRecords++;
        sets.push({ weight: String(w), reps: String(reps), rating: null, completed: true });
      }
      if (prog?.confidence === "increase") increases[ex.name] = (increases[ex.name] ?? 0) + 1;
      if (prog && prog.confidence !== "hold") (directions[ex.name] ??= []).push(prog.confidence);
      const repsDone = sets.map((s) => parseInt(s.reps, 10));
      const prevReps = prev?.sets.map((s) => parseInt(s.reps, 10)) ?? [];
      const missedOne = prevReps.length > 0 && Math.min(...prevReps) === lo - 1 && prevReps.filter((r) => r < lo).length === 1;
      if (prog?.confidence === "decrease" && missedOne) {
        findings.push({ plan: id, exercise: ex.name, week, kind: "cutForOneRep", detail: `${prevReps.join("/")} → ${prog.recommendedWeight} kg` });
      }
      line.push(`${ex.name} ${w}×${repsDone.join("/")}${prog ? ` (${prog.confidence})` : ""}`);
      progress.push({ exerciseId: ex.id, sets });
      // Training makes them stronger.
      e1[ex.name] = max * 1.012;
    }
    records.push(sessionRecords);
    log.push(`W${week} ${now.toISOString().slice(0, 10)} ${workoutDay.dayName}: ${line.join(" | ")} · Rekorde ${sessionRecords}`);
    history.push({
      id: `${id}-${day}`,
      planId: plan.id,
      planName: plan.name,
      dayName: workoutDay.dayName,
      completedAt: new Date(now.getTime() + 3600_000).toISOString(),
      exercises: workoutDay.exercises,
      exerciseProgress: progress,
    });
    // After the holiday week strength drops a little.
    if (week === 6 && now.getDay() === 1) for (const k of Object.keys(e1)) e1[k] *= 0.97;
  }
  log.push(`Serie je Woche: ${streaks.join(" ")}`);
  for (const [name] of Object.entries(startE1)) {
    if (gearOf(name) !== "bodyweight" && !increases[name] && history.some((s) => s.exercises.some((e) => e.name === name))) {
      findings.push({ plan: id, exercise: name, week: weeks, kind: "stuck", detail: "never increased in 8 weeks" });
    }
  }
  if (process.env.SIM_SEED) {
    writeFileSync(`${process.env.SIM_SEED}/${id}.json`, JSON.stringify({ plan, history }));
  }
  return { log, findings, records, streaks, sessions: history.length, increases, directions };
}

const ex = (name: string, sets: number, reps: string, extra: Partial<ImportedWorkoutPlan["days"][number]["exercises"][number]> = {}) => ({
  name,
  sets,
  reps,
  weight: null,
  notes: null,
  ...extra,
});

const fullBody: ImportedWorkoutPlan = {
  planName: "Ganzkörper 3×",
  days: [
    { dayName: "Ganzkörper A", exercises: [ex("Barbell Squat", 4, "6-8"), ex("Dumbbell Bench Press", 3, "8-10", { superset: "A" }), ex("Seated Cable Rows", 3, "10", { superset: "A" }), ex("Plank", 3, "45")] },
    { dayName: "Ganzkörper B", exercises: [ex("Romanian Deadlift", 4, "5"), ex("Dumbbell Shoulder Press", 3, "8"), ex("Pullups", 3, "6-8"), ex("Barbell Hip Thrust", 3, "10-12")] },
    { dayName: "Ganzkörper C", exercises: [ex("Leg Press", 3, "10-12"), ex("Incline Dumbbell Press", 3, "10"), ex("Lat Pulldown", 3, "10-12"), ex("Face Pull", 3, "15")] },
  ],
};

const rotation: ImportedWorkoutPlan = {
  planName: "3-Wochen-Zyklus Kurz & Lang",
  days: [
    { dayName: "A kurz – Beine", exercises: [ex("Barbell Squat", 3, "6"), ex("Romanian Deadlift", 3, "8")] },
    { dayName: "A lang – Beine", exercises: [ex("Barbell Squat", 4, "6"), ex("Romanian Deadlift", 3, "8"), ex("Leg Press", 3, "12")] },
    { dayName: "B kurz – Oberkörper", exercises: [ex("Barbell Bench Press", 3, "6"), ex("Seated Cable Rows", 3, "8")] },
    { dayName: "B lang – Oberkörper", exercises: [ex("Barbell Bench Press", 4, "6"), ex("Seated Cable Rows", 4, "8"), ex("Dumbbell Shoulder Press", 3, "10")] },
    { dayName: "Mobility", kind: "mobility", exercises: [ex("Cat Stretch", 2, "10")] },
  ],
  schedule: {
    weeks: [
      [{ weekday: 0, dayIndex: 4 }, { weekday: 1, dayIndex: 0 }, { weekday: 3, dayIndex: 2 }, { weekday: 5, dayIndex: 1 }],
      [{ weekday: 0, dayIndex: 4 }, { weekday: 1, dayIndex: 2 }, { weekday: 3, dayIndex: 0 }, { weekday: 5, dayIndex: 3 }],
      [{ weekday: 0, dayIndex: 4 }, { weekday: 1, dayIndex: 0 }, { weekday: 3, dayIndex: 2 }, { weekday: 5, dayIndex: 1 }],
    ],
  },
};

const kettlebellHome: ImportedWorkoutPlan = {
  planName: "Kettlebell zuhause",
  days: [
    { dayName: "KB A", exercises: [ex("Kettlebell Goblet Squat", 3, "10"), ex("Kettlebell Swing", 3, "15"), ex("Kettlebell Bulgarian Split Squat", 3, "8", { perSide: true })] },
    { dayName: "KB B", exercises: [ex("Kettlebell Romanian Deadlift", 3, "10"), ex("Kettlebell Floor Press", 3, "10"), ex("Kettlebell Row", 3, "10")] },
  ],
};

const upperLower: ImportedWorkoutPlan = {
  planName: "Oberkörper / Unterkörper 4×",
  days: [
    { dayName: "Oberkörper 1", exercises: [ex("Barbell Bench Press", 4, "5"), ex("Barbell Row", 4, "6-8"), ex("Dumbbell Lateral Raise", 3, "12-15"), ex("Cable Curl", 3, "10-12")] },
    { dayName: "Unterkörper 1", exercises: [ex("Barbell Squat", 4, "5"), ex("Romanian Deadlift", 3, "8"), ex("Leg Curl", 3, "10-12")] },
    { dayName: "Oberkörper 2", exercises: [ex("Barbell Overhead Press", 4, "6"), ex("Lat Pulldown", 3, "8-10"), ex("Incline Dumbbell Press", 3, "10")] },
    { dayName: "Unterkörper 2", exercises: [ex("Barbell Deadlift", 3, "5"), ex("Leg Press", 3, "10"), ex("Leg Extension", 3, "12")] },
  ],
};

const MAXES: Record<string, number> = {
  "Barbell Squat": 100, "Dumbbell Bench Press": 32, "Seated Cable Rows": 75, "Romanian Deadlift": 110,
  "Dumbbell Shoulder Press": 26, "Barbell Hip Thrust": 120, "Leg Press": 180, "Incline Dumbbell Press": 30,
  "Lat Pulldown": 70, "Face Pull": 30, "Barbell Bench Press": 80, "Kettlebell Goblet Squat": 30,
  "Kettlebell Swing": 36, "Kettlebell Bulgarian Split Squat": 22, "Kettlebell Romanian Deadlift": 40,
  "Kettlebell Floor Press": 24, "Kettlebell Row": 28, "Barbell Row": 85, "Dumbbell Lateral Raise": 14,
  "Cable Curl": 35, "Leg Curl": 60, "Barbell Overhead Press": 55, "Barbell Deadlift": 140, "Leg Extension": 70,
};

const RUNS = [
  ["fullbody", fullBody],
  ["rotation", rotation],
  ["kettlebell", kettlebellHome],
  ["upperlower", upperLower],
] as const;

describe("eight simulated weeks per plan", () => {
  const results = RUNS.map(([id, plan]) => ({ id, ...simulate(id, plan, MAXES) }));

  if (process.env.SIM_REPORT) {
    const out = results.flatMap((r) => [
      ...r.log,
      ...r.findings.map((f) => `! ${f.kind} W${f.week} ${f.exercise}: ${f.detail}`),
      "",
    ]);
    writeFileSync(process.env.SIM_REPORT, out.join("\n"));
  }

  it("trains every plan most weeks", () => {
    for (const r of results) expect(r.sessions).toBeGreaterThan(12);
  });

  it("never targets a weight the equipment can't load", () => {
    const found = results.flatMap((r) => r.findings.filter((f) => f.kind === "unloadable"));
    expect(found).toEqual([]);
  });

  it("never cuts the weight for one missed rep", () => {
    const found = results.flatMap((r) => r.findings.filter((f) => f.kind === "cutForOneRep"));
    expect(found).toEqual([]);
  });

  it("keeps last time's weight for every lift with a history", () => {
    const found = results.flatMap((r) => r.findings.filter((f) => f.kind === "noWeight"));
    expect(found).toEqual([]);
  });

  it("moves the big barbell lifts up steadily", () => {
    for (const r of results) {
      for (const [name, n] of Object.entries(r.increases)) {
        if (/^Barbell (Squat|Bench Press|Deadlift)$|^Romanian Deadlift$/.test(name)) {
          expect(n, `${r.id} ${name}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("steps back at most once after a failed jump, not down and up every session", () => {
    for (const r of results) {
      for (const [name, dirs] of Object.entries(r.directions)) {
        const drops = dirs.filter((d) => d === "decrease").length;
        expect(drops, `${r.id} ${name}: ${dirs.join(" ")}`).toBeLessThanOrEqual(1);
      }
    }
  });

  it("celebrates records now and then, not every session", () => {
    for (const r of results) {
      const total = r.records.reduce((a, b) => a + b, 0);
      expect(total / r.records.length, r.id).toBeLessThan(1.5);
      // The first two workouts with a plan find the working weights.
      expect(r.records.slice(0, 2).every((n) => n === 0), r.id).toBe(true);
    }
  });
});
