import { describe, expect, it } from "vitest";

import { restOverridesFor } from "@/lib/restByExercise";
import type { Exercise } from "@/lib/storage";

const ex = (id: string, name: string) => ({ id, name, sets: 3, reps: "8" }) as Exercise;

describe("restOverridesFor", () => {
  it("maps saved pauses onto this workout's exercise ids by name", () => {
    const saved = { "bench press": 120, "face pull": 0 };
    expect(restOverridesFor([ex("a", "Bench Press"), ex("b", "Face Pull"), ex("c", "Row")], saved)).toEqual({
      a: 120,
    });
  });
});
