import type { SupabaseClient } from "@supabase/supabase-js";
import { toCents, uniqueIds, type LedgerInputLine, type ResolvedSource } from "./journal-ledger";

/**
 * Consultas de solo lectura del libro diario y mayor (#25).
 * Todas pasan por el cliente del usuario: RLS decide qué dealer se ve.
 */

export interface JournalFilters {
  from?: string;
  to?: string;
  sourceType?: string;
  accountId?: string;
  orderId?: string;
  vehicleId?: string;
  entryId?: string;
}

export interface JournalLineView {
  id: string;
  accountId: string;
  debitCents: number;
  creditCents: number;
  originalDebitCents: number;
  originalCreditCents: number;
  currency: string;
  memo: string | null;
  accountCode: string | null;
  accountName: string | null;
}

export interface JournalEntryView {
  id: string;
  entryNo: number;
  entryDate: string;
  description: string;
  status: string;
  sourceType: string | null;
  sourceId: string | null;
  lines: JournalLineView[];
}

export const JOURNAL_PAGE_SIZE = 25;

const CHUNK = 200;

function chunks<T>(items: T[], size = CHUNK): T[][] {
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) result.push(items.slice(i, i + size));
  return result;
}

type JournalSource = { sourceType: string; sourceId: string };
export type AccountingFailureReason = "missing_rule" | "inactive_account" | "closed_period" | "missing_manual_account" | "missing_cash_account" | "unknown";

export function accountingFailureReason(lastError: unknown): AccountingFailureReason {
  if (typeof lastError !== "string") return "unknown";
  if (lastError.includes("Configure la cuenta contable del banco/caja o una regla contable genérica")) return "missing_manual_account";
  if (lastError.includes("Falta la cuenta de caja o banco para el evento")) return "missing_cash_account";
  if (lastError.includes("No hay reglas contables para el evento")) return "missing_rule";
  if (lastError.includes("cuenta inactiva") && lastError.includes("no imputable")) return "inactive_account";
  if (["evento", "reverso", "asiento"].some((target) => lastError.includes("No hay un período abierto para la fecha del " + target)) || lastError.includes("No hay un período contable abierto para la fecha del movimiento")) return "closed_period";
  return "unknown";
}

export function accountingFailureMessage(reason: AccountingFailureReason): string {
  switch (reason) {
    case "missing_rule": return "Falta configurar una regla contable para este tipo de evento.";
    case "inactive_account": return "La regla contable usa una cuenta inactiva o no imputable.";
    case "closed_period": return "No hay un período contable abierto para la fecha del documento.";
    case "missing_manual_account": return "Configura la cuenta contable del banco/caja o una regla contable genérica.";
    case "missing_cash_account": return "Falta la cuenta contable de la caja o del banco: asígnala a la caja o cuenta bancaria, o crea la regla de caja o banco para este evento.";
    default: return "No se pudo contabilizar el evento. Revisa la configuración contable y el período.";
  }
}

type JournalEvent = { id: string; eventType: string; status: "pending" | "processed" | "failed"; attempts: number; failureReason: AccountingFailureReason | null };

