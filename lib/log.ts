/**
 * One-line JSON logs (docker logs / CloudWatch friendly). Values pass through
 * redact(): API keys and long payloads never reach the log, and prompts are
 * logged by length only.
 */
const SECRET = /(sk-or-v1-|sk-|AIza|Bearer\s+)[A-Za-z0-9_\-.]{8,}/g;

function redact(v: unknown): unknown {
  if (typeof v === "string") return v.replace(SECRET, "$1***").slice(0, 500);
  if (Array.isArray(v)) return v.slice(0, 20).map(redact);
  if (v && typeof v === "object") {
    return Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, redact(x)]));
  }
  return v;
}

function emit(level: "info" | "warn" | "error", event: string, fields: Record<string, unknown> = {}) {
  const line = JSON.stringify({ t: new Date().toISOString(), level, event, ...(redact(fields) as object) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (event: string, fields?: Record<string, unknown>) => emit("info", event, fields),
  warn: (event: string, fields?: Record<string, unknown>) => emit("warn", event, fields),
  error: (event: string, fields?: Record<string, unknown>) => emit("error", event, fields),
};

/** A message safe to show the learner: no stack, no paths, no keys. */
export function publicError(e: unknown, fallback = "Something went wrong."): string {
  const msg = String((e as any)?.message ?? e ?? "").replace(SECRET, "$1***");
  if (!msg || /ENOENT|EACCES|at\s+\S+\s+\(|\/[a-z]+\/[a-z]+\//i.test(msg)) return fallback;
  return msg.slice(0, 1200);
}
