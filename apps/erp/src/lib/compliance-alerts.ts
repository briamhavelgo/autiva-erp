// Alertas de cumplimiento PLA/FT. Lógica pura: el cron diario le pasa los datos y recibe las notificaciones.
//
// Base normativa: Norma General DGII 02-2018.
// - Art. 34: el Reporte de Transacciones en Efectivo (RTE) se hace por cada acto u operación que iguale o supere
//   US$15,000 o su equivalente en pesos. Si el acto tiene pagos parciales no se hace un RTE nuevo por el mismo acto:
//   se vigila el total en efectivo de la operación, no cada cobro por separado.
// - Art. 27: los clientes se actualizan cada año (habituales) o cada dos años (ocasionales).
// - Art. 26 d y 28: con una persona expuesta políticamente se necesita la aprobación de la alta gerencia.
// - Art. 40: con un cliente del listado de terroristas de la ONU se notifica al Ministerio Público y se presenta un ROS.
// - Art. 36: el ROS se remite a la UAF dentro de 5 días hábiles; art. 39: no se revela al cliente ni a terceros que se
//   examina una operación por sospecha. Por eso los avisos de ROS no dicen de quién se trata.

import { reviewStatus, type ComplianceConfig } from "./kyc";
import { deadlineStatus, ROS_BUSINESS_DAYS } from "./suspicious-cases";
import type { DailyAlert } from "./time-alerts";

export interface CashPayment {
  /** Acto u operación al que pertenece el cobro: la orden de venta. */
  actKey: string;
  orderNo: string;
  customerId: string | null;
  customerName: string;
  /** Fecha en que se recibió el cobro (AAAA-MM-DD). */
  date: string;
  currency: string;
  amount: number;
  /** Pesos por dólar del cobro o, si no lo trae, de la orden. */
  exchangeRate: number | null;
}

/** Dólares que equivale un cobro en efectivo, o `null` si está en pesos y no hay con qué convertirlo. */
export function usdEquivalent(payment: Pick<CashPayment, "currency" | "amount" | "exchangeRate">, referenceRate: number | null): number | null {
  if (!Number.isFinite(payment.amount) || payment.amount <= 0) return 0;
  if (payment.currency === "USD") return payment.amount;
  const rate = payment.exchangeRate && payment.exchangeRate > 0 ? payment.exchangeRate : referenceRate && referenceRate > 0 ? referenceRate : null;
  return rate ? payment.amount / rate : null;
}

