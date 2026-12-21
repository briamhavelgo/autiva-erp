import Link from "next/link";
import { getPermissions } from "@/lib/user-permissions";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { DownloadPdfButton, PrintButton } from "@/components/print-button";
import { fmtMoney, fmtDate } from "@/lib/format";
import { financingLegLabel } from "@/lib/financing-legs";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";
import { createSupabaseArtifactStore } from "@/lib/sale-document-artifacts";

export const metadata = { title: "Contrato de compraventa" };

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function contractHtml(input: {
  dealer: { name: string; legal_name: string | null; rnc: string | null; address: string | null; logo_url?: string | null };
  orderNo: string;
  date: string;
  customer: { full_name: string; cedula: string | null; rnc: string | null; address: string | null; phone: string | null };
  vehicle: { make: string; model: string; year: number | null; vin: string; stock_no: string; color: string | null; mileage: number };
  price: string;
  currency: string;
  downPayment: string;
  bankFinanced: string;
  term: number;
  rate: number;
  dealerFinanced: string;
  dealerTerm: number;
  dealerRate: number;
  financingLegs?: Array<{ label: string; amount: string; term: number; rate: number }>;
  fees: {
    chargeable: Array<{ label: string; amount: string }>;
    nonChargeable: Array<{ label: string; amount: string; modeLabel: string }>;
  };
  financingInstitution: string | null;
  salesperson: string | null;
}) {
  const buyerId = input.customer.cedula ? `Cédula No. ${input.customer.cedula}` : input.customer.rnc ? `RNC No. ${input.customer.rnc}` : "";
  return `
<div class="contract-content" style="font-family: Arial, sans-serif; font-size: 12px; line-height: 1.45; color: #111827; max-width: 760px; margin: 0 auto; padding: 42px;">
  <div style="display: flex; justify-content: space-between; align-items: center; border-bottom: 2px solid #111827; padding-bottom: 10px;">
    <div style="text-align: left;">
      <h1 style="margin: 0; font-size: 21px; font-weight: 700;">${escapeHtml(input.dealer.name)}</h1>
      <p style="font-size: 11px; margin: 3px 0;">${escapeHtml(input.dealer.legal_name ?? "")}${input.dealer.rnc ? ` · RNC ${escapeHtml(input.dealer.rnc)}` : ""}</p>
      <p style="font-size: 11px; margin: 3px 0;">${escapeHtml(input.dealer.address ?? "")}</p>
    </div>
    ${input.dealer.logo_url ? `<img src="${escapeHtml(input.dealer.logo_url)}" alt="Logo" style="height: 64px; width: auto; object-fit: contain;" />` : ""}
  </div>
  <h2 style="text-align: center; font-size: 16px; margin: 18px 0 4px; font-weight: 700;">CONTRATO DE COMPRAVENTA DE VEHÍCULO</h2>
  <p style="text-align: center; margin: 0 0 18px;">Orden No. ${escapeHtml(input.orderNo)} · ${escapeHtml(input.date)}</p>

  <p style="margin: 10px 0;">Entre <b>${escapeHtml(input.dealer.name)}</b>, en lo adelante "EL VENDEDOR", y <b>${escapeHtml(input.customer.full_name)}</b>, ${escapeHtml(buyerId)}, en lo adelante "EL COMPRADOR", se celebra el presente contrato:</p>

  <h3 style="font-size: 13px; margin: 15px 0 8px;">PRIMERO — OBJETO</h3>
  <p style="margin: 10px 0;">El VENDEDOR vende al COMPRADOR el siguiente vehículo:</p>
  <ul style="margin: 6px 0 12px; padding-left: 18px;">
    <li style="margin: 4px 0;">Marca/Modelo: <b>${escapeHtml(input.vehicle.make)} ${escapeHtml(input.vehicle.model)} ${input.vehicle.year ?? ""}</b></li>
    <li style="margin: 4px 0;">VIN: <b>${escapeHtml(input.vehicle.vin)}</b> · Stock: ${escapeHtml(input.vehicle.stock_no)}</li>
    <li style="margin: 4px 0;">Color: ${escapeHtml(input.vehicle.color ?? "-")} · Millaje: ${input.vehicle.mileage.toLocaleString("es-DO")} km</li>
  </ul>

  <h3 style="font-size: 13px; margin: 15px 0 8px;">SEGUNDO — PRECIO Y FORMA DE PAGO</h3>
  <p style="margin: 10px 0;">El precio de venta del vehículo es de <b>${escapeHtml(input.price)}</b> (${escapeHtml(input.currency)}).${input.fees.chargeable.length > 0 ? " Adicionalmente, el COMPRADOR asume los siguientes cargos cobrables:" : ""}</p>
  ${input.fees.chargeable.length > 0 ? `<ul style="margin: 6px 0 12px; padding-left: 18px;">
    ${input.fees.chargeable.map((fee) => `<li style="margin: 4px 0;">${escapeHtml(fee.label)}: ${escapeHtml(fee.amount)}</li>`).join("")}
  </ul>` : ""}
  ${input.fees.nonChargeable.length > 0 ? `<p style="margin: 10px 0; padding: 8px; border: 1px dashed #6b7280; font-size: 11px;">Conceptos no cobrables (solo informativos; no suman al precio): ${input.fees.nonChargeable.map((fee) => `${escapeHtml(fee.label)} ${escapeHtml(fee.amount)} (${escapeHtml(fee.modeLabel)})`).join(" · ")}</p>` : ""}
  <p style="margin: 10px 0;">La forma de pago es la siguiente:</p>
  <ul style="margin: 6px 0 12px; padding-left: 18px;">
    <li style="margin: 4px 0;">Cuota inicial: ${escapeHtml(input.downPayment)}</li>
    ${(input.financingLegs ?? []).map((leg) => `<li style="margin: 4px 0;">${escapeHtml(leg.label)}: ${escapeHtml(leg.amount)}${leg.term > 0 ? ` · Plazo: ${leg.term} meses · Tasa anual: ${leg.rate}%` : ""}</li>`).join("")}
    ${(input.financingLegs ?? []).length === 0 && input.term > 0 ? `<li style="margin: 4px 0;">Financiamiento bancario: ${escapeHtml(input.bankFinanced)}${input.financingInstitution ? ` · ${escapeHtml(input.financingInstitution)}` : ""}</li><li style="margin: 4px 0;">Plazo banco: ${input.term} meses · Tasa anual: ${input.rate}%</li>` : ""}
    ${(input.financingLegs ?? []).length === 0 && input.dealerTerm > 0 ? `<li style="margin: 4px 0;">Financiamiento directo del dealer: ${escapeHtml(input.dealerFinanced)}</li><li style="margin: 4px 0;">Plazo dealer: ${input.dealerTerm} meses · Tasa anual: ${input.dealerRate}%</li>` : ""}
  </ul>

  <h3 style="font-size: 13px; margin: 15px 0 8px;">TERCERO — ENTREGA</h3>
  <p style="margin: 10px 0;">El VENDEDOR entregará el vehículo libre de gravámenes, en el estado en que se encuentra, en la fecha acordada. El COMPRADOR declara haber inspeccionado el vehículo y acepta su estado.</p>

  <h3 style="font-size: 13px; margin: 15px 0 8px;">CUARTO — ACEPTACIÓN</h3>
  <p style="margin: 10px 0;">Las partes aceptan el presente contrato en todas sus partes.</p>

  <div style="margin-top: 52px; display: flex; justify-content: space-between;">
    <div style="text-align: center; width: 43%; border-top: 1px solid #111827; padding-top: 6px;">
      <div>EL VENDEDOR</div>
      <p style="margin: 4px 0;">${escapeHtml(input.salesperson ?? "")}</p>
    </div>
    <div style="text-align: center; width: 43%; border-top: 1px solid #111827; padding-top: 6px;">
      <div>EL COMPRADOR</div>
      <p style="margin: 4px 0;">${escapeHtml(input.customer.full_name)}</p>
    </div>
  </div>
</div>`;
}

