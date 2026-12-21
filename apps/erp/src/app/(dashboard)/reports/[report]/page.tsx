import type { ReactNode } from "react";
import { getPermissions } from "@/lib/user-permissions";
import { viewKeyOf } from "@/lib/permission-catalog";
import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Button, Card, CardContent, CardHeader, CardTitle, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@autiva/ui/components";
import { PageHeader } from "@/components/page-header";
import { CONSIGNMENT_STATUS_LABELS, fmtDate, fmtDateTime, fmtMoney, ORDER_STATUS_LABELS, VEHICLE_STATUS_LABELS } from "@/lib/format";
import {
  dealerReservationSummaryItems, fetchAllianceFilterOptions, fetchDealerReservationsReport, fetchReferralsReport,
  referralSummaryItems, summarizeDealerReservations, summarizeReferralConversions, type ReportSummaryItem
} from "@/lib/alliance-reports";
import {
  REFERRAL_CONVERSION_LABELS, REFERRAL_STATUSES, REFERRAL_STATUS_LABELS, REFERRED_KIND_LABELS, REFERRER_KIND_LABELS
} from "@/lib/referrals";
import { RESERVATION_STATUSES, RESERVATION_STATUS_LABELS } from "@/lib/vehicle-reservations";
import {
  fetchPayablesAgingReport, fetchPayablesStatementReport, fetchPayablesSupplierOptions, PAYABLES_STATEMENT_TYPE_LABELS
} from "@/lib/payables-reports";
import { CONDUCES_REPORT_STATUS_OPTIONS, conducesSummaryItems, fetchConducesReport } from "@/lib/conduces-reports";
import { conduceDateTime } from "@/lib/conduce-pdf-data";
import { fuelLevelLabel, VEHICLE_EXIT_STATE_LABELS, vehicleExitReasonLabel } from "@/lib/vehicle-exits";
import {
  buildReportExportHref,
  fetchConsignmentsReport,
  fetchCostOfSalesReport,
  fetchOwnInventoryReport,
  fetchReceivablesAgingReport,
  fetchReceivablesByClientReport,
  fetchReceivablesCustomerOptions,
  fetchReceivablesReceiptsReport,
  fetchReceivablesReport,
  fetchReceivablesStatementReport,
  fetchSalesReport,
  fetchVehicleHistoryReport,
  OPERATIONAL_REPORTS,
  OPERATIONAL_REPORT_HEADERS,
  parseReportFilters,
  type OperationalReport
} from "@/lib/operational-reports";

type StatusOption = [value: string, label: string];
type DisplayRow = { id: string; cells: ReactNode[] };

const STATUS_OPTIONS: Record<OperationalReport, StatusOption[]> = {
  sales: [["emitted", "Emitida"], ["cancelled", "Cancelada"]],
  receivables: [["active", "Activa"], ["defaulted", "Vencida"], ["paid", "Pagada"], ["cancelled", "Cerrada"]],
  "receivables-aging": [],
  "receivables-statement": [],
  "receivables-receipts": [["active", "Activo"], ["voided", "Anulado"]],
  "receivables-by-client": [["active", "Activa"], ["defaulted", "Vencida"], ["paid", "Pagada"], ["cancelled", "Cerrada"]],
  "payables-aging": [],
  "payables-statement": [],
  inventory: Object.entries(VEHICLE_STATUS_LABELS),
  consignments: Object.entries(CONSIGNMENT_STATUS_LABELS),
  "cost-of-sales": [["validated", "Validado"], ["pending", "Pendiente"]],
  "vehicle-history": [],
  "dealer-reservations": RESERVATION_STATUSES.map((status) => [status.value, status.label]),
  referrals: REFERRAL_STATUSES.map((status) => [status.value, status.label]),
  conduces: CONDUCES_REPORT_STATUS_OPTIONS.map(([value, label]): StatusOption => [value, label])
};

