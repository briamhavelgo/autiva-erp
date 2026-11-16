#!/usr/bin/env node
/**
 * Genera la evidencia QA de proyección vs. realizado para un VIN sintético.
 * Lee la base local, usa la consulta/CSV reales del reporte y falla si los
 * importes, el enlace al diario o la conciliación no coinciden.
 *
 * Ejecutar desde la raíz:
 * pnpm --filter @autiva/erp exec tsx --conditions=react-server --env-file=.env.local scripts/profitability-evidence.ts
 */
import { createClient } from "@supabase/supabase-js";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { calcularRentabilidadVehiculo } from "@/lib/dgii-tax";
import { fetchProfitabilityReport, toProfitabilityCsv } from "@/lib/profitability-report";

async function main() {
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !serviceKey) throw new Error("Faltan NEXT_PUBLIC_SUPABASE_URL o SUPABASE_SERVICE_ROLE_KEY.");

const DEALER_ID = "d0000000-0000-0000-0000-000000000001";
const VIN = "QA1RENT0000000001";
const INVOICE_ID = "a7100000-0000-4000-8000-000000000006";
const OUT_DIR = join(fileURLToPath(new URL("../../..", import.meta.url)), "docs", "evidencias", "backlog-29-32");
const REPORT_DIR = join(OUT_DIR, "reportes-sinteticos");
const stamp = "20261111";

const supabase = createClient(url, serviceKey, { auth: { persistSession: false } });
function fail(message: string): never {
  throw new Error(message);
}

const { data: vehicle, error: vehicleError } = await supabase
  .from("vehicles")
  .select("id, vin, source, purchase_price, purchase_currency, list_price, list_currency, placa_amount, placa_currency, marbete_amount, co2_amount, co2_currency, cif_exchange_rate")
  .eq("dealer_id", DEALER_ID).eq("vin", VIN).maybeSingle();
if (vehicleError) fail(vehicleError.message);
if (!vehicle) fail(`No existe el vehículo sintético ${VIN}.`);

const { data: costs, error: costsError } = await supabase
  .from("vehicle_costs")
  .select("amount, currency, source_type, note")
  .eq("dealer_id", DEALER_ID).eq("vehicle_id", vehicle.id);
if (costsError) fail(costsError.message);

const projection = calcularRentabilidadVehiculo({
  precioLista: Number(vehicle.list_price),
  monedaLista: vehicle.list_currency,
  precioCompra: Number(vehicle.purchase_price),
  monedaCompra: vehicle.purchase_currency,
  source: vehicle.source,
  tasaCambio: vehicle.cif_exchange_rate == null ? null : Number(vehicle.cif_exchange_rate),
  tasas: {
    placa: { amount: vehicle.placa_amount, currency: vehicle.placa_currency },
    marbete: { amount: vehicle.marbete_amount, currency: "DOP" },
    co2: { amount: vehicle.co2_amount, currency: vehicle.co2_currency }
  },
  costosAdicionales: (costs ?? []).map((cost) => ({ amount: cost.amount, currency: cost.currency, source_type: cost.source_type }))
});

const rows = await fetchProfitabilityReport(supabase as never, DEALER_ID, { vin: VIN });
const row = rows.find((candidate) => candidate.invoice_id === INVOICE_ID) ?? fail("El reporte no devolvió el snapshot sintético.");
if (row.cost_status !== "validated") fail(`El snapshot quedó ${row.cost_status}.`);
if (row.margin_amount !== 180000) fail(`Margen original inesperado: ${row.margin_amount}.`);
if (row.adjusted_margin !== 170000) fail(`Margen ajustado inesperado: ${row.adjusted_margin}.`);
if (row.journal_entry_no == null) fail("El snapshot no está enlazado a un asiento contable.");
if (projection.gananciaNeta === row.margin_amount) fail("La proyección y el realizado deben ser cifras distintas.");

