import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { chunks } from "@/lib/chunks";
import { UN_LISTED_SIGNAL, type CaseStatus, type SuspiciousCase } from "@/lib/suspicious-cases";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

function toStatus(value: string): CaseStatus {
  return value === "reported" || value === "dismissed" ? value : "open";
}

async function namesFor(admin: AdminClient, table: "customers" | "sale_orders" | "branches", column: "full_name" | "order_no" | "name", dealerId: string, ids: readonly string[]): Promise<Map<string, string>> {
  const names = new Map<string, string>();
  for (const part of chunks(ids)) {
    const { data, error } = await admin.from(table).select(`id, ${column}`).eq("dealer_id", dealerId).in("id", part);
    if (error) throw new Error(error.message);
    for (const row of (data ?? []) as unknown as Array<Record<string, string>>) names.set(row.id as string, row[column] as string);
  }
  return names;
}

/**
 * Todos los casos del concesionario. Son confidenciales (Norma 02-2018, art. 39): solo se llama con el cliente de
 * servicio después de comprobar que el rol es de dueño o administrador.
 */
export async function loadSuspiciousCases(admin: AdminClient, dealerId: string): Promise<SuspiciousCase[]> {
  const { data, error } = await admin
    .from("suspicious_operation_cases")
    .select("id, customer_id, sale_order_id, branch_id, signals, description, operation_on, attempted, amount, currency, status, analysis, decided_at, reported_on, reference, public_prosecutor_notified_on, public_prosecutor_reference, created_at")
    .eq("dealer_id", dealerId)
    .order("operation_on", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) throw new Error(error.message);
  const rows = data ?? [];

  const unique = (values: Array<string | null>) => [...new Set(values.filter((value): value is string => Boolean(value)))];
  const [customers, orders, branches] = await Promise.all([
    namesFor(admin, "customers", "full_name", dealerId, unique(rows.map((row) => row.customer_id))),
    namesFor(admin, "sale_orders", "order_no", dealerId, unique(rows.map((row) => row.sale_order_id))),
    namesFor(admin, "branches", "name", dealerId, unique(rows.map((row) => row.branch_id)))
  ]);

  return rows.map((row) => ({
    id: row.id,
    customerId: row.customer_id,
    customerName: customers.get(row.customer_id) ?? "Cliente",
    saleOrderId: row.sale_order_id,
    orderNo: row.sale_order_id ? (orders.get(row.sale_order_id) ?? null) : null,
    branchName: row.branch_id ? (branches.get(row.branch_id) ?? null) : null,
    signals: row.signals ?? [],
    description: row.description,
    operationOn: row.operation_on,
    attempted: row.attempted,
    amount: row.amount == null ? null : Number(row.amount),
    currency: row.currency,
    status: toStatus(row.status),
    analysis: row.analysis,
    decidedAt: row.decided_at,
    reportedOn: row.reported_on,
    reference: row.reference,
    prosecutorNotifiedOn: row.public_prosecutor_notified_on,
    prosecutorReference: row.public_prosecutor_reference,
    createdAt: row.created_at
  }));
}

/** Fechas de operación de los casos sin decidir: bastan para calcular los plazos del aviso diario. */
export async function loadOpenSuspicionDates(admin: AdminClient, dealerId: string): Promise<Array<{ operationOn: string }>> {
  const { data, error } = await admin.from("suspicious_operation_cases").select("operation_on").eq("dealer_id", dealerId).eq("status", "open");
  if (error) throw new Error(error.message);
  return (data ?? []).map((row) => ({ operationOn: row.operation_on }));
}

/** Casos con un cliente del listado de la ONU que siguen sin constancia de la notificación al Ministerio Público (art. 40). */
export async function countPendingProsecutorNotices(admin: AdminClient, dealerId: string): Promise<number> {
  const { count, error } = await admin
    .from("suspicious_operation_cases")
    .select("id", { count: "exact", head: true })
    .eq("dealer_id", dealerId)
    .neq("status", "dismissed")
    .contains("signals", [UN_LISTED_SIGNAL])
    .is("public_prosecutor_notified_on", null);
  if (error) throw new Error(error.message);
  return count ?? 0;
}