/** Asientos y estado de contabilización de una lista de orígenes exactos. */
export async function fetchJournalEntriesForSources(
  supabase: SupabaseClient,
  dealerId: string,
  sources: JournalSource[]
): Promise<Array<{ entries: JournalEntryView[]; reversalOf: string | null; events: JournalEvent[] }>> {
  const sourceRows = await Promise.all(sources.map(async (source) => {
    const [entriesResult, eventResult] = await Promise.all([
      supabase.from("journal_entries")
        .select("id, entry_no, entry_date, description, status, source_type, source_id, reversal_of")
        .eq("dealer_id", dealerId)
        .eq("source_type", source.sourceType)
        .eq("source_id", source.sourceId),
      supabase.from("accounting_event_outbox")
        .select("id, event_type, status, attempts, last_error")
        .eq("dealer_id", dealerId)
        .eq("source_type", source.sourceType)
        .eq("source_id", source.sourceId)
    ]);
    if (entriesResult.error || eventResult.error) throw new Error("No se pudieron cargar los asientos del origen.");
    return {
      entries: entriesResult.data ?? [],
      events: (eventResult.data ?? []).map((event) => ({
        id: event.id as string,
        eventType: event.event_type as string,
        status: event.status as JournalEvent["status"],
        attempts: event.attempts as number,
        failureReason: event.status === "failed" ? accountingFailureReason(event.last_error) : null
      })).sort((left, right) => left.eventType.localeCompare(right.eventType))
    };
  }));

  const originals = sourceRows.flatMap(({ entries }) => entries);
  const originalIds = originals.map((entry) => entry.id as string);
  let reversals: Record<string, unknown>[] = [];
  if (originalIds.length > 0) {
    const { data, error } = await supabase.from("journal_entries")
      .select("id, entry_no, entry_date, description, status, source_type, source_id, reversal_of")
      .eq("dealer_id", dealerId)
      .in("reversal_of", originalIds);
    if (error) throw new Error("No se pudieron cargar los reversos del diario.");
    reversals = data ?? [];
  }

  const allEntries = [...originals, ...reversals];
  const entryIds = allEntries.map((entry) => entry.id as string);
  let lineRows: Record<string, unknown>[] = [];
  if (entryIds.length > 0) {
    const { data, error } = await supabase.from("journal_lines")
      .select("id, entry_id, account_id, debit, credit, base_debit, base_credit, currency, memo, accounting_accounts!journal_lines_account_fkey(code, name)")
      .eq("dealer_id", dealerId)
      .in("entry_id", entryIds)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (error) throw new Error("No se pudieron cargar las líneas del diario.");
    lineRows = data ?? [];
  }

  const result = sourceRows.map(({ entries, events }) => {
    const sourceEntryIds = new Set(entries.map((entry) => entry.id));
    const sourceReversals = reversals.filter((entry) => sourceEntryIds.has(entry.reversal_of));
    const rows = [...entries, ...sourceReversals];
    return {
      entries: rows.map((row) => ({
        id: row.id as string,
        entryNo: row.entry_no as number,
        entryDate: row.entry_date as string,
        description: row.description as string,
        status: row.status as string,
        sourceType: (row.source_type as string | null) ?? null,
        sourceId: (row.source_id as string | null) ?? null,
        lines: lineRows.filter((line) => line.entry_id === row.id).map((line) => {
          const account = line.accounting_accounts as { code: string; name: string } | { code: string; name: string }[] | null;
          const accountRow = Array.isArray(account) ? account[0] : account;
          return {
            id: line.id as string,
            accountId: line.account_id as string,
            debitCents: toCents(line.base_debit as string),
            creditCents: toCents(line.base_credit as string),
            originalDebitCents: toCents(line.debit as string),
            originalCreditCents: toCents(line.credit as string),
            currency: line.currency as string,
            memo: (line.memo as string | null) ?? null,
            accountCode: accountRow?.code ?? null,
            accountName: accountRow?.name ?? null
          };
        })
      })),
      reversalOf: sourceReversals[0] ? sourceReversals[0].id as string : null,
      events
    };
  });
  return result;
}

/** Identificadores de origen (facturas, cobros, comisiones) que pertenecen a unas ventas. */
export async function sourceIdsForOrders(supabase: SupabaseClient, dealerId: string, orderIds: string[]): Promise<string[]> {
  if (orderIds.length === 0) return [];
  const ids: string[] = [];
  const receivableIds: string[] = [];
  for (const batch of chunks(orderIds)) {
    const [invoices, payments, commissions, receivables] = await Promise.all([
      supabase.from("invoices").select("id").eq("dealer_id", dealerId).in("order_id", batch),
      supabase.from("payments").select("id").eq("dealer_id", dealerId).in("sale_order_id", batch),
      supabase.from("commissions").select("id").eq("dealer_id", dealerId).in("sale_order_id", batch),
      supabase.from("receivables").select("id").eq("dealer_id", dealerId).in("sale_order_id", batch)
    ]);
    for (const result of [invoices, payments, commissions, receivables]) {
      if (result.error) throw new Error(`No se pudo resolver el origen de los asientos: ${result.error.message}`);
      ids.push(...(result.data ?? []).map((row) => row.id as string));
    }
    receivableIds.push(...(receivables.data ?? []).map((row) => row.id as string));
  }
  // Los cobros de las cuentas por cobrar de la venta también son origen de asientos.
  if (receivableIds.length > 0) {
    for (const batch of chunks(receivableIds)) {
      const { data, error } = await supabase.from("payments").select("id").eq("dealer_id", dealerId).in("receivable_id", batch);
      if (error) throw new Error(`No se pudo resolver el origen de los asientos: ${error.message}`);
      ids.push(...(data ?? []).map((row) => row.id as string));
    }
  }
  return uniqueIds(ids);
}

