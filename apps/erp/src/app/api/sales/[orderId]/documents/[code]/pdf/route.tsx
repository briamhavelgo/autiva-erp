import { randomUUID } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { CuadrePdf, ReceiptPdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import { fmtDate } from "@/lib/format";
import { financingLegLabel } from "@/lib/financing-legs";
import { chargeModeLabel } from "@/lib/closing-charges";
import { canEditModule, canViewModule } from "@/lib/permissions";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";
import { createSupabaseArtifactStore, generateSaleDocumentArtifact } from "@/lib/sale-document-artifacts";
import { documentModelInfo } from "@/lib/sale-document-model";
import { chargeableFeesTotal, computeOrderFigures, contractDraftLabel } from "@/lib/sale-order-figures";
import { buildInvoiceBlock, buildPaymentCalendars } from "@/lib/cuadre-sections";
import { santoDomingoDate } from "@/lib/time-alerts";

export const runtime = "nodejs";

const DOCUMENTS = {
  cuadre_operacion: { title: "CUADRE", required: ["order_no", "customer_name", "vehicle_vin", "sale_price", "currency"] },
  declaracion_responsabilidad_recepcion: { title: "RECEPCION", required: ["order_no", "customer_name", "vehicle_vin", "currency"] }
} as const;

type DocumentCode = keyof typeof DOCUMENTS;

export async function GET(request: Request, context: { params: Promise<{ orderId: string; code: string }> }) {
  return handleSaleDocumentPdf(request, context.params, false);
}

export async function POST(request: Request, context: { params: Promise<{ orderId: string; code: string }> }) {
  return handleSaleDocumentPdf(request, context.params, true);
}

async function handleSaleDocumentPdf(request: Request, params: Promise<{ orderId: string; code: string }>, shouldGenerate: boolean) {
  const { orderId, code } = await params;
  if (!(code in DOCUMENTS)) return new Response("Documento no soportado", { status: 404 });
  const documentCode = code as DocumentCode;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "sales")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  if (shouldGenerate && !canEditModule(session.profile.role, "sales")) {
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
  if (!order || !dealer) return new Response("Orden no encontrada", { status: 404 });

  const store = createSupabaseArtifactStore(createSupabaseAdminClient());
  const templateVersion = await store.findApprovedTemplateVersion(dealerId, documentCode);
  if (!templateVersion) {
    return new Response(`El documento ${documentCode} no está disponible: falta una plantilla aprobada y vigente.`, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const url = new URL(request.url);
  if (!shouldGenerate) {
    const latest = await store.findLatestArtifact(dealerId, orderId, documentCode);
    if (latest) {
      try {
        const bytes = await store.downloadArtifact(latest.file_path);
        return pdfResponse(bytes, order.order_no, order.customers?.full_name ?? "Cliente", documentCode, latest.id);
      } catch {
        return new Response("No se pudo recuperar el documento emitido.", { status: 500, headers: { "Cache-Control": "private, no-store" } });
      }
    }
    return new Response("No hay un documento emitido para descargar.", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const customerName = order.customers?.full_name ?? "Cliente";
  const currency = order.sale_currency;
  const customerDocument = readableDocument(order.customers);
  const feeGroups = groupSaleOrderFees(feeRows ?? []);
  const allFees = [...feeGroups.chargeable, ...feeGroups.nonChargeable, ...feeGroups.legacyPending].map((fee) => ({
    label: feeLabel(fee.concept),
    amount: new Intl.NumberFormat("es-DO", { style: "currency", currency: fee.currency === "USD" ? "USD" : "DOP" }).format(fee.amount),
    modeLabel: fee.modeLabel
  }));
  // El cuadre es un documento de importes: no se emite si inicial + permuta + financiamiento no igualan el total.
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
  if (documentCode === "cuadre_operacion" && !draftLabel && !figures.reconciled) {
    return new Response(figures.problem ?? "Los importes de la orden no cuadran.", { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }
  const model = documentModelInfo(documentCode, templateVersion);
  const storedLegs = (legRows ?? []).map((leg) => ({ ...leg, creditor_kind: leg.creditor_kind as "external" | "dealer" }));
  const invoiceBlock = buildInvoiceBlock({
    total: figures.total,
    downPayment: figures.downPayment,
    tradeIn: figures.tradeIn,
    financedAmount: Number(order.financed_amount ?? 0),
    legs: storedLegs
  });
  const paymentCalendars = buildPaymentCalendars({
    legs: storedLegs,
    charges: (chargeRows ?? []).map((charge) => ({ leg_id: charge.leg_id, mode: charge.mode, interest_on_charge: charge.interest_on_charge, total_amount: Number(charge.total_amount) })),
    orderNo: order.order_no,
    saleDate: order.sale_date ?? santoDomingoDate(new Date(order.created_at)),
    total: figures.total,
    downPayment: figures.downPayment,
    tradeIn: figures.tradeIn
  });
  const snapshot = {
    order_no: order.order_no,
    customer_name: customerName,
    vehicle_vin: order.vehicles?.vin ?? "",
    sale_price: Number(order.sale_price),
    currency,
    template_version_no: templateVersion.version_no,
    ...(documentCode === "cuadre_operacion"
      ? { total: figures.total, down_payment: figures.downPayment, trade_in: figures.tradeIn, financed: figures.financed }
      : {})
  };

  let rendered: Uint8Array | null = null;
  try {
    const artifact = await generateSaleDocumentArtifact({
      store,
      dealerId,
      actorId: session.user.id,
      saleOrderId: orderId,
      documentCode,
      templateVersionId: templateVersion.id,
      requestId: validRequestId(url.searchParams.get("request_id")),
      data: snapshot,
      requiredVariables: [...DOCUMENTS[documentCode].required],
      render: async () => {
        const buffer = documentCode === "cuadre_operacion"
          ? await renderToBuffer(<CuadrePdf
              dealer={dealerView(dealer)}
              orderNo={order.order_no}
              date={fmtDate(order.sale_date)}
              customer={{ fullName: customerName, document: customerDocument }}
              vehicle={vehicleView(order.vehicles)}
              currency={currency}
              price={Number(order.sale_price)}
              downPayment={Number(order.down_payment)}
              bankFinanced={Math.max(0, Number(order.financed_amount) - Number(order.dealer_financed_amount ?? 0))}
              dealerFinanced={Number(order.dealer_financed_amount ?? 0)}
              financingLegs={(legRows ?? []).map((leg) => ({ label: financingLegLabel(leg), amount: Number(leg.principal) }))}
              closingCharges={(chargeRows ?? []).map((charge) => ({ label: `Gasto de cierre · ${charge.concept}`, amount: Number(charge.total_amount), modeLabel: chargeModeLabel(charge) }))}
              fees={allFees}
              total={figures.total}
              tradeIn={figures.tradeIn}
              invoiceBlock={invoiceBlock}
              paymentCalendars={paymentCalendars}
              model={model}
              notes={order.notes}
              draftLabel={draftLabel}
            />)
          : await renderToBuffer(<ReceiptPdf
              dealer={dealerView(dealer)}
              orderNo={order.order_no}
              date={fmtDate(order.sale_date)}
              customer={{ fullName: customerName, document: customerDocument, address: order.customers?.address ?? null, phone: order.customers?.phone ?? null }}
              vehicle={vehicleView(order.vehicles)}
              salesperson={order.profiles?.full_name ?? null}
              notes={order.notes}
              model={model}
            />);
        rendered = new Uint8Array(buffer);
        return rendered;
      }
    });
    if (!rendered) throw new Error("El documento generado está vacío.");
    return pdfResponse(rendered, order.order_no, customerName, documentCode, artifact.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo generar el documento.";
    const status = message.includes("plantilla") || message.includes("variables") || message.includes("vigente") ? 409 : 500;
    return new Response(message, { status, headers: { "Cache-Control": "private, no-store" } });
  }
}

function feeLabel(concept: string) {
  return { placa: "Primera Placa", marbete: "Marbete", co2: "Emisiones CO2" }[concept] ?? concept;
}

function dealerView(dealer: { name: string; legal_name: string | null; rnc: string | null; address: string | null; phone: string | null; email: string | null; logo_url: string | null }) {
  return { name: dealer.name, legalName: dealer.legal_name, rnc: dealer.rnc, address: dealer.address, phone: dealer.phone, email: dealer.email, logoUrl: dealer.logo_url };
}

function vehicleView(vehicle: { make: string; model: string; year: number | null; vin: string; stock_no: string; color: string | null; mileage: number } | null) {
  return { make: vehicle?.make ?? "", model: vehicle?.model ?? "", year: vehicle?.year ?? null, vin: vehicle?.vin ?? "", stockNo: vehicle?.stock_no ?? "", color: vehicle?.color ?? null, mileage: vehicle?.mileage ?? 0 };
}

function readableDocument(customer: { cedula_enc: string | null; rnc_enc: string | null } | null): string {
  try {
    if (customer?.cedula_enc) return `Cédula No. ${decryptPii(customer.cedula_enc)}`;
    if (customer?.rnc_enc) return `RNC No. ${decryptPii(customer.rnc_enc)}`;
  } catch {
    return "";
  }
  return "";
}

function validRequestId(value: string | null): string {
  return value && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)
    ? value
    : randomUUID();
}

function pdfResponse(bytes: Uint8Array, orderNo: string, customerName: string, documentCode: DocumentCode, artifactId: string): Response {
  const filename = documentFileName(customerName, orderNo, DOCUMENTS[documentCode].title);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Document-Artifact": artifactId
    }
  });
}
