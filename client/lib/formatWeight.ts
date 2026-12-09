import i18n from "i18next";

/**
 * A weight the way the app's language writes it: "77,5" in German, "77.5" in
 * English, at most two decimals, no trailing zeros. Raw numbers printed
 * "77.5 kg" in German screens.
 */
export function formatKg(kg: number | string): string {
  const n = typeof kg === "number" ? kg : parseFloat(String(kg).replace(",", "."));
  if (!Number.isFinite(n)) return String(kg);
  return n.toLocaleString(i18n.language || "de", { maximumFractionDigits: 2 });
}

/** Translation params with every `kg` / `weight` number written by formatKg. */
export function kgParams<T extends Record<string, unknown>>(params: T | undefined): T {
  const out: Record<string, unknown> = { ...(params ?? {}) };
  for (const k of ["kg", "weight"]) {
    if (typeof out[k] === "number") out[k] = formatKg(out[k] as number);
  }
  return out as T;
}