export async function orderIdsForVehicle(supabase: SupabaseClient, dealerId: string, vehicleId: string): Promise<string[]> {
  const { data, error } = await supabase.from("sale_orders").select("id").eq("dealer_id", dealerId).eq("vehicle_id", vehicleId);
  if (error) throw new Error(`No se pudieron cargar las ventas del vehículo: ${error.message}`);
  return (data ?? []).map((row) => row.id as string);
}

/** Resuelve, por lote, a qué venta o vehículo pertenece cada origen de asiento. */
export async function resolveSources(
  supabase: SupabaseClient,
  dealerId: string,
  entries: Array<{ sourceType: string | null; sourceId: string | null }>
): Promise<Map<string, ResolvedSource>> {
  const byType = new Map<string, string[]>();
  for (const entry of entries) {
    if (!entry.sourceType || !entry.sourceId) continue;
    byType.set(entry.sourceType, [...(byType.get(entry.sourceType) ?? []), entry.sourceId]);
  }

  const orderOf = new Map<string, { orderId: string | null; reference: string | null }>(); // clave: tipo:id
  const key = (type: string, id: string) => `${type}:${id}`;

  const invoiceIds = uniqueIds(byType.get("invoice_revenue") ?? [], byType.get("invoice_cost") ?? []);
  for (const batch of chunks(invoiceIds)) {
    const { data } = await supabase.from("invoices").select("id, order_id, invoice_no").eq("dealer_id", dealerId).in("id", batch);
    for (const row of data ?? []) {
      for (const type of ["invoice_revenue", "invoice_cost"]) orderOf.set(key(type, row.id as string), { orderId: (row.order_id as string | null) ?? null, reference: (row.invoice_no as string | null) ?? null });
    }
  }
  const paymentIds = byType.get("payment_collection") ?? [];
  const receivableOfPayment = new Map<string, string>();
  for (const batch of chunks(paymentIds)) {
    const { data } = await supabase.from("payments").select("id, sale_order_id, receivable_id").eq("dealer_id", dealerId).in("id", batch);
    for (const row of data ?? []) {
      orderOf.set(key("payment_collection", row.id as string), { orderId: (row.sale_order_id as string | null) ?? null, reference: null });
      if (!row.sale_order_id && row.receivable_id) receivableOfPayment.set(row.id as string, row.receivable_id as string);
    }
  }
  const receivableIds = uniqueIds([...receivableOfPayment.values()]);
  const orderOfReceivable = new Map<string, string | null>();
  for (const batch of chunks(receivableIds)) {
    const { data } = await supabase.from("receivables").select("id, sale_order_id").eq("dealer_id", dealerId).in("id", batch);
    for (const row of data ?? []) orderOfReceivable.set(row.id as string, (row.sale_order_id as string | null) ?? null);
  }
  for (const [paymentId, receivableId] of receivableOfPayment) {
    orderOf.set(key("payment_collection", paymentId), { orderId: orderOfReceivable.get(receivableId) ?? null, reference: null });
  }
  for (const type of ["commission_accrued", "commission_paid"]) {
    for (const batch of chunks(byType.get(type) ?? [])) {
      const { data } = await supabase.from("commissions").select("id, sale_order_id").eq("dealer_id", dealerId).in("id", batch);
      for (const row of data ?? []) orderOf.set(key(type, row.id as string), { orderId: (row.sale_order_id as string | null) ?? null, reference: null });
    }
  }

  const orderIds = uniqueIds([...orderOf.values()].map((value) => value.orderId));
  const orders = new Map<string, { orderNo: string | null; vehicleId: string | null }>();
  for (const batch of chunks(orderIds)) {
    const { data } = await supabase.from("sale_orders").select("id, order_no, vehicle_id").eq("dealer_id", dealerId).in("id", batch);
    for (const row of data ?? []) orders.set(row.id as string, { orderNo: (row.order_no as string | null) ?? null, vehicleId: (row.vehicle_id as string | null) ?? null });
  }
  const vehicleIds = uniqueIds([...orders.values()].map((order) => order.vehicleId));
  const vehicles = new Map<string, string>();
  for (const batch of chunks(vehicleIds)) {
    const { data } = await supabase.from("vehicles").select("id, stock_no, make, model").eq("dealer_id", dealerId).in("id", batch);
    for (const row of data ?? []) vehicles.set(row.id as string, [row.stock_no, row.make, row.model].filter(Boolean).join(" · "));
  }

  const result = new Map<string, ResolvedSource>();
  for (const [mapKey, value] of orderOf) {
    const order = value.orderId ? orders.get(value.orderId) : undefined;
    result.set(mapKey, {
      orderId: value.orderId,
      orderNo: order?.orderNo ?? null,
      vehicleId: order?.vehicleId ?? null,
      vehicleLabel: order?.vehicleId ? vehicles.get(order.vehicleId) ?? null : null,
      reference: value.reference
    });
  }
  return result;
}

