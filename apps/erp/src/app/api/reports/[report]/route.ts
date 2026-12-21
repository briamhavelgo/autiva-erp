import { NextResponse, type NextRequest } from "next/server";
import { getPermissions } from "@/lib/user-permissions";
import { viewKeyOf } from "@/lib/permission-catalog";
import { getSession } from "@autiva/auth";
import { createSupabaseServerClient } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { fetchConducesReport, toConducesCsv } from "@/lib/conduces-reports";
import { fetchDealerReservationsReport, fetchReferralsReport, toDealerReservationsCsv, toReferralsCsv } from "@/lib/alliance-reports";
import { fetchPayablesAgingReport, fetchPayablesStatementReport, toPayablesAgingCsv, toPayablesStatementCsv } from "@/lib/payables-reports";
import {
  fetchConsignmentsReport,
  fetchCostOfSalesReport,
  fetchOwnInventoryReport,
  fetchReceivablesAgingReport,
  fetchReceivablesByClientReport,
  fetchReceivablesReceiptsReport,
  fetchReceivablesReport,
  fetchReceivablesStatementReport,
  fetchSalesReport,
  fetchVehicleHistoryReport,
  OPERATIONAL_REPORTS,
  parseReportFilters,
  toConsignmentCsv,
  toCostOfSalesCsv,
  toOwnInventoryCsv,
  toReceivablesAgingCsv,
  toReceivablesByClientCsv,
  toReceivablesReceiptsCsv,
  toReceivablesCsv,
  toReceivablesStatementCsv,
  toSalesCsv,
  toVehicleHistoryCsv,
  type OperationalReport
} from "@/lib/operational-reports";

export async function GET(request: NextRequest, { params }: { params: Promise<{ report: string }> }) {
  const { report: segment } = await params;
  if (!Object.hasOwn(OPERATIONAL_REPORTS, segment)) {
    return NextResponse.json({ error: "Reporte no encontrado." }, { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const report = segment as OperationalReport;
  const config = OPERATIONAL_REPORTS[report];
  const session = await getSession();
  const permissions = await getPermissions();
  if (!session || !session.dealer || session.dealer.status === "suspended" || !session.profile.is_active) {
    return NextResponse.json({ error: "Sesión no válida." }, { status: 401, headers: { "Cache-Control": "private, no-store" } });
  }
  if (!permissions.has(viewKeyOf(config.module))) {
    return NextResponse.json({ error: "No tienes permiso para exportar este reporte." }, { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const filters = parseReportFilters(Object.fromEntries(request.nextUrl.searchParams.entries()));
  if (report === "receivables-statement" && !filters.customerId) {
    return NextResponse.json({ error: "Selecciona un cliente para exportar su estado de cuenta." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  if (report === "payables-statement" && !filters.supplierId) {
    return NextResponse.json({ error: "Selecciona un proveedor para exportar su estado de cuenta." }, { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }
  let csv: string;
  if (report === "vehicle-history" && !filters.vin) {
    csv = toVehicleHistoryCsv([]);
  } else {
    const supabase = await createSupabaseServerClient();
    switch (report) {
      case "sales": csv = toSalesCsv(await fetchSalesReport(supabase, session.dealer.id, filters)); break;
      case "receivables": csv = toReceivablesCsv(await fetchReceivablesReport(supabase, session.dealer.id, filters)); break;
      case "receivables-aging": csv = toReceivablesAgingCsv(await fetchReceivablesAgingReport(supabase, session.dealer.id, filters)); break;
      case "receivables-statement": csv = toReceivablesStatementCsv(await fetchReceivablesStatementReport(supabase, session.dealer.id, filters)); break;
      case "receivables-receipts": csv = toReceivablesReceiptsCsv(await fetchReceivablesReceiptsReport(supabase, session.dealer.id, filters)); break;
      case "receivables-by-client": csv = toReceivablesByClientCsv(await fetchReceivablesByClientReport(supabase, session.dealer.id, filters)); break;
      case "payables-aging": csv = toPayablesAgingCsv(await fetchPayablesAgingReport(supabase, session.dealer.id, filters)); break;
      case "payables-statement": csv = toPayablesStatementCsv(await fetchPayablesStatementReport(supabase, session.dealer.id, filters)); break;
      case "inventory": csv =toOwnInventoryCsv(await fetchOwnInventoryReport(supabase, createSupabaseAdminClient(), session.dealer.id, filters)); break;
      case "consignments": csv = toConsignmentCsv(await fetchConsignmentsReport(supabase, session.dealer.id, filters)); break;
      case "cost-of-sales": csv = toCostOfSalesCsv(await fetchCostOfSalesReport(supabase, session.dealer.id, filters)); break;
      case "vehicle-history": csv = toVehicleHistoryCsv(await fetchVehicleHistoryReport(supabase, createSupabaseAdminClient(), session.dealer.id, filters)); break;
      case "dealer-reservations": csv = toDealerReservationsCsv(await fetchDealerReservationsReport(supabase, session.dealer.id, filters)); break;
      case "referrals": csv = toReferralsCsv(await fetchReferralsReport(supabase, session.dealer.id, filters)); break;
      case "conduces": csv = toConducesCsv(await fetchConducesReport(supabase, session.dealer.id, filters)); break;
    }
  }

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${config.filename}"`,
      "Cache-Control": "private, no-store"
    }
  });
}
