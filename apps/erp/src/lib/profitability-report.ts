import type { createSupabaseServerClient } from "@autiva/database";

export interface ProfitabilityFilters {
  from?: string;
  to?: string;
  kind?: string;
  status?: string;
  vin?: string;
  seller?: string;
  origin?: string;
  currency?: string;
}

export interface ProfitabilityReportRow {
  id: string;
  invoice_id: string;
  invoice_no: string;
  order_no: string;
  vin: string;
  make: string;
  model: string;
  seller: string | null;
  origin: string;
  sale_kind: string;
  sale_price: number;
  sale_currency: string;
  revenue_amount: number | null;
  cost_amount: number | null;
  margin_amount: number | null;
  adjustment_amount: number;
  adjusted_margin: number | null;
  owner_amount: number | null;
  commission_amount: number | null;
  cost_status: string;
  policy_version: string;
  recognized_at: string;
  journal_entry_no: number | null;
}

type SupabaseClient = Awaited<ReturnType<typeof createSupabaseServerClient>>;

function firstRelation<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

export async function fetchProfitabilityReport(
  supabase: SupabaseClient,
  dealerId: string,
  filters: ProfitabilityFilters
): Promise<ProfitabilityReportRow[]> {
  let orderIds: string[] | null = null;
  if (filters.seller?.trim()) {
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id")
      .eq("dealer_id", dealerId)
      .ilike("full_name", `%${filters.seller.trim()}%`);
    if (profileError) throw new Error(profileError.message);
    const salespersonIds = (profiles ?? []).map((profile) => profile.id);
    if (salespersonIds.length === 0) return [];
    const { data: orders, error: orderError } = await supabase
      .from("sale_orders")
      .select("id")
      .eq("dealer_id", dealerId)
      .in("salesperson_id", salespersonIds);
    if (orderError) throw new Error(orderError.message);
    orderIds = (orders ?? []).map((order) => order.id);
    if (orderIds.length === 0) return [];
  }

  let vehicleIds: string[] | null = null;
  if (filters.vin?.trim() || filters.origin) {
    let vehicleQuery = supabase
      .from("vehicles")
      .select("id")
      .eq("dealer_id", dealerId);
    if (filters.vin?.trim()) vehicleQuery = vehicleQuery.ilike("vin", `%${filters.vin.trim()}%`);
    if (filters.origin) vehicleQuery = vehicleQuery.eq("source", filters.origin);
    const { data: vehicles, error: vehicleError } = await vehicleQuery;
    if (vehicleError) throw new Error(vehicleError.message);
    vehicleIds = (vehicles ?? []).map((vehicle) => vehicle.id);
    if (vehicleIds.length === 0) return [];
  }

  let query = supabase
    .from("sale_profitability")
    .select("id, invoice_id, vehicle_id, sale_kind, sale_price, sale_currency, revenue_amount, cost_amount, margin_amount, owner_amount, commission_amount, cost_status, cost_policy_version, recognized_at, sale_orders(order_no, profiles!sale_orders_salesperson_id_fkey(full_name)), invoices(invoice_no), vehicles(vin, make, model, source)")
    .eq("dealer_id", dealerId)
    .order("recognized_at", { ascending: false })
    .order("id", { ascending: true })
    .limit(500);

  if (filters.from) query = query.gte("recognized_at", filters.from);
  if (filters.to) query = query.lte("recognized_at", filters.to);
  if (filters.kind) query = query.eq("sale_kind", filters.kind);
  if (filters.status) query = query.eq("cost_status", filters.status);
  if (filters.currency === "DOP" || filters.currency === "USD") {
    query = query.eq("sale_currency", filters.currency);
  }
  if (vehicleIds) query = query.in("vehicle_id", vehicleIds);
  if (orderIds) query = query.in("sale_order_id", orderIds);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  const ids = (data ?? []).map((row) => row.id);
  const { data: adjustments, error: adjustmentError } = ids.length
    ? await supabase
      .from("sale_profitability_adjustments")
      .select("profitability_id, amount")
      .eq("dealer_id", dealerId)
      .in("profitability_id", ids)
    : { data: [], error: null };
  if (adjustmentError) throw new Error(adjustmentError.message);

  const adjustmentByProfitability = new Map<string, number>();
  for (const adjustment of adjustments ?? []) {
    adjustmentByProfitability.set(
      adjustment.profitability_id,
      (adjustmentByProfitability.get(adjustment.profitability_id) ?? 0) + Number(adjustment.amount)
    );
  }

  const invoiceIds = (data ?? []).map((row) => row.invoice_id);
  const journalByInvoice = new Map<string, number>();
  if (invoiceIds.length > 0) {
    const { data: journalEntries, error: journalError } = await supabase
      .from("journal_entries")
      .select("entry_no, source_id")
      .eq("dealer_id", dealerId)
      .eq("source_type", "invoice_revenue")
      .in("source_id", invoiceIds);
    if (journalError) throw new Error(journalError.message);
    for (const entry of journalEntries ?? []) {
      if (entry.source_id) journalByInvoice.set(entry.source_id, entry.entry_no);
    }
  }

  const rows = (data ?? []).map((row) => {
    const order = firstRelation(row.sale_orders);
    const salesperson = firstRelation(order?.profiles);
    const invoice = firstRelation(row.invoices);
    const vehicle = firstRelation(row.vehicles);
    const adjustmentAmount = adjustmentByProfitability.get(row.id) ?? 0;
    return {
      id: row.id,
      invoice_id: row.invoice_id,
      invoice_no: invoice?.invoice_no ?? "",
      order_no: order?.order_no ?? "",
      vin: vehicle?.vin ?? "",
      make: vehicle?.make ?? "",
      model: vehicle?.model ?? "",
      seller: salesperson?.full_name ?? null,
      origin: vehicle?.source ?? "",
      sale_kind: row.sale_kind,
      sale_price: Number(row.sale_price),
      sale_currency: row.sale_currency,
      revenue_amount: row.revenue_amount == null ? null : Number(row.revenue_amount),
      cost_amount: row.cost_amount == null ? null : Number(row.cost_amount),
      margin_amount: row.margin_amount == null ? null : Number(row.margin_amount),
      adjustment_amount: adjustmentAmount,
      adjusted_margin: row.margin_amount == null ? null : Number(row.margin_amount) - adjustmentAmount,
      owner_amount: row.owner_amount == null ? null : Number(row.owner_amount),
      commission_amount: row.commission_amount == null ? null : Number(row.commission_amount),
      cost_status: row.cost_status,
      policy_version: row.cost_policy_version,
      recognized_at: row.recognized_at,
      journal_entry_no: journalByInvoice.get(row.invoice_id) ?? null
    };
  });

  return rows;
}

