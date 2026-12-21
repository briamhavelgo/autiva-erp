import { randomUUID } from "node:crypto";
import { getPermissions } from "@/lib/user-permissions";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { ContractPdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import { fmtDate, fmtMoney } from "@/lib/format";
import { financingLegLabel } from "@/lib/financing-legs";
import { chargeModeLabel } from "@/lib/closing-charges";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";
import { createSupabaseArtifactStore, generateSaleDocumentArtifact } from "@/lib/sale-document-artifacts";
import { documentModelInfo } from "@/lib/sale-document-model";
import { chargeableFeesTotal, computeOrderFigures, contractDraftLabel } from "@/lib/sale-order-figures";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ orderId: string }> }) {
  return handleContractPdf(request, context.params, false);
}

export async function POST(request: Request, context: { params: Promise<{ orderId: string }> }) {
  return handleContractPdf(request, context.params, true);
}

async function handleContractPdf(request: Request, params: Promise<{ orderId: string }>, shouldGenerate: boolean) {
  const { orderId } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  if (!permissions.has("sales.view")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  if (shouldGenerate && !permissions.has("sales.documents")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const [{ data: order }, { data: dealer }, { data: feeRows }, { data: legRows }, { data: chargeRows }] = await Promise.all([
    supabase.from("sale_orders").select(`*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(id, dealer_id, branch_id, stock_no, vin, make, model, year, color, mileage, engine, transmission, status, source, lot_number, co2_g_km, list_price, list_currency, acquired_at, arrived_at, location, description, created_at, updated_at, photos), profiles!sale_orders_salesperson_id_fkey(full_name)`).eq("id", orderId).eq("dealer_id", dealerId).maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, address, phone, email, logo_url").eq("id", dealerId).maybeSingle(),
    supabase.from("sale_order_fees").select("concept, amount, base_amount, currency, mode").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("sort_order"),
    supabase.from("sale_order_financing_legs").select("id, position, creditor_kind, entity_name, principal, annual_rate, term_months").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("position"),
    supabase.from("sale_order_financing_leg_charges").select("leg_id, concept, mode, interest_on_charge, total_amount, tax_amount, beneficiary_kind, beneficiary_name, waiver_cost_borne_by").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("position")
  ]);
  if (!order || !dealer) return new Response("Contrato no encontrado", { status: 404 });
  let cedula: string | null = null;
  let rnc: string | null = null;
  try {
    if (order.customers?.cedula_enc) cedula = decryptPii(order.customers.cedula_enc);
    if (order.customers?.rnc_enc) rnc = decryptPii(order.customers.rnc_enc);
  } catch { cedula = null; rnc = null; }
  const currency = order.sale_currency;
  const feeLabels: Record<string, string> = { placa: "Primera Placa", marbete: "Marbete", co2: "Emisiones CO2" };
  const feeGroups = groupSaleOrderFees(feeRows ?? []);
  const legacyFees = [
    Number(order.placa_amount ?? 0) > 0 ? { label: "Primera Placa", amount: fmtMoney(order.placa_amount, currency) } : null,
    Number(order.marbete_amount ?? 0) > 0 ? { label: "Marbete", amount: fmtMoney(order.marbete_amount, currency) } : null,
    Number(order.co2_amount ?? 0) > 0 ? { label: "Emisiones CO2", amount: fmtMoney(order.co2_amount, currency) } : null
  ].filter((fee): fee is { label: string; amount: string } => fee !== null);
  const fees = feeGroups.chargeable.length > 0
    ? feeGroups.chargeable.map((fee) => ({ label: feeLabels[fee.concept] ?? fee.concept, amount: fmtMoney(fee.amount, fee.currency) }))
    : legacyFees;
  const nonChargeableFees = [...feeGroups.nonChargeable, ...feeGroups.legacyPending].map((fee) => ({
    label: feeLabels[fee.concept] ?? fee.concept,
    amount: fmtMoney(fee.amount, fee.currency),
    modeLabel: fee.modeLabel
  }));
  const customerName = order.customers?.full_name ?? "Cliente";
  const store = createSupabaseArtifactStore(createSupabaseAdminClient());

  // La generación legal falla cerrada hasta que exista una versión aprobada y vigente.
  const templateVersion = await store.findApprovedTemplateVersion(dealerId, "contrato_venta_vehiculo");
  if (!templateVersion) {
    return new Response("El contrato no está disponible: falta un modelo aprobado y vigente.", {
      status: 409,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const url = new URL(request.url);
  if (!shouldGenerate) {
    const latest = await store.findLatestArtifact(dealerId, orderId, "contrato_venta_vehiculo");
    if (latest) {
      try {
        const bytes = await store.downloadArtifact(latest.file_path);
        return pdfResponse(bytes, customerName, order.order_no, latest.id);
      } catch {
        return new Response("No se pudo recuperar el contrato emitido.", { status: 500, headers: { "Cache-Control": "private, no-store" } });
      }
    }
    return new Response("No hay un contrato emitido para descargar.", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  // Un contrato definitivo no se emite si los importes no cuadran (inicial + permuta + financiamiento = total).
  const figures = computeOrderFigures({
    salePrice: Number(order.sale_price),
    chargeableFees: chargeableFeesTotal({ chargeableCount: feeGroups.chargeable.length, chargeableTotal: feeGroups.chargeableTotal }, { placa: Number(order.placa_amount ?? 0), marbete: Number(order.marbete_amount ?? 0), co2: Number(order.co2_amount ?? 0) }),
    storedTotal: order.total == null ? null : Number(order.total),
    downPayment: Number(order.down_payment ?? 0),
    legPrincipals: (legRows ?? []).map((leg) => Number(leg.principal)),
    financedAmount: Number(order.financed_amount ?? 0),
    tradeInAmount: Number(order.trade_in_amount ?? 0)
  });
  const draftLabel = contractDraftLabel(order.status);
  if (!draftLabel && !figures.reconciled) {
    return new Response(figures.problem ?? "Los importes de la orden no cuadran.", { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  const snapshot = {
    order_no: order.order_no,
    customer_name: customerName,
    vehicle_vin: order.vehicles?.vin ?? "",
    sale_price: Number(order.sale_price),
    currency,
    total: figures.total,
    down_payment: figures.downPayment,
    trade_in: figures.tradeIn,
    financed: figures.financed,
    template_version_no: templateVersion.version_no
  };
  let rendered: Uint8Array | null = null;
  try {
    const artifact = await generateSaleDocumentArtifact({
      store,
      dealerId,
      actorId: session.user.id,
      saleOrderId: orderId,
      documentCode: "contrato_venta_vehiculo",
      templateVersionId: templateVersion.id,
      requestId: validRequestId(url.searchParams.get("request_id")),
      data: snapshot,
      requiredVariables: ["order_no", "customer_name", "vehicle_vin", "sale_price", "currency"],
      render: async () => {
        const buffer = await renderToBuffer(<ContractPdf dealer={{ name: dealer.name, legalName: dealer.legal_name, rnc: dealer.rnc, address: dealer.address, phone: dealer.phone, email: dealer.email, logoUrl: dealer.logo_url }} orderNo={order.order_no} date={fmtDate(order.sale_date)} customer={{ fullName: customerName, document: cedula ? `Cédula No. ${cedula}` : rnc ? `RNC No. ${rnc}` : "", address: order.customers?.address ?? null }} vehicle={{ make: order.vehicles?.make ?? "", model: order.vehicles?.model ?? "", year: order.vehicles?.year ?? null, vin: order.vehicles?.vin ?? "", stockNo: order.vehicles?.stock_no ?? "", color: order.vehicles?.color ?? null, mileage: order.vehicles?.mileage ?? 0 }} price={fmtMoney(order.sale_price, currency)} currency={currency} downPayment={fmtMoney(order.down_payment, currency)} bankFinanced={fmtMoney(Math.max(0, Number(order.financed_amount) - Number(order.dealer_financed_amount ?? 0)), currency)} term={order.term_months} rate={order.interest_rate} dealerFinanced={fmtMoney(order.dealer_financed_amount ?? 0, currency)} dealerTerm={order.dealer_term_months ?? 0} dealerRate={order.dealer_interest_rate ?? 0} financingLegs={(legRows ?? []).map((leg) => ({ label: financingLegLabel(leg), amount: fmtMoney(leg.principal, currency), term: leg.term_months, rate: Number(leg.annual_rate) }))} fees={fees} nonChargeableFees={nonChargeableFees} financingInstitution={order.financing_institution ?? null} salesperson={order.profiles?.full_name ?? null} total={fmtMoney(figures.total, currency)} tradeIn={figures.tradeIn > 0 ? fmtMoney(figures.tradeIn, currency) : null} closingCharges={(chargeRows ?? []).map((charge) => ({ label: `Gasto de cierre · ${charge.concept}`, amount: fmtMoney(Number(charge.total_amount), currency), modeLabel: chargeModeLabel(charge) }))} model={documentModelInfo("contrato_venta_vehiculo", templateVersion)} draftLabel={draftLabel} />);
        rendered = new Uint8Array(buffer);
        return rendered;
      }
    });
    if (!rendered) throw new Error("El documento generado está vacío.");
    return pdfResponse(rendered, customerName, order.order_no, artifact.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo generar el contrato.";
    const status = message.includes("plantilla") || message.includes("variables") || message.includes("vigente") ? 409 : 500;
    return new Response(message, { status, headers: { "Cache-Control": "private, no-store" } });
  }
}

function validRequestId(value: string | null): string {
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : randomUUID();
}

function pdfResponse(bytes: Uint8Array, customerName: string, orderNo: string, artifactId: string): Response {
  const filename = documentFileName(customerName, orderNo, "CONTRATO");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Document-Artifact": artifactId
    }
  });
}