function usd(amount: number): string {
  return `US$${new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
}

function shortDate(isoDate: string): string {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : isoDate;
}

/** Efectivo recibido en una operación (orden de venta), sumado en dólares. */
export interface CashAct {
  actKey: string;
  orderNo: string;
  customerId: string | null;
  customerName: string;
  /** Total en dólares, redondeado a centavos; no incluye los cobros en pesos sin tipo de cambio. */
  usd: number;
  /** Cobros en pesos que no se pudieron convertir por falta de tipo de cambio. */
  unconverted: number;
  firstDate: string;
  lastDate: string;
}

/** Agrupa los cobros en efectivo por operación: el umbral del reporte aplica al total del acto, no a cada pago. */
export function summarizeCashActs(payments: readonly CashPayment[], referenceRate: number | null): CashAct[] {
  const acts = new Map<string, CashAct>();
  for (const payment of payments) {
    const act = acts.get(payment.actKey) ?? {
      actKey: payment.actKey,
      orderNo: payment.orderNo,
      customerId: payment.customerId,
      customerName: payment.customerName,
      usd: 0,
      unconverted: 0,
      firstDate: payment.date,
      lastDate: payment.date
    };
    const converted = usdEquivalent(payment, referenceRate);
    if (converted === null) act.unconverted += 1;
    else act.usd += converted;
    if (payment.date < act.firstDate) act.firstDate = payment.date;
    if (payment.date > act.lastDate) act.lastDate = payment.date;
    acts.set(payment.actKey, act);
  }
  return [...acts.values()].map((act) => ({ ...act, usd: Math.round(act.usd * 100) / 100 }));
}

/** Una operación se reporta cuando su efectivo total iguala o supera el umbral (art. 34). */
export function reachesCashThreshold(act: Pick<CashAct, "usd">, thresholdUsd: number): boolean {
  return act.usd >= thresholdUsd;
}

/**
 * Una alerta por cada operación cuyo efectivo total llega al umbral. La clave es la operación, no el día: el RTE se
 * hace una sola vez por acto aunque lleguen más cobros. Los cobros en pesos sin tipo de cambio no se adivinan: se
 * avisan aparte para que se configure uno.
 */
export function buildCashReportAlerts(payments: readonly CashPayment[], config: Pick<ComplianceConfig, "cashReportThresholdUsd" | "referenceExchangeRate">, date: string): DailyAlert[] {
  const alerts: DailyAlert[] = [];
  const threshold = config.cashReportThresholdUsd;
  let withoutRate = 0;
  for (const act of summarizeCashActs(payments, config.referenceExchangeRate)) {
    if (reachesCashThreshold(act, threshold)) {
      alerts.push({
        type: "cash_report_due",
        title: `Efectivo desde ${usd(threshold)}: orden ${act.orderNo}`,
        body: `${act.customerName} ha pagado ${usd(act.usd)} en efectivo en esta operación${act.unconverted > 0 ? ` (sin contar ${act.unconverted} ${act.unconverted === 1 ? "cobro en pesos" : "cobros en pesos"} sin tipo de cambio)` : ""}. Corresponde el Reporte de Transacciones en Efectivo a la UAF; si siguen llegando pagos de la misma operación no se hace otro (Norma 02-2018, art. 34).`,
        link: `/sales/${act.actKey}`,
        app: "erp",
        dedupe_key: `cash-report:${act.actKey}`
      });
    } else if (act.unconverted > 0) {
      withoutRate += 1;
    }
  }

  if (withoutRate > 0) {
    alerts.push({
      type: "cash_rate_missing",
      title: `Efectivo en pesos sin tipo de cambio: ${withoutRate} ${withoutRate === 1 ? "operación" : "operaciones"}`,
      body: "No se puede saber si llegan al umbral del reporte de efectivo. Configura un tipo de cambio de referencia en Cumplimiento.",
      link: "/settings/compliance",
      app: "erp",
      dedupe_key: `cash-rate-missing:${date}`
    });
  }
  return alerts;
}

export interface KycAlertProfile {
  customerId: string;
  customerName: string;
  nextReviewOn: string | null;
  isPep: boolean;
  pepApproved: boolean;
}

/**
 * Una alerta por ficha, no por día: cada una se crea una vez por fecha de revisión (o una vez para un PEP sin
 * aprobar). Si la ficha se revisa, la fecha cambia y la alerta anterior deja de aplicar.
 */
export function buildKycAlerts(profiles: readonly KycAlertProfile[], today: string): DailyAlert[] {
  const alerts: DailyAlert[] = [];
  for (const profile of profiles) {
    const link = `/customers/${profile.customerId}/kyc`;
    const status = reviewStatus(profile.nextReviewOn, today);
    if (profile.nextReviewOn && status === "overdue") {
      alerts.push({
        type: "kyc_review_overdue",
        title: `Revisión de ficha vencida: ${profile.customerName}`,
        body: `Debía revisarse el ${shortDate(profile.nextReviewOn)}. Actualiza los datos y marca la ficha como revisada (Norma 02-2018, art. 27).`,
        link,
        app: "erp",
        dedupe_key: `kyc-review-overdue:${profile.customerId}:${profile.nextReviewOn}`
      });
    } else if (profile.nextReviewOn && status === "soon") {
      alerts.push({
        type: "kyc_review_soon",
        title: `Revisión de ficha próxima: ${profile.customerName}`,
        body: `Toca revisarla antes del ${shortDate(profile.nextReviewOn)}.`,
        link,
        app: "erp",
        dedupe_key: `kyc-review-soon:${profile.customerId}:${profile.nextReviewOn}`
      });
    }
    if (profile.isPep && !profile.pepApproved) {
      alerts.push({
        type: "kyc_pep_pending",
        title: `PEP sin aprobación de la alta gerencia: ${profile.customerName}`,
        body: "Un cliente expuesto políticamente necesita la aprobación de la alta gerencia antes de dar la ficha por revisada (Norma 02-2018, art. 26 y 28).",
        link,
        app: "erp",
        dedupe_key: `kyc-pep-pending:${profile.customerId}`
      });
    }
  }
  return alerts;
}

/**
 * Un aviso diario mientras haya casos de operaciones sospechosas sin decidir con el plazo vencido o por vencer. No nombra
 * al cliente ni la operación: la notificación también sale por correo y el art. 39 prohíbe revelarlo.
 */
export function buildRosAlerts(openCases: readonly { operationOn: string }[], today: string, holidays: ReadonlySet<string> = new Set()): DailyAlert[] {
  let overdue = 0;
  let soon = 0;
  for (const item of openCases) {
    const { state } = deadlineStatus(item.operationOn, today, holidays);
    if (state === "overdue") overdue += 1;
    else if (state === "today" || state === "soon") soon += 1;
  }
  if (overdue === 0 && soon === 0) return [];
  const plural = (n: number) => (n === 1 ? "un caso" : `${n} casos`);
  const parts = [
    overdue > 0 ? `${plural(overdue)} con el plazo de ${ROS_BUSINESS_DAYS} días hábiles vencido` : null,
    soon > 0 ? `${plural(soon)} por vencer` : null
  ].filter(Boolean);
  return [
    {
      type: overdue > 0 ? "ros_deadline_overdue" : "ros_deadline_soon",
      title: overdue > 0 ? "Operaciones sospechosas con el plazo vencido" : "Operaciones sospechosas por vencer",
      body: `Hay ${parts.join(" y ")} sin decidir. Entra a Cumplimiento para decidir si se reportan a la UAF (Norma 02-2018, art. 36). No lo comentes con el cliente (art. 39).`,
      link: "/compliance/ros",
      app: "erp",
      dedupe_key: `ros-deadline:${today}`
    }
  ];
}

/**
 * Un aviso diario mientras haya casos con un cliente del listado de la ONU sin constancia de la notificación al
 * Ministerio Público (art. 40). Como los demás avisos de ROS, no nombra al cliente (art. 39).
 */
export function buildProsecutorAlerts(pending: number, today: string): DailyAlert[] {
  if (pending <= 0) return [];
  return [
    {
      type: "ros_prosecutor_pending",
      title: "Falta notificar al Ministerio Público",
      body: `Hay ${pending === 1 ? "un caso" : `${pending} casos`} con un cliente del listado de terroristas de la ONU sin constancia de la notificación al Ministerio Público. Además del ROS a la UAF, la Norma lo exige (art. 40). Entra a Cumplimiento. No lo comentes con el cliente (art. 39).`,
      link: "/compliance/ros",
      app: "erp",
      dedupe_key: `ros-prosecutor:${today}`
    }
  ];
}
