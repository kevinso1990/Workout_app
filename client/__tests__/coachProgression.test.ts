import { describe, expect, it } from "vitest";

import {
  computeAdaptiveProgression,
  gearFor,
  roundLoad,
  stepLoad,
  type LoggedSetSnapshot,
} from "@shared/coachProgression";

const sets = (weight: number, ...reps: number[]): LoggedSetSnapshot[] =>
  reps.map((r) => ({ weight: String(weight), reps: String(r), completed: true }));

const next = (exerciseName: string, targetRepsLabel: string, lastSets: LoggedSetSnapshot[], equipment?: string) =>
  computeAdaptiveProgression({
    exerciseName,
    equipment,
    targetRepsLabel,
    plannedSetCount: lastSets.length,
    lastSets,
    conservativeCyclesRemaining: 0,
  });

describe("gear", () => {
  it("reads the equipment from the catalog, else from the name", () => {
    expect(gearFor("Goblet Squat", "kettlebells")).toBe("kettlebell");
    expect(gearFor("KB Swing")).toBe("kettlebell");
    expect(gearFor("Kurzhantel-Bankdrücken")).toBe("dumbbell");
    expect(gearFor("Latzug")).toBe("cable");
    expect(gearFor("Leg Press")).toBe("machine");
    expect(gearFor("Barbell Squat")).toBe("barbell");
  });

  it("only offers weights that exist", () => {
    expect(roundLoad("kettlebell", 23.75)).toBe(24);
    expect(stepLoad("kettlebell", 16, 1)).toBe(20);
    expect(stepLoad("kettlebell", 16, -1)).toBe(14);
    expect(roundLoad("dumbbell", 22.5)).toBe(22);
    expect(stepLoad("dumbbell", 8, 1)).toBe(9);
    expect(stepLoad("barbell", 80, 1)).toBe(82.5);
    expect(stepLoad("machine", 130, 1)).toBe(135);
    expect(roundLoad("barbell", 10)).toBe(20);
  });
});

describe("double progression", () => {
  it("goes up when every set reached the top of the range", () => {
    const r = next("Barbell Squat", "6-8", sets(70, 8, 8, 8, 8))!;
    expect(r.confidence).toBe("increase");
    expect(r.recommendedWeight).toBe(72.5);
    // What 70 × 8 is worth on 72.5 kg.
    expect(r.recommendedReps).toBe(7);
  });

  it("goes up on a fixed target hit in every set", () => {
    expect(next("Romanian Deadlift", "5", sets(80, 5, 5, 5, 5))!.recommendedWeight).toBe(82.5);
  });

  it("holds for one or two missed reps and asks for one more", () => {
    const r = next("Incline Dumbbell Press", "10", sets(22, 10, 10, 9))!;
    expect(r.confidence).toBe("hold");
    expect(r.recommendedWeight).toBe(22);
    expect(r.recommendedReps).toBe(10);
  });

  it("goes one loadable step down when the sets fell well short", () => {
    const r = next("Barbell Bench Press", "8", sets(80, 6, 5, 5))!;
    expect(r.confidence).toBe("decrease");
    expect(r.recommendedWeight).toBeLessThan(80);
    expect(r.recommendedWeight % 2.5).toBe(0);
  });

  it("does not go up with sets left out", () => {
    const r = computeAdaptiveProgression({
      exerciseName: "Barbell Squat",
      targetRepsLabel: "5",
      plannedSetCount: 4,
      lastSets: sets(100, 5, 5),
      conservativeCyclesRemaining: 0,
    })!;
    expect(r.confidence).toBe("hold");
  });
});

describe("big jumps (kettlebell, light dumbbells, cable stacks)", () => {
  it("earns the next bell with two reps above the range", () => {
    expect(next("Kettlebell Goblet Squat", "10", sets(16, 10, 10, 10))!.confidence).toBe("hold");
    expect(next("Kettlebell Goblet Squat", "10", sets(16, 12, 12, 12))!.recommendedWeight).toBe(20);
  });

  it("holds the new bell while the reps come back", () => {
    const r = next("Kettlebell Goblet Squat", "10", sets(20, 7, 7, 6))!;
    expect(r.confidence).toBe("hold");
    expect(r.recommendedWeight).toBe(20);
    expect(r.recommendedReps).toBe(10);
  });

  it("says why it holds: reps short, or a big jump ahead", () => {
    const short = next("Kettlebell Romanian Deadlift", "10", sets(32, 9, 9, 8))!;
    expect(short.contextKey).toBe("standardHold");
    expect(short.contextParams).toMatchObject({ reps: 10 });
    const jump = next("Kettlebell Goblet Squat", "10", sets(16, 10, 10, 10))!;
    expect(jump.contextKey).toBe("holdBeforeJump");
    expect(jump.contextParams).toEqual({ reps: 11, earn: 12, kg: 4 });
    expect(next("Kniebeuge", "8", sets(80, 7, 7, 6))!.contextKey).toBe("standardHold");
  });

  it("steps back only when the jump clearly failed", () => {
    expect(next("Kettlebell Bulgarian Split Squat", "8", sets(20, 4, 4, 3))!.recommendedWeight).toBe(16);
  });
});
