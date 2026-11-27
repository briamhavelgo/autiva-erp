import { AGREEMENT_TYPE_LABELS, type AgreementType, isValidCalendarDate, normalizeCommittedTime } from "@/lib/sale-agreements";

// Calendario de entregas y acuerdos (tarjeta #33). Las fechas de los acuerdos son solo fecha; la entrega del
// vehículo viene de la agenda del prospecto y trae hora en zona de Santo Domingo. Confirmar con negocio si cada
// compromiso necesita hora.
export const CALENDAR_TIME_ZONE = "America/Santo_Domingo";

export const CALENDAR_KINDS = ["delivery", "benefit", "review", "gift", "other"] as const;
export type CalendarKind = (typeof CALENDAR_KINDS)[number];
export const CALENDAR_KIND_LABELS: Record<CalendarKind, string> = {
  delivery: "Entrega del vehículo",
  benefit: AGREEMENT_TYPE_LABELS.benefit,
  review: AGREEMENT_TYPE_LABELS.review,
  gift: AGREEMENT_TYPE_LABELS.gift,
  other: AGREEMENT_TYPE_LABELS.other
};

export const CALENDAR_STATUSES = ["pending", "fulfilled", "cancelled"] as const;
export type CalendarStatus = (typeof CALENDAR_STATUSES)[number];

export interface CalendarItem {
  key: string;
  kind: CalendarKind;
  /** Fecha comprometida (AAAA-MM-DD, Santo Domingo). */
  date: string;
  /** Hora local comprometida (HH:MM) cuando la fuente la tiene. */
  time: string | null;
  status: CalendarStatus;
  /** Fecha real de cumplimiento, si ya se cumplió. */
  realDate: string | null;
  title: string;
  assignedTo: string | null;
  customerName: string | null;
  vehicleLabel: string | null;
  orderNo: string | null;
  orderId: string | null;
  customerId: string | null;
  agreementId: string | null;
  leadId: string | null;
  /** Fecha comprometida original cuando el acuerdo se reprogramó. */
  rescheduledFrom: string | null;
}

export interface CalendarFilters {
  assignedTo: string;
  kind: CalendarKind | "";
  status: CalendarStatus | "";
}

const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: CALENDAR_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" });
const timeFormatter = new Intl.DateTimeFormat("en-GB", { timeZone: CALENDAR_TIME_ZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });

/** Fecha local de Santo Domingo (AAAA-MM-DD) de un instante. */
export function localDateKey(instant: string): string | null {
  const date = new Date(instant);
  return Number.isFinite(date.getTime()) ? dayFormatter.format(date) : null;
}

export function localTime(instant: string): string | null {
  const date = new Date(instant);
  return Number.isFinite(date.getTime()) ? timeFormatter.format(date) : null;
}

export function parseMonth(value: string | undefined, today: string): { year: number; month: number } {
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? "");
  if (match) {
    const year = Number(match[1]);
    const month = Number(match[2]);
    if (month >= 1 && month <= 12 && year >= 2000 && year <= 2100) return { year, month };
  }
  return { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) };
}

export function monthKey({ year, month }: { year: number; month: number }): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}

export function shiftMonth({ year, month }: { year: number; month: number }, amount: number): { year: number; month: number } {
  const index = year * 12 + (month - 1) + amount;
  return { year: Math.floor(index / 12), month: (index % 12) + 1 };
}