export function sourceKey(sourceType: string | null, sourceId: string | null): string {
  return `${sourceType ?? ""}:${sourceId ?? ""}`;
}

export async function fetchJournalPage(
  supabase: SupabaseClient,
  dealerId: string,
  filters: JournalFilters,
  page: number
): Promise<{ entries: JournalEntryView[]; total: number; sources: Map<string, ResolvedSource> }> {
  let restrictIds: string[] | null = null;
  if (filters.orderId || filters.vehicleId) {
    const orderIds = filters.orderId ? [filters.orderId] : await orderIdsForVehicle(supabase, dealerId, filters.vehicleId!);
    restrictIds = await sourceIdsForOrders(supabase, dealerId, orderIds);
    if (restrictIds.length === 0) return { entries: [], total: 0, sources: new Map() };
  }

  let accountEntryIds: string[] | null = null;
  if (filters.accountId) {
    const ids: string[] = [];
    for (let offset = 0; ; offset += 1000) {
      const { data, error } = await supabase.from("journal_lines").select("entry_id").eq("dealer_id", dealerId).eq("account_id", filters.accountId).order("id").range(offset, offset + 999);
      if (error) throw new Error(`No se pudieron cargar los asientos de la cuenta: ${error.message}`);
      ids.push(...(data ?? []).map((row) => row.entry_id as string));
      if ((data ?? []).length < 1000) break;
    }
    accountEntryIds = uniqueIds(ids);
    if (accountEntryIds.length === 0) return { entries: [], total: 0, sources: new Map() };
  }

  let query = supabase
    .from("journal_entries")
    .select("id, entry_no, entry_date, description, status, source_type, source_id", { count: "exact" })
    .eq("dealer_id", dealerId)
    .in("status", ["posted", "reversed"])
    .order("entry_date", { ascending: false })
    .order("id", { ascending: true });
  if (filters.from) query = query.gte("entry_date", filters.from);
  if (filters.to) query = query.lte("entry_date", filters.to);
  if (filters.sourceType) query = query.eq("source_type", filters.sourceType);
  if (filters.entryId) query = query.eq("id", filters.entryId);
  if (restrictIds) query = query.in("source_id", restrictIds.slice(0, 500));
  if (accountEntryIds) query = query.in("id", accountEntryIds.slice(0, 500));
  const from = Math.max(0, page - 1) * JOURNAL_PAGE_SIZE;
  const { data: entryRows, count, error } = await query.range(from, from + JOURNAL_PAGE_SIZE - 1);
  if (error) throw new Error(`No se pudo cargar el libro diario: ${error.message}`);

  const entryIds = (entryRows ?? []).map((row) => row.id as string);
  const lineRows: Array<Record<string, unknown>> = [];
  if (entryIds.length > 0) {
    const { data, error: linesError } = await supabase
      .from("journal_lines")
      .select("id, entry_id, account_id, debit, credit, base_debit, base_credit, currency, memo, accounting_accounts!journal_lines_account_fkey(code, name)")
      .eq("dealer_id", dealerId)
      .in("entry_id", entryIds)
      .order("created_at", { ascending: true })
      .order("id", { ascending: true });
    if (linesError) throw new Error(`No se pudieron cargar las líneas del diario: ${linesError.message}`);
    lineRows.push(...(data ?? []));
  }

  const entries: JournalEntryView[] = (entryRows ?? []).map((row) => ({
    id: row.id as string,
    entryNo: row.entry_no as number,
    entryDate: row.entry_date as string,
    description: row.description as string,
    status: row.status as string,
    sourceType: (row.source_type as string | null) ?? null,
    sourceId: (row.source_id as string | null) ?? null,
    lines: lineRows
      .filter((line) => line.entry_id === row.id)
      .map((line) => {
        const account = line.accounting_accounts as { code: string; name: string } | { code: string; name: string }[] | null;
        const accountRow = Array.isArray(account) ? account[0] : account;
        return {
          id: line.id as string,
          accountId: line.account_id as string,
          debitCents: toCents(line.base_debit as string),
          creditCents: toCents(line.base_credit as string),
          originalDebitCents: toCents(line.debit as string),
          originalCreditCents: toCents(line.credit as string),
          currency: line.currency as string,
          memo: (line.memo as string | null) ?? null,
          accountCode: accountRow?.code ?? null,
          accountName: accountRow?.name ?? null
        };
      })
  }));

  const sources = await resolveSources(supabase, dealerId, entries.map((entry) => ({ sourceType: entry.sourceType, sourceId: entry.sourceId })));
  return { entries, total: count ?? entries.length, sources };
}

