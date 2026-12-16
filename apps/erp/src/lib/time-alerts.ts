import { buildEcfReadinessWarnings, type EcfReadinessInput } from "./ecf-readiness";
import { buildFiscalSeriesAlerts, type FiscalSeriesRow } from "./fiscal-series";

export interface DailyAlertData {
  /** Fecha local del dealer en formato YYYY-MM-DD. */
  date: string;
  /** Período DGII del mes anterior en formato YYYYMM. */
  period: string;
  overdue: { currency: string; count: number; amount: number }[];
  lowStock: { available: number; threshold: number };
  aged: { count: number; days: number };
  missingFiscal: string[];
  ecf?: EcfReadinessInput;
  /** Series NCF habilitadas (B01, B02, B14, B15) con su rango y vencimiento. */
  fiscalSeries?: FiscalSeriesRow[];
  /** Conduces de salida abiertos cuya hora esperada de regreso ya pasó. */
  overdueConduces?: number;
}

export interface DailyAlert {
  type: string;
  title: string;
  body: string;
  link: string | null;
  app: "erp";
  dedupe_key: string;
  /** A quién se muestra: solo al dueño (por omisión) o también al oficial de cumplimiento designado. */
  audience?: "owner" | "compliance";
}

const MONTHS = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];

function santoDomingoParts(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(now);
  const value = (type: string) => Number(parts.find((part) => part.type === type)?.value ?? 0);
  return { year: value("year"), month: value("month"), day: value("day") };
}

export function santoDomingoDate(now: Date = new Date()): string {
  const { year, month, day } = santoDomingoParts(now);
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

export function previousPeriod(now: Date = new Date()): string {
  const { year, month } = santoDomingoParts(now);
  const previousYear = month === 1 ? year - 1 : year;
  const previousMonth = month === 1 ? 12 : month - 1;
  return `${previousYear}${String(previousMonth).padStart(2, "0")}`;
}

export function periodLabel(period: string): string {
  const year = period.slice(0, 4);
  const month = Number(period.slice(4, 6));
  return `${MONTHS[month - 1] ?? period} ${year}`;
}

function moneyAmount(amount: number, currency: string): string {
  return `${currency} ${new Intl.NumberFormat("es-DO", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(amount)}`;
}

export function buildDailyAlerts(data: DailyAlertData): DailyAlert[] {
  const alerts: DailyAlert[] = [];
  const overdueCount = data.overdue.reduce((sum, item) => sum + item.count, 0);

  if (overdueCount > 0) {
    alerts.push({
      type: "cxc_overdue",
      title: `CxC vencidas: ${overdueCount} ${overdueCount === 1 ? "cuota" : "cuotas"}`,
      body: data.overdue.map((item) => moneyAmount(item.amount, item.currency)).join(" · "),
      link: "/finance",
      app: "erp",
      dedupe_key: `cxc-overdue:${data.date}`
    });
  }

  if (data.lowStock.available <= data.lowStock.threshold) {
    alerts.push({
      type: "low_stock",
      title: `Stock bajo: ${data.lowStock.available} ${data.lowStock.available === 1 ? "vehículo disponible" : "vehículos disponibles"}`,
      body: `El umbral configurado es ${data.lowStock.threshold}.`,
      link: "/inventory",
      app: "erp",
      dedupe_key: `low-stock:${data.date}`
    });
  }

  if (data.aged.count > 0) {
    alerts.push({
      type: "aged_inventory",
      title: `Inventario parado: ${data.aged.count} ${data.aged.count === 1 ? "vehículo" : "vehículos"}`,
      body: `Llevan más de ${data.aged.days} días disponibles sin venderse.`,
      link: "/inventory",
      app: "erp",
      dedupe_key: `aged-inventory:${data.date}`
    });
  }

  if ((data.overdueConduces ?? 0) > 0) {
    const count = data.overdueConduces as number;
    alerts.push({
      type: "conduces_overdue",
      title: `Conduces atrasados: ${count} ${count === 1 ? "vehículo" : "vehículos"}`,
      body: "Pasó la hora esperada de regreso y el vehículo sigue fuera del dealer.",
      link: "/conduces?state=overdue",
      app: "erp",
      dedupe_key: `conduces-overdue:${data.date}`
    });
  }

  if (data.missingFiscal.length > 0) {
    alerts.push({
      type: "fiscal_pending",
      title: `Reportes DGII pendientes (${periodLabel(data.period)})`,
      body: `Sin generar: ${data.missingFiscal.join(", ")}.`,
      link: "/impuestos",
      app: "erp",
      dedupe_key: `fiscal:${data.date}`
    });
  }

  if (data.ecf) {
    for (const warning of buildEcfReadinessWarnings(data.ecf, data.date)) {
      alerts.push({
        type: warning.code,
        title: warning.tone === "destructive" ? "e-CF: acción requerida" : "e-CF: aviso de vencimiento",
        body: warning.message,
        link: warning.link,
        app: "erp",
        dedupe_key: `ecf-readiness:${warning.subject}:${data.date}`
      });
    }
  }

  for (const alert of buildFiscalSeriesAlerts(data.fiscalSeries ?? [], data.date)) {
    alerts.push({
      type: alert.type,
      title: alert.title,
      body: alert.body,
      link: alert.link,
      app: "erp",
      dedupe_key: `fiscal-series:${alert.type}:${alert.subject}:${data.date}`
    });
  }

  return alerts;
}
