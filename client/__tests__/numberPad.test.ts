import { describe, expect, it } from "vitest";

import { addToCount, addToWeight, applyPadKey, displayNumber, weightAdjustments } from "@/lib/numberPad";

const weight = (current: string, keys: Parameters<typeof applyPadKey>[1][], fresh = true) =>
  keys.reduce((v, k, i) => applyPadKey(v, k, { decimal: true, fresh: fresh && i === 0 }), current);

describe("applyPadKey", () => {
  it("types over the shown value with the first key, then appends", () => {
    expect(weight("60", ["6", "2", ".", "5"])).toBe("62.5");
  });

  it("keeps one decimal separator and one decimal place", () => {
    expect(weight("", ["8", ".", ".", "2", "5"])).toBe("8.2");
  });

  it("starts a bare decimal with a zero and drops a leading zero", () => {
    expect(weight("", ["."])).toBe("0.");
    expect(weight("", ["0", "7"])).toBe("7");
  });

  it("caps whole numbers at three digits", () => {
    expect(weight("", ["1", "2", "3", "4"])).toBe("123");
  });

  it("deletes the last digit, or clears on a fresh field", () => {
    expect(applyPadKey("62.5", "back", { decimal: true, fresh: false })).toBe("62.");
    expect(applyPadKey("62.5", "back", { decimal: true, fresh: true })).toBe("");
  });

  it("ignores the decimal key for reps", () => {
    expect(applyPadKey("8", ".", { decimal: false, fresh: false })).toBe("8");
  });
});

describe("quick adjust", () => {
  it("adds plate steps and never goes below zero", () => {
    expect(addToWeight("60", 2.5)).toBe("62.5");
    expect(addToWeight("1", -2.5)).toBe("0");
    expect(addToCount("8", -1)).toBe("7");
    expect(addToCount("0", -1)).toBe("0");
  });
});

it("writes the decimal the German way", () => {
  expect(displayNumber("62.5", "de")).toBe("62,5");
  expect(displayNumber("62.5", "en")).toBe("62.5");
});

describe("weightAdjustments", () => {
  it("steps to weights that exist for the gear", () => {
    expect(weightAdjustments("kettlebell", "32")).toEqual([-4, 4, 8]);
    expect(weightAdjustments("dumbbell", "8")).toEqual([-1, 1, 2]);
    expect(weightAdjustments("dumbbell", "22")).toEqual([-2, 2, 4]);
    expect(weightAdjustments("machine", "50")).toEqual([-5, 5, 10]);
    expect(weightAdjustments("barbell", "92,5")).toEqual([-2.5, 2.5, 5]);
  });

  it("snaps an odd weight onto the next real one", () => {
    expect(weightAdjustments("kettlebell", "33")).toEqual([-1, 3, 7]);
  });

  it("keeps 2,5 steps without known gear, and drops a step that goes nowhere", () => {
    expect(weightAdjustments(undefined, "10")).toEqual([-2.5, 2.5, 5]);
    expect(weightAdjustments("kettlebell", "48")).toEqual([-8]);
  });
});
