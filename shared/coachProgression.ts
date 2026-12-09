/**
 * Conservative, volume-aware auto-progression (shared client + server).
 * AI suggests; the athlete always has final control in the UI.
 */

export type ProgressionConfidence = "increase" | "hold" | "decrease";

export type ProgressionContextKey =
  | "volumeProtectionHold"
  | "volumeProtectionDeload"
  | "conservativeMode"
  | "standardIncrease"
  | "standardHold"
  | "holdBeforeJump"
  | "standardDecrease";

export interface LoggedSetSnapshot {
  weight: string;
  reps: string;
  rating?: "green" | "yellow" | "red" | null;
  completed?: boolean;
}

export interface VolumePerformanceAnalysis {
  totalTargetReps: number;
  totalLoggedReps: number;
  ratio: number;
  /** Logged volume below 90% of prescribed reps. */
  underperformed: boolean;
  /** Sharp drop in later sets or ratio below ~75%. */
  severe: boolean;
}

export interface AdaptiveProgressionInput {
  exerciseName: string;
  /** Catalog equipment slug, when known; otherwise the name decides. */
  equipment?: string | null;
  targetRepsLabel: string;
  targetRepsNumber?: number | null;
  plannedSetCount: number;
  lastSets: LoggedSetSnapshot[];
  conservativeCyclesRemaining: number;
}

export interface AdaptiveProgressionResult {
  recommendedWeight: number;
  recommendedReps: number;
  confidence: ProgressionConfidence;
  contextKey: ProgressionContextKey;
  contextParams?: Record<string, string | number>;
  /** Human-readable fallback (English) for legacy UI. */
  reason: string;
  /** Weight the engine suggested before any in-session edits (override tracking). */
  suggestedWeightKg: number;
  previousWorkingWeightKg: number;
}

/** What the weight is loaded on; it decides the jumps that exist. */
export type Gear = "barbell" | "dumbbell" | "kettlebell" | "cable" | "machine" | "other";

/**
 * Kettlebells a gym or a home set actually has. A target between two bells
 * ("23,75 kg") can't be picked up.
 */
const KETTLEBELLS = [4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 48];

export function gearFor(exerciseName: string, equipment?: string | null): Gear {
  const e = (equipment ?? "").toLowerCase();
  if (e.includes("kettlebell")) return "kettlebell";
  if (e.includes("dumbbell")) return "dumbbell";
  if (e.includes("cable")) return "cable";
  if (e.includes("machine")) return "machine";
  if (e.includes("barbell") || e.includes("e-z")) return "barbell";
  const n = ` ${exerciseName.toLowerCase()} `;
  if (/kettlebell|\bkb\b/.test(n)) return "kettlebell";
  if (/dumbbell|kurzhantel|\bkh\b|\bdb\b/.test(n)) return "dumbbell";
  if (/cable|kabel|seilzug|pulldown|latzug|face pull|pushdown|rudern sitzend|seated cable/.test(n)) return "cable";
  if (/machine|maschine|leg press|beinpresse|hack|leg curl|beinbeuger|leg extension|beinstrecker|pec deck|butterfly/.test(n)) return "machine";
  if (/barbell|langhantel|\blh\b|squat|kniebeuge|deadlift|kreuzheben|bench|bankdr|hip thrust|overhead press|row/.test(n)) return "barbell";
  return "other";
}

function stepFor(gear: Gear, w: number): number {
  switch (gear) {
    case "barbell":
      return 2.5;
    case "dumbbell":
      return w < 10 ? 1 : 2;
    case "machine":
      return 5;
    default:
      return 2.5;
  }
}

/** The loadable weight nearest to `w`. */
export function roundLoad(gear: Gear, w: number): number {
  if (gear === "kettlebell") {
    return KETTLEBELLS.reduce((best, k) => (Math.abs(k - w) < Math.abs(best - w) ? k : best));
  }
  const step = stepFor(gear, w);
  const rounded = Math.round(w / step) * step;
  return gear === "barbell" ? Math.max(20, rounded) : Math.max(0, rounded);
}

/** One loadable jump up or down from `w`. */
export function stepLoad(gear: Gear, w: number, dir: 1 | -1): number {
  if (gear === "kettlebell") {
    const next = dir > 0 ? KETTLEBELLS.find((k) => k > w + 0.01) : [...KETTLEBELLS].reverse().find((k) => k < w - 0.01);
    return next ?? w;
  }
  return roundLoad(gear, w + dir * stepFor(gear, w));
}