function dateKey(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

/** Semanas (lunes a domingo) que cubren el mes, con los días de relleno de los meses vecinos. */
export function monthGrid({ year, month }: { year: number; month: number }): { date: string; inMonth: boolean }[][] {
  const first = new Date(Date.UTC(year, month - 1, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const weeks = Math.ceil((offset + daysInMonth) / 7);
  const start = Date.UTC(year, month - 1, 1 - offset);
  return Array.from({ length: weeks }, (_, week) =>
    Array.from({ length: 7 }, (_, day) => {
      const date = new Date(start + (week * 7 + day) * 86_400_000);
      return { date: dateKey(date), inMonth: date.getUTCMonth() === month - 1 };
    })
  );
}

export function parseFilters(params: { assigned_to?: string; kind?: string; status?: string }): CalendarFilters {
  return {
    assignedTo: params.assigned_to && /^[0-9a-f-]{36}$/i.test(params.assigned_to) ? params.assigned_to : "",
    kind: CALENDAR_KINDS.find((value) => value === params.kind) ?? "",
    status: CALENDAR_STATUSES.find((value) => value === params.status) ?? ""
  };
}

export function applyFilters(items: readonly CalendarItem[], filters: CalendarFilters): CalendarItem[] {
  return items.filter(
    (item) =>
      (!filters.assignedTo || item.assignedTo === filters.assignedTo) &&
      (!filters.kind || item.kind === filters.kind) &&
      (!filters.status || item.status === filters.status)
  );
}

/** Un compromiso pendiente cuya fecha ya pasó está vencido; nunca se da por cumplido por la fecha. */
export function isCalendarItemOverdue(item: Pick<CalendarItem, "status" | "date">, today: string): boolean {
  return item.status === "pending" && isValidCalendarDate(item.date) && item.date < today;
}

export function groupByDay(items: readonly CalendarItem[]): Map<string, CalendarItem[]> {
  const grouped = new Map<string, CalendarItem[]>();
  for (const item of items) {
    const list = grouped.get(item.date);
    if (list) list.push(item);
    else grouped.set(item.date, [item]);
  }
  for (const list of grouped.values()) {
    list.sort((a, b) => (a.time ?? "99:99").localeCompare(b.time ?? "99:99") || a.title.localeCompare(b.title, "es"));
  }
  return grouped;
}

type AgreementInput = {
  id: string;
  sale_order_id: string;
  agreement_type: string;
  description: string;
  assigned_to: string | null;
  committed_date: string;
  /** Hora comprometida (HH:MM:SS en la base); opcional. */
  committed_time?: string | null;
  original_committed_date: string;
  status: string;
  fulfilled_on: string | null;
  customer_id: string | null;
  customers: { full_name: string } | null;
  vehicles: { make: string; model: string; year: number | null } | null;
  sale_orders: { order_no: string } | null;
};

type DeliveryInput = {
  id: string;
  lead_id: string;
  assigned_to: string | null;
  scheduled_at: string;
  completed_at: string | null;
  status: string;
  note: string | null;
  leads: { name: string } | null;
};

function normalizeStatus(status: string): CalendarStatus {
  if (status === "fulfilled" || status === "completed") return "fulfilled";
  if (status === "cancelled") return "cancelled";
  return "pending";
}

function vehicleText(vehicle: { make: string; model: string; year: number | null } | null): string | null {
  return vehicle ? [vehicle.make, vehicle.model, vehicle.year].filter(Boolean).join(" ") : null;
}

export function agreementToItem(agreement: AgreementInput): CalendarItem {
  const kind = (agreement.agreement_type in AGREEMENT_TYPE_LABELS ? agreement.agreement_type : "other") as AgreementType;
  return {
    key: `agreement:${agreement.id}`,
    kind,
    date: agreement.committed_date,
    time: normalizeCommittedTime(agreement.committed_time),
    status: normalizeStatus(agreement.status),
    realDate: agreement.fulfilled_on,
    title: agreement.description,
    assignedTo: agreement.assigned_to,
    customerName: agreement.customers?.full_name ?? null,
    vehicleLabel: vehicleText(agreement.vehicles),
    orderNo: agreement.sale_orders?.order_no ?? null,
    orderId: agreement.sale_order_id,
    customerId: agreement.customer_id,
    agreementId: agreement.id,
    leadId: null,
    rescheduledFrom: agreement.original_committed_date !== agreement.committed_date ? agreement.original_committed_date : null
  };
}

export function deliveryToItem(delivery: DeliveryInput): CalendarItem | null {
  const date = localDateKey(delivery.scheduled_at);
  if (!date) return null;
  return {
    key: `delivery:${delivery.id}`,
    kind: "delivery",
    date,
    time: localTime(delivery.scheduled_at),
    status: normalizeStatus(delivery.status),
    realDate: delivery.completed_at ? localDateKey(delivery.completed_at) : null,
    title: delivery.note?.trim() || "Entrega del vehículo",
    assignedTo: delivery.assigned_to,
    customerName: delivery.leads?.name ?? null,
    vehicleLabel: null,
    orderNo: null,
    orderId: null,
    customerId: null,
    agreementId: null,
    leadId: delivery.lead_id,
    rescheduledFrom: null
  };
}