/** Líneas de una cuenta con su fecha y descripción, más lo acumulado antes del período. */
export async function fetchLedgerData(
  supabase: SupabaseClient,
  dealerId: string,
  accountId: string,
  range: { from?: string; to?: string }
): Promise<{ priorDebitCents: number; priorCreditCents: number; lines: Array<LedgerInputLine & { sourceType: string | null; sourceId: string | null }> }> {
  const lines: Array<LedgerInputLine & { sourceType: string | null; sourceId: string | null }> = [];
  let priorDebit = 0;
  let priorCredit = 0;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await supabase
      .from("journal_lines")
      .select("id, entry_id, base_debit, base_credit, journal_entries!inner(entry_date, description, status, source_type, source_id)")
      .eq("dealer_id", dealerId)
      .eq("account_id", accountId)
      .in("journal_entries.status", ["posted", "reversed"])
      .order("id", { ascending: true })
      .range(offset, offset + 999);
    if (error) throw new Error(`No se pudo cargar el libro mayor: ${error.message}`);
    for (const row of data ?? []) {
      const entry = (Array.isArray(row.journal_entries) ? row.journal_entries[0] : row.journal_entries) as { entry_date: string; description: string; source_type: string | null; source_id: string | null };
      const debitCents = toCents(row.base_debit as string);
      const creditCents = toCents(row.base_credit as string);
      if (range.from && entry.entry_date < range.from) {
        priorDebit += debitCents;
        priorCredit += creditCents;
        continue;
      }
      if (range.to && entry.entry_date > range.to) continue;
      lines.push({
        lineId: row.id as string,
        entryId: row.entry_id as string,
        entryDate: entry.entry_date,
        description: entry.description,
        debitCents,
        creditCents,
        sourceType: entry.source_type,
        sourceId: entry.source_id
      });
    }
    if ((data ?? []).length < 1000) break;
  }
  return { priorDebitCents: priorDebit, priorCreditCents: priorCredit, lines };
}