function csvCell(value: string | number | null) {
  const text = value == null ? "" : String(value);
  return `"${text.replaceAll('"', '""')}"`;
}

export function toProfitabilityCsv(rows: ProfitabilityReportRow[]): string {
  const header = [
    "Fecha", "Factura", "Orden", "VIN", "Vehículo", "Vendedor", "Origen", "Tipo", "Moneda",
    "Precio venta", "Ingreso propio DOP", "Costo DOP", "Margen original DOP",
    "Ajustes DOP", "Margen ajustado DOP", "Monto propietario DOP", "Comisión DOP",
    "Estado costo", "Versión política", "Asiento"
  ];
  const lines = rows.map((row) => [
    row.recognized_at,
    row.invoice_no,
    row.order_no,
    row.vin,
    `${row.make} ${row.model}`.trim(),
    row.seller,
    row.origin,
    row.sale_kind === "consignment" ? "Consignación" : "Propia",
    row.sale_currency,
    row.sale_price,
    row.revenue_amount,
    row.cost_amount,
    row.margin_amount,
    row.adjustment_amount,
    row.adjusted_margin,
    row.owner_amount,
    row.commission_amount,
    row.cost_status === "validated" ? "Validado" : "Pendiente",
    row.policy_version,
    row.journal_entry_no
  ]);
  return [header, ...lines].map((line) => line.map(csvCell).join(",")).join("\r\n");
}


