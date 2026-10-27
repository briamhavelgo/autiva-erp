import * as Sentry from "@sentry/nextjs";

export type LogLevel = "info" | "warn" | "error";

export function logEvent(level: LogLevel, event: string, context: Record<string, unknown> = {}): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...context
  });
  const tags: Record<string, string> = { event };
  for (const key of ["status", "reason", "route"] as const) {
    const value = context[key];
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
      tags[key] = String(value);
    }
  }
  if (level === "error") {
    console.error(line);
    Sentry.captureMessage(event, { level: "error", tags, extra: context });
  } else if (level === "warn") {
    console.warn(line);
    Sentry.captureMessage(event, { level: "warning", tags, extra: context });
  } else {
    console.log(line);
  }
}