const { data: journalEntries, error: journalError } = await supabase
  .from("journal_entries")
  .select("id, entry_no, source_type, status, journal_lines(debit, credit, base_debit, base_credit)")
  .eq("dealer_id", DEALER_ID).eq("source_id", INVOICE_ID);
if (journalError) fail(journalError.message);
const revenueEntry = (journalEntries ?? []).find((entry) => entry.source_type === "invoice_revenue") ?? fail("Falta el asiento invoice_revenue.");
const costEntry = (journalEntries ?? []).find((entry) => entry.source_type === "invoice_cost") ?? fail("Falta el asiento invoice_cost.");
const sums = (entry: typeof revenueEntry) => (entry.journal_lines ?? []).reduce(
  (total, line) => ({
    debit: total.debit + Number(line.debit),
    credit: total.credit + Number(line.credit),
    baseDebit: total.baseDebit + Number(line.base_debit),
    baseCredit: total.baseCredit + Number(line.base_credit)
  }),
  { debit: 0, credit: 0, baseDebit: 0, baseCredit: 0 }
);
const revenueSums = sums(revenueEntry);
const costSums = sums(costEntry);
if (revenueSums.debit !== 1000000 || revenueSums.credit !== 1000000) fail(`Asiento de ingreso descuadrado: ${JSON.stringify(revenueSums)}.`);
if (costSums.debit !== 820000 || costSums.credit !== 820000) fail(`Asiento de costo descuadrado: ${JSON.stringify(costSums)}.`);
if (costSums.debit !== row.cost_amount) fail("El costo del asiento no coincide con el snapshot.");

const csv = toProfitabilityCsv(rows);
if (!csv.includes(`"${row.invoice_no}"`) || !csv.includes(`"${row.journal_entry_no}"`)) fail("El CSV no contiene factura o asiento esperados.");
if (!csv.includes('"180000"') || !csv.includes('"10000"') || !csv.includes('"170000"')) fail("El CSV no contiene margen original, ajuste y margen ajustado.");
mkdirSync(REPORT_DIR, { recursive: true });
writeFileSync(join(REPORT_DIR, `rentabilidad-realizada-${stamp}.csv`), `${csv}\n`);

const evidence = {
  stamp,
  vin: VIN,
  dealer: "Concesionario Demo",
  synthetic: true,
  policy: "c05-draft-v1 (no aprobada)",
  projection: {
    listPrice: projection.precioListaBruto,
    saleNetOfItbis: projection.ventaSinItbis,
    capitalizedCosts: projection.totalCostosSinItbis,
    margin: projection.gananciaNeta
  },
  realized: {
    invoice: row.invoice_no,
    order: row.order_no,
    revenue: row.revenue_amount,
    cost: row.cost_amount,
    margin: row.margin_amount,
    adjustment: row.adjustment_amount,
    adjustedMargin: row.adjusted_margin,
    costStatus: row.cost_status,
    journalEntry: row.journal_entry_no
  },
  journal: [
    { entryNo: revenueEntry.entry_no, type: revenueEntry.source_type, status: revenueEntry.status, ...revenueSums },
    { entryNo: costEntry.entry_no, type: costEntry.source_type, status: costEntry.status, ...costSums }
  ],
  checks: [
    "proyección y realizado son distintos",
    "margen original 180,000.00 DOP",
    "margen ajustado 170,000.00 DOP tras ajuste de 10,000.00",
    "costo del snapshot coincide con el asiento de costo 820,000.00",
    "ambos asientos están balanceados y enlazados por factura"
  ]
};
writeFileSync(join(REPORT_DIR, `rentabilidad-realizada-${stamp}.json`), `${JSON.stringify(evidence, null, 2)}\n`);

console.log(JSON.stringify(evidence, null, 2));
console.log(`CSV: ${join(REPORT_DIR, `rentabilidad-realizada-${stamp}.csv`)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
