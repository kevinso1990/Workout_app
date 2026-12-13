/** Structured import failure for UI + logs (fetch, HTTP, timeout, ATS). */
export class ImportRequestError extends Error {
  readonly statusCode: number | null;
  readonly responseBodyPreview: string | null;
  readonly nativeMessage: string;
  readonly url: string;

  constructor(params: {
    statusCode: number | null;
    nativeMessage: string;
    responseBodyPreview?: string | null;
    url: string;
  }) {
    const body = params.responseBodyPreview?.trim().slice(0, 100) ?? null;
    const statusLabel =
      params.statusCode != null ? String(params.statusCode) : "Network";
    const message = `Import Error: [${statusLabel}] | Message: ${params.nativeMessage}${
      body ? ` | Body: ${body}` : ""
    }`;
    super(message);
    this.name = "ImportRequestError";
    this.statusCode = params.statusCode;
    this.nativeMessage = params.nativeMessage;
    this.responseBodyPreview = body;
    this.url = params.url;
  }
}

/** True when the server's AI budget ran out, as opposed to a real error. */
export function isAiQuotaFailure(e: unknown): boolean {
  const raw =
    e instanceof ImportRequestError
      ? `${e.nativeMessage} ${e.responseBodyPreview ?? ""}`
      : e instanceof Error
        ? e.message
        : "";
  const lower = raw.toLowerCase();
  return (
    lower.includes("prepayment credits") ||
    lower.includes("ki-kontingent") ||
    (lower.includes("credit") && lower.includes("depleted")) ||
    lower.includes("all gemini models failed")
  );
}

export function formatImportFailure(
  e: unknown,
  fallback = "Unknown import failure",
): string {
  const raw =
    e instanceof ImportRequestError
      ? e.nativeMessage || e.message
      : e instanceof Error
        ? e.message
        : fallback;

  const lower = raw.toLowerCase();
  if (
    lower.includes("prepayment credits") ||
    lower.includes("ki-kontingent") ||
    (lower.includes("credit") && lower.includes("depleted")) ||
    lower.includes("all gemini models failed")
  ) {
    return (
      "Import Error: KI-Kontingent auf dem Server erschöpft. " +
      "PDF-Import braucht ein gültiges Gemini- oder Claude-API-Guthaben. " +
      "Bitte später erneut versuchen oder Plan manuell anlegen."
    );
  }

  if (e instanceof ImportRequestError) return e.message;
  if (e instanceof Error)
    return `Import Error: [Network] | Message: ${e.message}`;
  return `Import Error: [Network] | Message: ${fallback}`;
}
