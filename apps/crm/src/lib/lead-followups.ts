import { z } from "zod";

export const CRM_TIME_ZONE = "America/Santo_Domingo";
export const FOLLOWUP_TYPES = ["call", "visit", "test_drive", "delivery", "task"] as const;
export const FOLLOWUP_TYPE_LABELS: Record<(typeof FOLLOWUP_TYPES)[number], string> = {
  call: "Llamada",
  visit: "Visita",
  test_drive: "Prueba de manejo",
  delivery: "Entrega",
  task: "Tarea"
};
export const FOLLOWUP_STATUS_LABELS = { pending: "Pendiente", completed: "Completado", cancelled: "Cancelado" } as const;

export const followupTypeSchema = z.enum(FOLLOWUP_TYPES);
export const followupNoteSchema = z.string().trim().max(2000, "La nota no puede superar 2,000 caracteres");

const localDateTimeFormatter = new Intl.DateTimeFormat("en-US", {
  timeZone: CRM_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23"
});

function getDateParts(value: string): [number, number, number] | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? [year, month, day]
    : null;
}

function localDateTimeToDate(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const wallClockAsUtc = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(wallClockAsUtc);
  if (
    check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day ||
    check.getUTCHours() !== hour || check.getUTCMinutes() !== minute
  ) return null;

  let instant = wallClockAsUtc;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const parts = Object.fromEntries(localDateTimeFormatter.formatToParts(new Date(instant)).map(({ type, value: part }) => [type, part]));
    const displayedAsUtc = Date.UTC(
      Number(parts.year), Number(parts.month) - 1, Number(parts.day),
      Number(parts.hour), Number(parts.minute), Number(parts.second)
    );
    instant = wallClockAsUtc - (displayedAsUtc - instant);
  }
  return new Date(instant);
}

export function localDateTimeToIso(value: string): string | null {
  const date = localDateTimeToDate(value);
  return date && Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

export function formatLocalDateTimeInput(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = Object.fromEntries(localDateTimeFormatter.formatToParts(date).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}

export function formatLocalDateKey(value: string): string | null {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return null;
  const parts = Object.fromEntries(localDateTimeFormatter.formatToParts(date).map(({ type, value: part }) => [type, part]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

export function getAgendaRange(date: string, view: "day" | "week"): { start: string; end: string } | null {
  const parts = getDateParts(date);
  if (!parts) return null;
  let [year, month, day] = parts;
  if (view === "week") {
    const dayOfWeek = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
    const mondayOffset = (dayOfWeek + 6) % 7;
    const monday = new Date(Date.UTC(year, month - 1, day - mondayOffset));
    year = monday.getUTCFullYear();
    month = monday.getUTCMonth() + 1;
    day = monday.getUTCDate();
  }

  const firstDay = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const firstParts = getDateParts(firstDay);
  if (!firstParts) return null;
  const dayCount = view === "day" ? 1 : 7;
  const next = new Date(Date.UTC(firstParts[0], firstParts[1] - 1, firstParts[2] + dayCount));
  const nextDay = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, "0")}-${String(next.getUTCDate()).padStart(2, "0")}`;
  const start = localDateTimeToIso(`${firstDay}T00:00`);
  const end = localDateTimeToIso(`${nextDay}T00:00`);
  return start && end ? { start, end } : null;
}

export function shiftAgendaDate(date: string, amount: number, view: "day" | "week"): string | null {
  const parts = getDateParts(date);
  if (!parts || !Number.isInteger(amount)) return null;
  const shifted = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + amount * (view === "day" ? 1 : 7)));
  return `${shifted.getUTCFullYear()}-${String(shifted.getUTCMonth() + 1).padStart(2, "0")}-${String(shifted.getUTCDate()).padStart(2, "0")}`;
}

export function isFollowupOverdue(status: string, scheduledAt: string, now: string): boolean {
  const scheduled = Date.parse(scheduledAt);
  const current = Date.parse(now);
  return status === "pending" && Number.isFinite(scheduled) && Number.isFinite(current) && scheduled < current;
}

export function canTransitionFollowupStatus(current: string, next: string): boolean {
  return current === "pending" && (next === "completed" || next === "cancelled");
}