const TEXT_FILTERS: Partial<Record<OperationalReport, Array<{ key: "ncf" | "customer" | "vin" | "owner"; label: string }>>> = {
  sales: [{ key: "ncf", label: "NCF" }, { key: "customer", label: "Cliente" }],
  receivables: [{ key: "customer", label: "Cliente" }],
  inventory: [{ key: "vin", label: "VIN" }],
  consignments: [{ key: "owner", label: "Propietario" }, { key: "vin", label: "VIN" }],
  "cost-of-sales": [{ key: "vin", label: "VIN" }],
  "vehicle-history": [{ key: "vin", label: "VIN" }],
  conduces: [{ key: "customer", label: "Cliente" }, { key: "vin", label: "VIN o stock" }]
};

const CUSTOMER_FILTER_REPORTS = new Set<OperationalReport>([
  "receivables-aging", "receivables-statement", "receivables-receipts", "receivables-by-client"
]);
const CURRENCY_FILTER_REPORTS = new Set<OperationalReport>([
  "receivables", "receivables-aging", "receivables-statement", "receivables-receipts", "receivables-by-client",
  "payables-aging", "payables-statement"
]);
const SUPPLIER_FILTER_REPORTS = new Set<OperationalReport>(["payables-aging", "payables-statement"]);
/** Reportes con filtro por dealer aliado y por responsable. */
const ALLIANCE_REPORTS = new Set<OperationalReport>(["dealer-reservations", "referrals"]);

