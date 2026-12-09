import { describe, expect, it } from "vitest";

import { lastPerformanceFor } from "@/lib/lastPerformance";
import type { Exercise, SetData, WorkoutSession } from "@/lib/storage";

const ex = (id: string, name: string) => ({ id, name, sets: 3, reps: "8" }) as Exercise;
const set = (weight: string, reps: string, completed = true): SetData =>
  ({ weight, reps, completed, rating: null }) as SetData;

function session(
  day: string,
  daysAgo: number,
  done: { ex: Exercise; sets: SetData[] }[],
  planId = "p1",
): WorkoutSession {
  return {
    id: `${day}-${daysAgo}`,
    planId,
    planName: "Plan",
    dayName: day,
    completedAt: new Date(2026, 11, 9 - daysAgo, 10).toISOString(),
    exercises: done.map((d) => d.ex),
    exerciseProgress: done.map((d) => ({ exerciseId: d.ex.id, sets: d.sets })),
  };
}

describe("lastPerformanceFor", () => {
  it("finds a lift done on another day of the plan", () => {
    const history = [session("GK A", 7, [{ ex: ex("a1", "Bench Press"), sets: [set("60", "8")] }])];
    const today = [ex("c4", "Bench Press")];
    const [last] = lastPerformanceFor(today, history);
    expect(last.exerciseId).toBe("c4");
    expect(last.sets[0].weight).toBe("60");
  });

  it("finds it in another plan, ignoring case and spacing", () => {
    const history = [
      session("Tag 1", 10, [{ ex: ex("x", "bench  press "), sets: [set("55", "10")] }], "old-plan"),
    ];
    expect(lastPerformanceFor([ex("y", "Bench Press")], history)[0].sets[0].weight).toBe("55");
  });

  it("takes the most recent workout with completed sets", () => {
    const bench = ex("a1", "Bench Press");
    const history = [
      session("GK A", 14, [{ ex: bench, sets: [set("57.5", "8")] }]),
      session("GK B", 2, [{ ex: bench, sets: [set("", "", false)] }]),
      session("GK C", 7, [{ ex: bench, sets: [set("60", "8")] }]),
    ];
    expect(lastPerformanceFor([bench], history)[0].sets[0].weight).toBe("60");
  });

  it("leaves skipped sets out", () => {
    const bench = ex("a1", "Bench Press");
    const history = [session("GK A", 3, [{ ex: bench, sets: [set("60", "8"), set("60", "", false)] }])];
    expect(lastPerformanceFor([bench], history)[0].sets).toHaveLength(1);
  });

  it("returns nothing for an exercise never done", () => {
    expect(lastPerformanceFor([ex("n", "Face Pull")], [])).toEqual([]);
  });
});
