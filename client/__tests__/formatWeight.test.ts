import i18n from "i18next";
import { beforeAll, describe, expect, it } from "vitest";
import { formatKg, kgParams } from "@/lib/formatWeight";

describe("formatKg", () => {
  beforeAll(async () => {
    if (!i18n.isInitialized) await i18n.init({ lng: "de", resources: {} });
    await i18n.changeLanguage("de");
  });

  it("writes German decimals with a comma and drops trailing zeros", () => {
    expect(formatKg(77.5)).toBe("77,5");
    expect(formatKg(80)).toBe("80");
    expect(formatKg("92.5")).toBe("92,5");
    expect(formatKg(1.25)).toBe("1,25");
  });

  it("formats kg and weight params, leaves the rest", () => {
    expect(kgParams({ kg: 2.5, reps: 8 })).toEqual({ kg: "2,5", reps: 8 });
    expect(kgParams(undefined)).toEqual({});
  });

  it("writes English with a point", async () => {
    await i18n.changeLanguage("en");
    expect(formatKg(77.5)).toBe("77.5");
    await i18n.changeLanguage("de");
  });
});