function money(amount: number | null, currency: string | null) {
  if (amount == null) return "—";
  return currency ? fmtMoney(amount, currency) : amount.toLocaleString("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default async function OperationalReportPage({
  params,
  searchParams
}: {
  params: Promise<{ report: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const { report: segment } = await params;
  if (!Object.hasOwn(OPERATIONAL_REPORTS, segment)) notFound();

  const report = segment as OperationalReport;
  const config = OPERATIONAL_REPORTS[report];
  if (!permissions.has(viewKeyOf(config.module))) notFound();

  const filters = parseReportFilters(await searchParams);
  const exportHref = buildReportExportHref(`/api/reports/${report}`, filters);
  const noVinHistory = report === "vehicle-history" && !filters.vin;
  const showDateRange = !["receivables-aging", "receivables-statement", "payables-aging", "payables-statement"].includes(report);
  const needsSupplier = report === "payables-statement" && !filters.supplierId;
  let customerOptions: Array<{ id: string; full_name: string }> = [];
  let supplierOptions: Array<{ id: string; name: string }> = [];
  let allianceOptions: Awaited<ReturnType<typeof fetchAllianceFilterOptions>> = { alliedDealers: [], responsibles: [] };
  let summary: ReportSummaryItem[] = [];
  let headers: string[] = noVinHistory ? [...OPERATIONAL_REPORT_HEADERS["vehicle-history"]] : [];
  let rows: DisplayRow[] = [];

  if (!noVinHistory) {
    const supabase = await createSupabaseServerClient();
    if (CUSTOMER_FILTER_REPORTS.has(report)) {
      customerOptions = await fetchReceivablesCustomerOptions(supabase, session.profile.dealer_id!);
    }
    if (SUPPLIER_FILTER_REPORTS.has(report)) {
      supplierOptions = await fetchPayablesSupplierOptions(supabase, session.profile.dealer_id!);
    }
    if (ALLIANCE_REPORTS.has(report)) {
      allianceOptions = await fetchAllianceFilterOptions(supabase, session.profile.dealer_id!);
    }
    switch (report) {
    case "sales": {
      const data = await fetchSalesReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS.sales];
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.issue_date), row.ncf,
        <Link className="underline underline-offset-2" href={`/invoices/${row.id}`} key="invoice">{row.invoice_no}</Link>,
        row.order_no, row.vin, row.customer, row.origin, row.modality, row.seller ?? "—", row.currency,
        money(row.net_amount, row.currency), money(row.charges_amount, row.currency), money(row.itbis_amount, row.currency),
        money(row.total_amount, row.currency), row.status === "emitted" ? "Emitida" : row.status === "cancelled" ? "Cancelada" : row.status
      ] }));
      break;
    }
    case "receivables": {
      const data = await fetchReceivablesReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS.receivables];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.customer, row.invoice_no, row.debtor, fmtDate(row.start_date), fmtDate(row.due_date), row.currency,
        money(row.total_amount, row.currency), money(row.applied_amount, row.currency), money(row.balance_amount, row.currency), row.days_overdue
      ] }));
      break;
    }
    case "receivables-aging": {
      const data = await fetchReceivablesAgingReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["receivables-aging"]];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.customer, row.currency, money(row.age_current, row.currency), money(row.age_1_30, row.currency), money(row.age_31_60, row.currency),
        money(row.age_61_90, row.currency), money(row.age_over_90, row.currency), money(row.balance_amount, row.currency)
      ] }));
      break;
    }
    case "receivables-statement": {
      headers = [...OPERATIONAL_REPORT_HEADERS["receivables-statement"]];
      if (!filters.customerId) break;
      const data = await fetchReceivablesStatementReport(supabase, session.profile.dealer_id!, filters);
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.date), row.type === "receivable" ? "Factura / CxC" : row.type === "maturity" ? "Vencimiento" : row.type === "advance" ? "Anticipo" : "Cobro / recibo",
        row.customer, row.invoice_no,
        <Link className="underline underline-offset-2" href={`/finance/receivables/${row.receivable_id}`} key="receivable">CxC · {row.receivable_id.slice(0, 8)}</Link>,
        fmtDate(row.due_date), row.method || "—", row.currency, money(row.amount, row.currency), money(row.debit_amount, row.currency),
        money(row.credit_amount, row.currency), money(row.balance_amount, row.currency), row.status, row.application
      ] }));
      break;
    }
    case "receivables-receipts": {
      const data = await fetchReceivablesReceiptsReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["receivables-receipts"]];
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.date), row.customer, row.invoice_no,
        row.receivable_id ? <Link className="underline underline-offset-2" href={`/finance/receivables/${row.receivable_id}`} key="receivable">CxC · {row.receivable_id.slice(0, 8)}</Link> : "—",
        row.method, row.currency, money(row.amount, row.currency), money(row.itbis_retained, row.currency),
        row.status === "active" ? "Activo" : "Anulado", row.application
      ] }));
      break;
    }
    case "receivables-by-client": {
      const data = await fetchReceivablesByClientReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["receivables-by-client"]];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.customer, row.currency, money(row.total_amount, row.currency), money(row.applied_amount, row.currency),
        money(row.balance_amount, row.currency), row.document_count
      ] }));
      break;
    }
    case "payables-aging": {
      const data = await fetchPayablesAgingReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["payables-aging"]];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.supplier, row.currency, money(row.age_0_30, row.currency), money(row.age_31_60, row.currency),
        money(row.age_61_90, row.currency), money(row.age_over_90, row.currency), money(row.overdue_amount, row.currency),
        money(row.balance_amount, row.currency), row.unapplied_advance_amount ? money(row.unapplied_advance_amount, row.currency) : "—",
        row.unapplied_credit_note_amount ? money(row.unapplied_credit_note_amount, row.currency) : "—"
      ] }));
      break;
    }
    case "payables-statement": {
      headers = [...OPERATIONAL_REPORT_HEADERS["payables-statement"]];
      if (!filters.supplierId) break;
      const data = await fetchPayablesStatementReport(supabase, session.profile.dealer_id!, filters);
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.date), PAYABLES_STATEMENT_TYPE_LABELS[row.type], row.supplier,
        row.payable_id ? <Link className="underline underline-offset-2" href="/finance" key="payable">CxP · {row.payable_id.slice(0, 8)}</Link> : "—",
        row.description || "—", row.due_date ? fmtDate(row.due_date) : "—", row.method || "—", row.currency,
        row.debit_amount ? money(row.debit_amount, row.currency) : "—", row.credit_amount ? money(row.credit_amount, row.currency) : "—",
        money(row.balance_amount, row.currency), row.reference || "—", row.batch || "—"
      ] }));
      break;
    }
    case "inventory": {
      const data = await fetchOwnInventoryReport(supabase, createSupabaseAdminClient(), session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS.inventory];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.vin, row.stock_no, row.make, row.model, row.source, fmtDate(row.entered_at), row.location,
        VEHICLE_STATUS_LABELS[row.status] ?? row.status, row.currency, money(row.reference_purchase_price, row.currency),
        money(row.validated_cost_amount, "DOP"), row.cost_status === "validated" ? "Validado" : "Pendiente", row.branch
      ] }));
      break;
    }
    case "consignments": {
      const data = await fetchConsignmentsReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS.consignments];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.vin, row.owner, fmtDate(row.received_at), money(row.agreed_amount, row.currency), row.currency,
        money(row.price_amount, row.price_currency), row.price_currency, row.commission_amount ?? "—",
        CONSIGNMENT_STATUS_LABELS[row.status] ?? row.status, "—"
      ] }));
      break;
    }
    case "cost-of-sales": {
      const data = await fetchCostOfSalesReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["cost-of-sales"]];
      rows = data.map((row) => ({ id: row.id, cells: [
        row.vin, row.invoice_no, row.order_no, fmtDate(row.recognized_at),
        row.sale_kind === "consignment" ? "Consignación" : "Propia",
        row.cost_amount === null ? "Pendiente" : money(row.cost_amount, "DOP"),
        row.cost_status === "validated" ? "Validado" : "Pendiente", row.cost_policy_version,
        money(row.margin_amount, "DOP")
      ] }));
      break;
    }
    case "vehicle-history": {
      const data = await fetchVehicleHistoryReport(supabase, createSupabaseAdminClient(), session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["vehicle-history"]];
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDateTime(row.occurred_at), row.type, row.reference, row.description ?? "—", row.status ?? "—", row.actor ?? "—",
        money(row.amount, row.currency), row.currency ?? "—"
      ] }));
      break;
    }
    case "dealer-reservations": {
      const data = await fetchDealerReservationsReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS["dealer-reservations"]];
      summary = dealerReservationSummaryItems(summarizeDealerReservations(data));
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.reserved_on), fmtDate(row.expires_on),
        <Link className="underline underline-offset-2" href={`/inventory/${row.vehicle_id}`} key="vehicle">{row.vehicle}</Link>,
        row.vin, row.allied_dealer, row.responsible || "—", RESERVATION_STATUS_LABELS[row.status] ?? row.status,
        row.sale_order_id && row.order_no
          ? <Link className="underline underline-offset-2" href={`/sales/${row.sale_order_id}`} key="order">{row.order_no}</Link>
          : "—",
        row.closed_at ? fmtDate(row.closed_at) : "—", row.status_reason || "—"
      ] }));
      break;
    }
    case "conduces": {
      const data = await fetchConducesReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS.conduces];
      summary = conducesSummaryItems(data);
      rows = data.map((row) => ({ id: row.id, cells: [
        <Link className="underline underline-offset-2" href={`/conduces/${row.id}`} key="conduce">{row.conduce_no}</Link>,
        conduceDateTime(row.out_at), vehicleExitReasonLabel(row.reason),
        <Link className="underline underline-offset-2" href={`/inventory/${row.vehicle_id}`} key="vehicle">{row.vehicle || "—"}</Link>,
        row.vin, row.customer || "—", row.driver || "—",
        row.from_location || "—", row.to_location || "—", row.handed_over_by || "—", row.received_by || "—",
        row.expected_return_at ? conduceDateTime(row.expected_return_at) : "—", row.returned_at ? conduceDateTime(row.returned_at) : "—",
        row.odometer_out != null ? row.odometer_out.toLocaleString("es-DO") : "—", row.odometer_in != null ? row.odometer_in.toLocaleString("es-DO") : "—",
        row.fuel_out ? fuelLevelLabel(row.fuel_out) : "—", row.fuel_in ? fuelLevelLabel(row.fuel_in) : "—",
        row.condition_out || "—", row.return_condition || "—", row.return_received_by || "—",
        VEHICLE_EXIT_STATE_LABELS[row.state], row.state === "voided" ? "—" : row.signed ? "Sí" : "No",
        row.sale_order_id && row.order_no
          ? <Link className="underline underline-offset-2" href={`/sales/${row.sale_order_id}`} key="order">{row.order_no}</Link>
          : "—"
      ] }));
      break;
    }
    case "referrals": {
      const data = await fetchReferralsReport(supabase, session.profile.dealer_id!, filters);
      headers = [...OPERATIONAL_REPORT_HEADERS.referrals];
      summary = referralSummaryItems(summarizeReferralConversions(data));
      rows = data.map((row) => ({ id: row.id, cells: [
        fmtDate(row.referral_date), row.referrer, REFERRER_KIND_LABELS[row.referrer_kind] ?? row.referrer_kind, row.referred,
        REFERRED_KIND_LABELS[row.referred_kind] ?? row.referred_kind, row.responsible || "—",
        REFERRAL_STATUS_LABELS[row.status] ?? row.status, REFERRAL_CONVERSION_LABELS[row.conversion], row.reservation || "—",
        row.sale_order_id && row.order_no
          ? <Link className="underline underline-offset-2" href={`/sales/${row.sale_order_id}`} key="order">{row.order_no}</Link>
          : "—",
        row.order_status ? ORDER_STATUS_LABELS[row.order_status] ?? row.order_status : "—"
      ] }));
      break;
    }
    }
  }

  const textFilters = TEXT_FILTERS[report] ?? [];
  const statusOptions = STATUS_OPTIONS[report];
  const selectedStatus = filters.status && statusOptions.some(([value]) => value === filters.status) ? filters.status : "all";

  return (
    <div className="space-y-6">
      <PageHeader title={config.title} description={config.description} />

      <Card>
        <CardHeader><CardTitle>Filtros</CardTitle></CardHeader>
        <CardContent>
          <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {showDateRange ? <>
              <div className="space-y-1">
                <Label htmlFor="from">Desde</Label>
                <Input id="from" name="from" type="date" defaultValue={filters.from} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="to">Hasta</Label>
                <Input id="to" name="to" type="date" defaultValue={filters.to} />
              </div>
            </> : null}
            {report === "receivables-aging" ? (
              <div className="space-y-1">
                <Label htmlFor="asOf">Fecha de corte</Label>
                <Input id="asOf" name="asOf" type="date" defaultValue={filters.asOf ?? new Date().toISOString().slice(0, 10)} />
              </div>
            ) : null}
            {CUSTOMER_FILTER_REPORTS.has(report) ? (
              <div className="space-y-1">
                <Label htmlFor="customerId">Cliente{report === "receivables-statement" ? " *" : ""}</Label>
                <Select name="customerId" defaultValue={filters.customerId ?? "all"} required={report === "receivables-statement"}>
                  <SelectTrigger id="customerId"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{report === "receivables-statement" ? "Selecciona un cliente" : "Todos los clientes"}</SelectItem>
                    {customerOptions.map((customer) => <SelectItem key={customer.id} value={customer.id}>{customer.full_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {SUPPLIER_FILTER_REPORTS.has(report) ? (
              <div className="space-y-1">
                <Label htmlFor="supplierId">Proveedor{report === "payables-statement" ? " *" : ""}</Label>
                <Select name="supplierId" defaultValue={filters.supplierId ?? "all"} required={report === "payables-statement"}>
                  <SelectTrigger id="supplierId"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">{report === "payables-statement" ? "Selecciona un proveedor" : "Todos los proveedores"}</SelectItem>
                    {supplierOptions.map((supplier) => <SelectItem key={supplier.id} value={supplier.id}>{supplier.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {CURRENCY_FILTER_REPORTS.has(report) ? (
              <div className="space-y-1">
                <Label htmlFor="currency">Moneda</Label>
                <Select name="currency" defaultValue={filters.currency ?? "all"}>
                  <SelectTrigger id="currency"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas</SelectItem>
                    <SelectItem value="DOP">DOP</SelectItem>
                    <SelectItem value="USD">USD</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {ALLIANCE_REPORTS.has(report) ? <>
              <div className="space-y-1">
                <Label htmlFor="alliedDealerId">Dealer aliado</Label>
                <Select name="alliedDealerId" defaultValue={filters.alliedDealerId ?? "all"}>
                  <SelectTrigger id="alliedDealerId"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los dealers</SelectItem>
                    {allianceOptions.alliedDealers.map((dealer) => <SelectItem key={dealer.id} value={dealer.id}>{dealer.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="responsibleId">Responsable</Label>
                <Select name="responsibleId" defaultValue={filters.responsibleId ?? "all"}>
                  <SelectTrigger id="responsibleId"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos los responsables</SelectItem>
                    {allianceOptions.responsibles.map((person) => <SelectItem key={person.id} value={person.id}>{person.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </> : null}
            {statusOptions.length ? (
              <div className="space-y-1">
                <Label htmlFor="status">Estado</Label>
                <Select name="status" defaultValue={selectedStatus}>
                  <SelectTrigger id="status"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos</SelectItem>
                    {statusOptions.map(([value, label]) => <SelectItem key={value} value={value}>{label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            {textFilters.map((field) => (
              <div className="space-y-1" key={field.key}>
                <Label htmlFor={field.key}>{field.label}</Label>
                <Input id={field.key} name={field.key} defaultValue={filters[field.key]} placeholder="Contiene…" />
              </div>
            ))}
            <div className="flex items-end gap-2">
              <Button type="submit" size="sm">Filtrar</Button>
              {needsSupplier ? (
                <Button size="sm" variant="outline" disabled>Selecciona un proveedor</Button>
              ) : report === "receivables-statement" && !filters.customerId ? (
                <Button size="sm" variant="outline" disabled>Selecciona un cliente</Button>
              ) : (
                <Button asChild size="sm" variant="outline"><Link href={exportHref}>Exportar CSV</Link></Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      {summary.length ? (
        <dl className="grid gap-3 sm:grid-cols-3 lg:grid-cols-5" aria-label="Resumen del reporte">
          {summary.map((item) => (
            <div key={item.label} className="rounded-lg border bg-card p-4">
              <dt className="text-xs text-muted-foreground">{item.label}</dt>
              <dd className="mt-1 text-xl font-semibold tabular-nums">{item.value}</dd>
            </div>
          ))}
        </dl>
      ) : null}

      <Card>
        <CardHeader><CardTitle>Resultados ({rows.length})</CardTitle></CardHeader>
        <CardContent>
          <Table scrollRegionLabel={`Tabla de ${config.title}`} className="min-w-max">
            <TableHeader>
              <TableRow>{headers.map((header) => <TableHead key={header}>{header}</TableHead>)}</TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.id}>
                  {row.cells.map((cell, index) => <TableCell key={`${row.id}-${index}`}>{cell}</TableCell>)}
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {noVinHistory ? <p className="mt-3 text-sm text-muted-foreground">Indica el VIN completo para consultar el historial.</p> : null}
          {report === "receivables-statement" && !filters.customerId ? <p className="mt-3 text-sm text-muted-foreground">Selecciona un cliente para consultar su estado de cuenta.</p> : null}
          {!noVinHistory && rows.length === 0 ? <p className="mt-3 text-sm text-muted-foreground">Sin resultados para los filtros seleccionados.</p> : null}
          {report === "sales" ? <p className="mt-3 text-xs text-muted-foreground">El desglose de cargos solo se muestra cuando quedó guardado en la factura.</p> : null}
          {report === "inventory" ? <p className="mt-3 text-xs text-muted-foreground">El precio de compra es solo una referencia; el costo usa componentes capitalizados y validados. Los costos abiertos quedan pendientes.</p> : null}
          {report === "consignments" ? <p className="mt-3 text-xs text-muted-foreground">El saldo del propietario se deja sin determinar porque no hay un saldo de liquidación persistido en esta fuente.</p> : null}
          {report === "receivables-aging" ? <p className="mt-3 text-xs text-muted-foreground">La antigüedad se cuenta desde el vencimiento de cada cuota: «Por vencer» son las cuotas que vencen en la fecha de corte o después. El saldo usa aplicaciones actuales de las cuotas; el esquema no conserva saldos históricos al corte. Lo que no está cubierto por cuotas se mide desde el inicio de la CxC.</p> : null}
          {report === "receivables-statement" ? <p className="mt-3 text-xs text-muted-foreground">Los vencimientos son informativos; el saldo cambia por CxC y recibos activos con vínculo a receivable_id. Los anticipos no aplicados no reducen el saldo.</p> : null}
          {needsSupplier ? <p className="mt-3 text-sm text-muted-foreground">Selecciona un proveedor para consultar su estado de cuenta.</p> : null}
          {report === "payables-aging" ? <p className="mt-3 text-xs text-muted-foreground">La antigüedad se cuenta desde la fecha de cada cuenta por pagar hasta hoy. El saldo descuenta lo aplicado a la fecha de consulta (pagos y retenciones); el esquema no conserva saldos históricos. «Vencido» es la parte del saldo cuya fecha de vencimiento ya pasó y ya está incluida en los tramos. No incluye cuentas canceladas. Un anticipo o una nota de crédito aplicados ya reducen el saldo como un pago; «Anticipos sin aplicar» es el dinero entregado que todavía no se aplicó a una cuenta, y «Notas de crédito sin aplicar» es el crédito a favor que todavía no se aplicó a una factura. Ambos son informativos: no reducen el saldo ni los tramos.</p> : null}
          {report === "payables-statement" ? <p className="mt-3 text-xs text-muted-foreground">Cada cuenta por pagar es un cargo y cada pago activo un abono; los pagos y anticipos anulados no aparecen. «Anticipo aplicado» es un anticipo ya entregado que se cancela contra la cuenta: baja el saldo como un pago. «Anticipo sin aplicar» es informativo (su monto va en el concepto) y no cambia el saldo. «Retenciones aplicadas» agrupa el ITBIS/ISR retenido que se aplicó junto a un pago. «Nota de crédito aplicada» baja el saldo como un pago; «Nota de crédito sin aplicar» es informativa y no cambia el saldo. Cuando varias facturas se pagaron con un solo pago, cada una conserva su abono y comparte el código de «Pago en lote». El saldo corre por moneda.</p> : null}
          {report === "receivables-receipts" ? <p className="mt-3 text-xs text-muted-foreground">Los anticipos se identifican como pagos ligados a una orden con CxC, pero sin receivable_id.</p> : null}
           {report === "receivables-by-client" ? <p className="mt-3 text-xs text-muted-foreground">Se presenta una fila por cliente y moneda para no sumar importes de monedas distintas.</p> : null}
          {report === "dealer-reservations" ? <p className="mt-3 text-xs text-muted-foreground">Las fechas filtran por el día en que se reservó. Una reserva cuenta como vencida cuando pasó su plazo sin venta en curso, y como vendida cuando la venta al dealer quedó facturada.</p> : null}
          {report === "conduces" ? <p className="mt-3 text-xs text-muted-foreground">Las fechas filtran por el día de salida del conduce. «Fuera ahora» incluye los atrasados (pasó la hora esperada de regreso). Para el historial de un vehículo escribe su VIN o stock; para el de un cliente, su nombre. Los conduces anulados no cuentan como pendientes de firma.</p> : null}
          {report === "referrals" ? <p className="mt-3 text-xs text-muted-foreground">Cada referido cuenta una sola vez: si generó reserva y venta, cuenta como venta. Una reserva o una venta pertenece a un solo referido, y una venta cancelada o una reserva cancelada o vencida deja de contar. El filtro de dealer aliado incluye al dealer que refiere, al dealer referido y al dealer de la reserva relacionada.</p> : null}
          {report === "vehicle-history" ? <p className="mt-3 text-xs text-muted-foreground">Cada importe pertenece a su evento y no es un total; una compra o costo puede tener registros operativos, fiscales y contables separados. Los ajustes sin moneda persistida se muestran sin símbolo de moneda.</p> : null}
        </CardContent>
      </Card>
    </div>
  );
}
