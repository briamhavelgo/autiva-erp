import * as Sentry from "@sentry/nextjs";

export type LogLevel = "info" | "warn" | "error";

export function logEvent(level: LogLevel, event: string, context: Record<string, unknown> = {}): void {
  const line = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...context
  });
  if (level === "error") {
    console.error(line);
    Sentry.captureMessage(event, { level: "error", tags: { event }, extra: context });
  } else if (level === "warn") {
    console.warn(line);
    Sentry.captureMessage(event, { level: "warning", tags: { event }, extra: context });
  } else {
    console.log(line);
  }
}
