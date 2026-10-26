import * as Sentry from "@sentry/nextjs";

const SENSITIVE_KEY = /(cedula|rnc|document|password|passphrase|cert|token|secret|api[_-]?key)/i;

function scrub(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[redacted]";
  if (Array.isArray(value)) return value.map((item) => scrub(item, depth + 1));
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, item]) => [
        key,
        SENSITIVE_KEY.test(key) ? "[redacted]" : scrub(item, depth + 1)
      ])
    );
  }
  return value;
}

Sentry.init({
  dsn: process.env.SENTRY_DSN,
  enabled: Boolean(process.env.SENTRY_DSN),
  environment: process.env.VERCEL_ENV ?? process.env.NODE_ENV,
  tracesSampleRate: 0,
  dataCollection: {
    userInfo: false,
    graphQL: { document: false, variables: false },
    genAI: { inputs: false, outputs: false },
    databaseQueryData: false,
    queues: false,
    httpBodies: [],
    httpHeaders: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
    cookies: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] },
    urlQueryParams: { deny: ["forwarded", "-ip", "remote-", "via", "-user"] }
  },
  beforeSend(event) {
    delete event.user;
    if (event.request) {
      delete event.request.data;
      delete event.request.headers;
      delete event.request.cookies;
      delete event.request.query_string;
    }
    if (event.extra) event.extra = scrub(event.extra) as Record<string, unknown>;
    if (event.contexts) event.contexts = scrub(event.contexts) as typeof event.contexts;
    return event;
  }
});