/** "8-12" → 8 and 12; "10" → 10 and 10. */
export function parseRepRange(
  repsLabel: string,
  targetRepsNumber?: number | null,
): { lo: number; hi: number } {
  const lo = parseTargetRepsPerSet(repsLabel, targetRepsNumber);
  const range = (repsLabel || "").match(/(\d+)\s*[-–]\s*(\d+)/);
  const hi = range ? Math.max(lo, parseInt(range[2], 10) || lo) : lo;
  return { lo, hi };
}

/** Parse plan rep prescription to a single target per working set. */
export function parseTargetRepsPerSet(
  repsLabel: string,
  targetRepsNumber?: number | null,
): number {
  if (targetRepsNumber != null && Number.isFinite(targetRepsNumber) && targetRepsNumber > 0) {
    return Math.floor(targetRepsNumber);
  }
  const t = (repsLabel || "").trim();
  const range = t.match(/(\d+)\s*[-–]\s*(\d+)/);
  if (range) {
    const lo = parseInt(range[1], 10);
    if (Number.isFinite(lo) && lo > 0) return lo;
  }
  const n = parseInt(t.replace(/\D/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 8;
}

function parseLoggedReps(reps: string): number {
  const n = parseInt(String(reps).replace(/\D/g, ""), 10);
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function parseLoggedWeight(weight: string): number {
  const n = parseFloat(String(weight).replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : 0;
}

function completedSets(lastSets: LoggedSetSnapshot[]): LoggedSetSnapshot[] {
  return lastSets.filter((s) => {
    const reps = parseLoggedReps(s.reps);
    return reps > 0 && (s.completed !== false);
  });
}

/** Previous session working weight (heaviest completed set). */
export function previousWorkingWeightKg(lastSets: LoggedSetSnapshot[]): number {
  const weights = completedSets(lastSets)
    .map((s) => parseLoggedWeight(s.weight))
    .filter((w) => w > 0);
  return weights.length ? Math.max(...weights) : 0;
}

/**
 * Compare target reps vs logged reps across completed sets.
 * Example: 10-10-10 target vs 10-8-6 logged → underperformed + severe.
 */
export function analyzeVolumePerformance(
  lastSets: LoggedSetSnapshot[],
  targetRepsPerSet: number,
): VolumePerformanceAnalysis | null {
  const done = completedSets(lastSets);
  if (done.length === 0 || targetRepsPerSet <= 0) return null;

  const loggedReps = done.map((s) => parseLoggedReps(s.reps));
  const totalTargetReps = done.length * targetRepsPerSet;
  const totalLoggedReps = loggedReps.reduce((a, b) => a + b, 0);
  const ratio = totalTargetReps > 0 ? totalLoggedReps / totalTargetReps : 1;

  const underperformed = ratio < 0.9;

  const finalTwo = loggedReps.slice(-2);
  const lateDrop =
    finalTwo.length >= 2 &&
    finalTwo[0] >= targetRepsPerSet * 0.85 &&
    finalTwo[finalTwo.length - 1] < targetRepsPerSet * 0.75;

  const lastBelow =
    loggedReps.length > 0 &&
    loggedReps[loggedReps.length - 1] < targetRepsPerSet * 0.7;

  const severe = ratio < 0.75 || lateDrop || lastBelow;

  return {
    totalTargetReps,
    totalLoggedReps,
    ratio,
    underperformed,
    severe,
  };
}

/**
 * Core progression: volume protection → conservative mode → standard e1RM rules.
 */
export function computeAdaptiveProgression(
  input: AdaptiveProgressionInput,
): AdaptiveProgressionResult | null {
  const valid = completedSets(input.lastSets);
  if (valid.length === 0) return null;

  const targetRepsPerSet = parseTargetRepsPerSet(
    input.targetRepsLabel,
    input.targetRepsNumber,
  );
  const wPrev = previousWorkingWeightKg(input.lastSets);
  if (wPrev <= 0) return null;

  const gear = gearFor(input.exerciseName, input.equipment);
  const { lo, hi } = parseRepRange(input.targetRepsLabel, input.targetRepsNumber);
  const minW = gear === "barbell" ? 20 : 0;

  const volume = analyzeVolumePerformance(input.lastSets, targetRepsPerSet);
  // A kettlebell, a light dumbbell or a cable stack jumps 8 % or more at a
  // time. Right after such a jump the reps drop below the range and have to
  // be built back up at the new weight; cutting back then sent the athlete
  // down and up again every session (20 → 24 → 20 kg).
  const bigJump = stepLoad(gear, wPrev, 1) - wPrev >= wPrev * 0.08;
  const severe = bigJump ? (volume?.ratio ?? 1) < 0.6 : volume?.severe;

  if (severe && volume) {
    // Sets fell well short: about a tenth off, on weight that exists.
    const recommendedWeight = Math.max(minW, roundLoad(gear, wPrev * 0.9));
    return {
      recommendedWeight,
      recommendedReps: targetRepsPerSet,
      confidence: "decrease",
      contextKey: "volumeProtectionDeload",
      contextParams: { percent: 10 },
      reason: `Reps fell short (${volume.totalLoggedReps}/${volume.totalTargetReps}) — slight deload`,
      suggestedWeightKg: recommendedWeight,
      previousWorkingWeightKg: wPrev,
    };
  }

  if (input.conservativeCyclesRemaining > 0) {
    return {
      recommendedWeight: wPrev,
      recommendedReps: targetRepsPerSet,
      confidence: "hold",
      contextKey: "conservativeMode",
      contextParams: { cycles: input.conservativeCyclesRemaining },
      reason: "Conservative mode — matching your recent custom targets",
      suggestedWeightKg: wPrev,
      previousWorkingWeightKg: wPrev,
    };
  }

  // Double progression on the working weight: every planned set at the top
  // of the range (or at the fixed target) earns the next jump; up to two reps
  // short holds — a 10/10/9 or the first session after a jump is normal, not
  // a reason to go lighter (that sent the weight down and up every session).
  const working = valid.filter((s) => Math.abs(parseLoggedWeight(s.weight) - wPrev) < 0.01);
  const reps = working.map((s) => parseLoggedReps(s.reps));
  const worst = Math.min(...reps);
  const allSetsDone = working.length >= Math.max(1, input.plannedSetCount);

  // Before a big jump, earn it with two reps above the range: 16 kg × 10
  // carries over to 20 kg × 8; 16 kg × 8 left the athlete at 20 kg × 3.
  const earnJump = bigJump ? hi + 2 : hi;

  let recommendedWeight: number;
  let recommendedReps = lo;
  let confidence: ProgressionConfidence;
  let contextKey: ProgressionContextKey;
  let reason: string;

  if (allSetsDone && worst >= earnJump) {
    recommendedWeight = stepLoad(gear, wPrev, 1);
    // What last time's sets are worth on the new weight (Epley), within the
    // plan's range: 70 kg × 8 → 72.5 kg × 7, not straight back to 6. Rounded,
    // not floored: those sets stopped at the target, not at failure.
    const e1rm = wPrev * (1 + worst / 30);
    const expected = Math.round(30 * (e1rm / recommendedWeight - 1));
    recommendedReps = Math.min(hi, Math.max(lo, expected));
    confidence = "increase";
    contextKey = "standardIncrease";
    reason = `All sets hit ${earnJump} — next weight up`;
  } else if (worst >= (bigJump ? Math.ceil(lo * 0.6) : Math.max(1, lo - 2))) {
    // Same weight, one rep more than the weakest set: something to beat
    // today even when the weight doesn't move.
    recommendedWeight = wPrev;
    recommendedReps = Math.min(earnJump, Math.max(lo, worst + 1));
    confidence = "hold";
    // Hit the range but the next weight is a big jump (kettlebell 32 → 36):
    // say so, instead of "you hit the target" with no visible reason to wait.
    contextKey = allSetsDone && worst >= hi && bigJump ? "holdBeforeJump" : "standardHold";
    reason = `Worst set hit ${worst} reps — same weight, aim for ${recommendedReps}`;
  } else {
    recommendedWeight = stepLoad(gear, wPrev, -1);
    confidence = "decrease";
    contextKey = "standardDecrease";
    reason = `Worst set hit only ${worst} reps — one step lighter`;
  }

  recommendedWeight = Math.max(recommendedWeight, minW);

  return {
    recommendedWeight,
    recommendedReps,
    confidence,
    contextKey,
    contextParams:
      contextKey === "standardIncrease"
        ? { kg: Math.round((recommendedWeight - wPrev) * 100) / 100 }
        : contextKey === "standardHold" || contextKey === "holdBeforeJump"
          ? { reps: recommendedReps, earn: earnJump, kg: Math.round((stepLoad(gear, wPrev, 1) - wPrev) * 100) / 100 }
          : undefined,
    reason,
    suggestedWeightKg: recommendedWeight,
    previousWorkingWeightKg: wPrev,
  };
}

/** User logged below the engine suggestion (manual override downward). */
export function didUserOverrideSuggestion(
  suggestedWeightKg: number,
  maxLoggedWeightKg: number,
  epsilonKg = 0.25,
): boolean {
  if (suggestedWeightKg <= 0 || maxLoggedWeightKg <= 0) return false;
  return maxLoggedWeightKg < suggestedWeightKg - epsilonKg;
}
