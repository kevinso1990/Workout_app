import { describe, expect, it } from "vitest";

import { exerciseHistory } from "@/lib/exerciseHistory";
import type { WorkoutSession } from "@/lib/storage";

const set = (weight: string, reps: string, extra: object = {}) => ({
  weight,
  reps,
  rating: null,
  completed: true,
  ...extra,
});

function session(date: string, name: string, sets: ReturnType<typeof set>[]): WorkoutSession {
  return {
    id: date,
    planId: "p",
    planName: "P",
    dayName: "A",
    completedAt: date,
    exercises: [{ id: "e", name, sets: sets.length, reps: "5", muscleGroup: "Legs" } as never],
    exerciseProgress: [{ sets } as never],
  };
}

describe("exerciseHistory", () => {
  it("returns null without logged sets", () => {
    expect(exerciseHistory([], "Squat")).toBeNull();
    expect(
      exerciseHistory([session("2026-12-01T10:00:00Z", "Squat", [set("80", "5", { completed: false })])], "Squat"),
    ).toBeNull();
  });

  it("orders sessions oldest first, whatever order history comes in", () => {
    const h = exerciseHistory(
      [
        session("2026-12-08T10:00:00Z", "Squat", [set("85", "5")]),
        session("2026-12-01T10:00:00Z", "Squat", [set("80", "5")]),
      ],
      "squat",
    )!;
    expect(h.sessions.map((s) => s.top.weight)).toEqual([80, 85]);
  });

  it("ranks the best set by estimated 1RM, not weight × reps", () => {
    const h = exerciseHistory(
      [session("2026-12-01T10:00:00Z", "Squat", [set("50", "12"), set("80", "5")])],
      "Squat",
    )!;
    expect(h.best.set).toEqual({ weight: 80, reps: 5 });
    expect(h.best.metric).toBe(93);
  });

  it("skips warm-ups and reads German decimals", () => {
    const h = exerciseHistory(
      [session("2026-12-01T10:00:00Z", "Squat", [set("100", "5", { setType: "warmup" }), set("77,5", "7")])],
      "Squat",
    )!;
    expect(h.totalSets).toBe(1);
    expect(h.best.set.weight).toBe(77.5);
    expect(h.totalVolume).toBeCloseTo(542.5);
  });

  it("uses reps as the metric when nothing carried load", () => {
    const h = exerciseHistory(
      [
        session("2026-12-01T10:00:00Z", "Push-up", [set("", "12"), set("", "15")]),
        session("2026-12-03T10:00:00Z", "Push-up", [set("0", "18")]),
      ],
      "Push-up",
    )!;
    expect(h.repsOnly).toBe(true);
    expect(h.sessions.map((s) => s.metric)).toEqual([15, 18]);
    expect(h.best.date).toBe("2026-12-03T10:00:00Z");
  });
});
