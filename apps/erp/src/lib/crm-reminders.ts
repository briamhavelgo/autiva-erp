import { santoDomingoDate } from "./time-alerts";

export interface CrmReminder {
  type: string;
  title: string;
  body: string;
  link: string;
  app: "crm";
  dedupe_key: string;
}

interface Agreement {
  id: string;
  dealer_id: string;
  status: string;
  committed_date: string;
  responsible: string | null;
}

interface DeliveryFollowup {
  id: string;
  dealer_id: string;
  lead_id: string;
  followup_type: string;
  status: string;
  scheduled_at: string;
  responsible: string | null;
}

interface PostSaleFollowup {
  id: string;
  dealer_id: string;
  status: string;
  due_date: string;
  responsible: string | null;
}

function tomorrow(date: string): string {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + 1);
  return value.toISOString().slice(0, 10);
}

export function crmDeliveryQueryCutoff(today: string): string {
  const value = new Date(`${today}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + 2);
  return `${value.toISOString().slice(0, 10)}T04:00:00.000Z`;
}

function responsible(name: string | null): string {
  return name?.trim() || "el equipo de servicio";
}

function reminder(
  type: string,
  id: string,
  date: string,
  title: string,
  body: string,
  link: string
): CrmReminder {
  return { type, title, body, link, app: "crm", dedupe_key: `${type}:${id}:${date}` };
}

export function buildCrmAgreementDueAlerts(rows: Agreement[], dealerId: string, today: string): CrmReminder[] {
  const dueTomorrow = tomorrow(today);
  return rows
    .filter((row) => row.dealer_id === dealerId && row.status === "pending" && row.committed_date === dueTomorrow)
    .map((row) => reminder(
      "crm-agreement-due",
      row.id,
      today,
      `Acuerdo vence mañana · ${responsible(row.responsible)}`,
      `El acuerdo tiene fecha comprometida ${row.committed_date}.`,
      `/agreements?agreement=${row.id}`
    ));
}

export function buildCrmAgreementOverdueAlerts(rows: Agreement[], dealerId: string, today: string): CrmReminder[] {
  return rows
    .filter((row) => row.dealer_id === dealerId && row.status === "pending" && row.committed_date < today)
    .map((row) => reminder(
      "crm-agreement-overdue",
      row.id,
      today,
      `Acuerdo vencido · ${responsible(row.responsible)}`,
      `El acuerdo venció el ${row.committed_date}.`,
      `/agreements?agreement=${row.id}`
    ));
}

export function buildCrmDeliveryFollowupAlerts(rows: DeliveryFollowup[], dealerId: string, today: string): CrmReminder[] {
  const dueTomorrow = tomorrow(today);
  return rows
    .filter((row) => {
      if (row.dealer_id !== dealerId || row.followup_type !== "delivery" || row.status !== "pending") return false;
      const date = santoDomingoDate(new Date(row.scheduled_at));
      return date < today || date === dueTomorrow;
    })
    .map((row) => {
      const date = santoDomingoDate(new Date(row.scheduled_at));
      return reminder(
        "crm-delivery-followup",
        row.id,
        today,
        `Entrega pendiente · ${responsible(row.responsible)}`,
        `Seguimiento de entrega programado para ${date}.`,
        `/leads/${row.lead_id}`
      );
    });
}

export function buildCrmPostSaleFollowupAlerts(rows: PostSaleFollowup[], dealerId: string, today: string): CrmReminder[] {
  return rows
    .filter((row) => row.dealer_id === dealerId && row.status === "pending" && row.due_date <= today)
    .map((row) => reminder(
      "crm-post-sale-followup",
      row.id,
      today,
      `Seguimiento posventa pendiente · ${responsible(row.responsible)}`,
      `El contacto posventa venció el ${row.due_date}.`,
      "/claims/followups"
    ));
}
