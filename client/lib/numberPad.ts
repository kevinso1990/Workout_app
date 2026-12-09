/** A key of the workout number pad. "." is the decimal key, "back" deletes. */
export type PadKey = "0" | "1" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "." | "back";

/**
 * What a field holds after one key. The first key after opening (or after
 * moving to the field) replaces the value — the number shown is last time's or
 * the suggestion, and you type the new one over it — later keys append.
 * Weight takes one decimal separator and one decimal place (62.5); reps and
 * seconds are whole numbers.
 */
export function applyPadKey(
  current: string,
  key: PadKey,
  opts: { decimal: boolean; fresh: boolean },
): string {
  const base = opts.fresh ? "" : current;
  if (key === "back") return opts.fresh ? "" : base.slice(0, -1);
  if (key === ".") {
    if (!opts.decimal || base.includes(".")) return base;
    return base === "" ? "0." : `${base}.`;
  }
  const [whole, fraction] = base.split(".");
  if (fraction !== undefined) {
    return fraction.length >= 1 ? base : base + key;
  }
  if (whole === "0") return key;
  // 500 kg and 100 reps are the clamps on save; three digits covers both.
  if (whole.length >= 3) return base;
  return base + key;
}

/** Adds `delta` to a weight field, never below zero, one decimal at most. */
export function addToWeight(current: string, delta: number): string {
  const n = parseFloat(current.replace(",", ".")) || 0;
  const next = Math.max(0, Math.round((n + delta) * 10) / 10);
  return next % 1 === 0 ? String(next) : next.toFixed(1);
}

/** Adds `delta` to a reps/seconds field, never below zero. */
export function addToCount(current: string, delta: number): string {
  const n = parseInt(current, 10) || 0;
  return String(Math.max(0, n + delta));
}

/** "62.5" shown the way the language writes it ("62,5" in German). */
export function displayNumber(value: string, language: string): string {
  return language.startsWith("de") ? value.replace(".", ",") : value;
}