export default async function ContractPage({ params }: { params: Promise<{ orderId: string }> }) {
  const { orderId } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("sales.view")) notFound();
  const supabase = await createSupabaseServerClient();

  const { data: order } = await supabase
    .from("sale_orders")
    .select(`*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(id, dealer_id, branch_id, stock_no, vin, make, model, year, color, mileage, engine, transmission, status, source, lot_number, co2_g_km, list_price, list_currency, acquired_at, arrived_at, location, description, created_at, updated_at, photos), profiles!sale_orders_salesperson_id_fkey(full_name)`)
    .eq("id", orderId)
    .maybeSingle();
  if (!order) notFound();

  const dealerId = session.profile.dealer_id!;
  const [{ data: dealer }, { data: feeRows }, { data: legRows }] = await Promise.all([
    supabase.from("dealers").select("name, legal_name, rnc, address, logo_url").eq("id", dealerId).maybeSingle(),
    supabase.from("sale_order_fees").select("concept, amount, base_amount, currency, mode").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("sort_order"),
    supabase.from("sale_order_financing_legs").select("id, position, creditor_kind, entity_name, principal, annual_rate, term_months").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("position")
  ]);
  if (!dealer) notFound();
  const approvedTemplate = await createSupabaseArtifactStore(createSupabaseAdminClient()).findApprovedTemplateVersion(dealerId, "contrato_venta_vehiculo");
  if (!approvedTemplate) {
    const canConfigureDocs = permissions.has("settings.view");
    return (
      <main className="min-h-screen bg-muted/40 p-6" aria-label="Contrato no disponible">
        <div className="mx-auto max-w-2xl rounded-lg border bg-card p-6 text-sm">
          <h1 className="text-lg font-semibold">Contrato no disponible</h1>
          <p className="mt-2 text-muted-foreground">Falta un modelo de contrato aprobado y vigente. La generación legal permanece bloqueada hasta registrar la aprobación correspondiente.</p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link
              href={`/sales/${orderId}`}
              className="inline-flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-medium transition-colors hover:bg-accent"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Volver a la orden
            </Link>
            {canConfigureDocs ? (
              <Link
                href="/settings/documents"
                className="inline-flex items-center rounded-md bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground transition-colors hover:opacity-90"
              >
                Configurar plantillas
              </Link>
            ) : null}
          </div>
        </div>
      </main>
    );
  }
  const feeGroups = groupSaleOrderFees(feeRows ?? []);
  const feeLabels: Record<string, string> = { placa: "Primera Placa", marbete: "Marbete", co2: "Emisiones CO2" };
  const feeView = {
    chargeable: feeGroups.chargeable.map((fee) => ({ label: feeLabels[fee.concept] ?? fee.concept, amount: fmtMoney(fee.amount, fee.currency) })),
    nonChargeable: [...feeGroups.nonChargeable, ...feeGroups.legacyPending].map((fee) => ({ label: feeLabels[fee.concept] ?? fee.concept, amount: fmtMoney(fee.amount, fee.currency), modeLabel: fee.modeLabel }))
  };

  let cedula: string | null = null;
  let rnc: string | null = null;
  try {
    if (order.customers?.cedula_enc) cedula = decryptPii(order.customers.cedula_enc);
    if (order.customers?.rnc_enc) rnc = decryptPii(order.customers.rnc_enc);
  } catch {
    cedula = null;
  }

  const html = contractHtml({
    dealer,
    orderNo: order.order_no,
    date: fmtDate(order.sale_date),
    customer: {
      full_name: order.customers?.full_name ?? "—",
      cedula,
      rnc,
      address: order.customers?.address ?? null,
      phone: order.customers?.phone ?? null
    },
    vehicle: {
      make: order.vehicles?.make ?? "",
      model: order.vehicles?.model ?? "",
      year: order.vehicles?.year ?? null,
      vin: order.vehicles?.vin ?? "",
      stock_no: order.vehicles?.stock_no ?? "",
      color: order.vehicles?.color ?? null,
      mileage: order.vehicles?.mileage ?? 0
    },
    price: fmtMoney(order.sale_price, order.sale_currency),
    currency: order.sale_currency,
    downPayment: fmtMoney(order.down_payment, order.sale_currency),
    bankFinanced: fmtMoney(
      Math.max(0, Number(order.financed_amount) - Number(order.dealer_financed_amount ?? 0)),
      order.sale_currency
    ),
    term: order.term_months,
    rate: order.interest_rate,
    dealerFinanced: fmtMoney(order.dealer_financed_amount ?? 0, order.sale_currency),
    dealerTerm: order.dealer_term_months ?? 0,
    dealerRate: order.dealer_interest_rate ?? 0,
    financingLegs: (legRows ?? []).map((leg) => ({ label: financingLegLabel(leg), amount: fmtMoney(leg.principal, order.sale_currency), term: leg.term_months, rate: Number(leg.annual_rate) })),
    fees: feeView,
    financingInstitution: order.financing_institution ?? null,
    salesperson: order.profiles?.full_name ?? null
  });

  return (
    <main className="print-page min-h-screen bg-muted/40 p-6" aria-label="Contrato imprimible">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4 flex items-center justify-between">
          <p className="text-sm text-muted-foreground print:hidden">Contrato generado — la PII se descifra solo para esta visualización.</p>
          <div className="flex gap-2"><PrintButton /><DownloadPdfButton href={`/api/contracts/${orderId}/pdf`} /></div>
        </div>
        <article dangerouslySetInnerHTML={{ __html: html }} className="paper-preview print-document contract-document rounded-lg border bg-white p-0 shadow-sm print:border-0 print:shadow-none" aria-label={`Contrato de compraventa ${order.order_no}`} />
      </div>
    </main>
  );
}
