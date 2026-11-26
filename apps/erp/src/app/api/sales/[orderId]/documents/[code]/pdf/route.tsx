import { randomUUID } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { CuadrePdf, ReceiptPdf, TemplateMarkdownPdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import {
  computeOperationFingerprint,
  validateManualFieldsInput
} from "@/lib/document-process-rules";
import {
  loadSaleDocumentOrderData,
  resolveEffectiveDocumentDefinition
} from "@/lib/sale-document-compliance";
import { extractDocxText, extractTemplateVariables } from "@/lib/document-template-studio";
import { fmtDate } from "@/lib/format";
import { financingLegLabel } from "@/lib/financing-legs";
import { chargeModeLabel } from "@/lib/closing-charges";
import { canEditModule, canViewModule } from "@/lib/permissions";
import {
  findMissingTemplateVariables,
  formatMissingVariablesGuidance,
  interpolateTemplateContent
} from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { createSupabaseArtifactStore, generateSaleDocumentArtifact } from "@/lib/sale-document-artifacts";
import { documentModelInfo } from "@/lib/sale-document-model";
import { chargeableFeesTotal as reconciledChargeableFeesTotal, computeOrderFigures, contractDraftLabel } from "@/lib/sale-order-figures";
import { buildInvoiceBlock, buildPaymentCalendars } from "@/lib/cuadre-sections";
import { santoDomingoDate } from "@/lib/time-alerts";

export const runtime = "nodejs";

const AUTHORIZED_LENDER_APPROVAL_ROLES = new Set(["owner", "admin", "manager", "finance"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string; code: string }> }
) {
  const { orderId, code } = await context.params;
  const session = await requireActiveDealer();
  if (!canViewModule(session.profile.role, "sales")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const { data: order } = await supabase
    .from("sale_orders")
    .select("id, order_no, customers!sale_orders_same_dealer_customer_fkey(full_name)")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!order) return new Response("Orden no encontrada", { status: 404 });

  const url = new URL(request.url);
  const artifactId = url.searchParams.get("artifact_id");
  const admin = createSupabaseAdminClient();
  const store = createSupabaseArtifactStore(admin);
  const effectiveDef = await resolveEffectiveDocumentDefinition(admin, dealerId, code);
  const label = effectiveDef?.name ?? SALE_DOCUMENT_LABELS[code] ?? code;

  let targetArtifact = null;
  if (artifactId) {
    const { data: specific } = await admin
      .from("sale_document_artifacts")
      .select("id, dealer_id, sale_order_id, document_code, version_no, request_id, file_path, file_name, mime, size, sha256, snapshot, generated_at")
      .eq("id", artifactId)
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", orderId)
      .eq("document_code", code)
      .maybeSingle();
    targetArtifact = specific ? { ...specific, snapshot: (specific.snapshot ?? {}) as Record<string, unknown> } : null;
  } else {
    targetArtifact = await store.findLatestArtifact(dealerId, orderId, code);
  }

  if (!targetArtifact) {
    return new Response("Aún no existe una emisión histórica para este documento.", {
      status: 404,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  try {
    const bytes = await store.downloadArtifact(targetArtifact.file_path);
    return pdfResponse(bytes, order.order_no, order.customers?.full_name ?? "Cliente", code, label, targetArtifact.id);
  } catch {
    return new Response("No se pudo recuperar el archivo histórico del documento.", {
      status: 500,
      headers: { "Cache-Control": "private, no-store" }
    });
  }
}

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string; code: string }> }
) {
  const { orderId, code } = await context.params;
  const session = await requireActiveDealer();
  if (!canEditModule(session.profile.role, "sales")) {
    return new Response("Sin permisos para emitir nuevos documentos.", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  const dealerId = session.profile.dealer_id!;
  const admin = createSupabaseAdminClient();
  const effectiveDef = await resolveEffectiveDocumentDefinition(admin, dealerId, code);
  const label = effectiveDef?.name ?? SALE_DOCUMENT_LABELS[code];
  if (!effectiveDef || !label) return new Response("Documento no soportado o deshabilitado", { status: 404 });

  if (effectiveDef.fulfillmentMode === "pending_content") {
    return new Response(`El documento ${label} está pendiente de formato fuente; adjúntalo manualmente al expediente.`, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" }
    });
  }
  if (effectiveDef.fulfillmentMode === "external_evidence") {
    return new Response(`El requisito ${label} es una evidencia externa; adjúntala desde el expediente.`, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" }
    });
  }
  if (code === "carta_aprobacion_prestamo" && !AUTHORIZED_LENDER_APPROVAL_ROLES.has(session.profile.role ?? "")) {
    return new Response("Solo un emisor autorizado de crédito puede generar la carta de aprobación de préstamo.", {
      status: 403,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  let body: { requestId?: unknown; manualFields?: Record<string, unknown> } = {};
  try {
    body = (await request.json()) as { requestId?: unknown; manualFields?: Record<string, unknown> };
  } catch {
    body = {};
  }

  const { valid: validManualFields, errors: manualErrors } = validateManualFieldsInput(code, body.manualFields);
  if (manualErrors.length > 0) {
    return new Response(manualErrors.join(" "), { status: 400, headers: { "Cache-Control": "private, no-store" } });
  }

  const supabase = await createSupabaseServerClient();
  const { data: orderAccess } = await supabase
    .from("sale_orders")
    .select("id")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!orderAccess) return new Response("Orden no encontrada", { status: 404 });

  const loaded = await loadSaleDocumentOrderData(admin, dealerId, orderId);
  if (!loaded) return new Response("Orden no encontrada", { status: 404 });
  const { order, dealer, allFees, chargeableFeesTotal } = loaded;
  const [{ data: financingLegs }, { data: closingCharges }] = await Promise.all([
    supabase.from("sale_order_financing_legs").select("id, position, creditor_kind, entity_name, principal, annual_rate, term_months").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("position"),
    supabase.from("sale_order_financing_leg_charges").select("leg_id, concept, mode, interest_on_charge, total_amount, tax_amount, beneficiary_kind, beneficiary_name, waiver_cost_borne_by").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("position")
  ]);
  const figures = computeOrderFigures({
    salePrice: Number(order.sale_price),
    chargeableFees: reconciledChargeableFeesTotal(
      { chargeableCount: allFees.filter((fee) => fee.modeLabel === "Cobrable").length, chargeableTotal: chargeableFeesTotal },
      { placa: Number(order.placa_amount ?? 0), marbete: Number(order.marbete_amount ?? 0), co2: Number(order.co2_amount ?? 0) }
    ),
    storedTotal: order.total == null ? null : Number(order.total),
    downPayment: Number(order.down_payment ?? 0),
    legPrincipals: (financingLegs ?? []).map((leg) => Number(leg.principal)),
    financedAmount: Number(order.financed_amount ?? 0),
    tradeInAmount: Number(order.trade_in_amount ?? 0)
  });
  const draftLabel = contractDraftLabel(order.status);
  if (code === "cuadre_operacion" && !draftLabel && !figures.reconciled) {
    return new Response(figures.problem ?? "Los importes de la orden no cuadran.", { status: 409, headers: { "Cache-Control": "private, no-store" } });
  }

  const store = createSupabaseArtifactStore(admin);
  const templateVersion = await store.findApprovedTemplateVersion(dealerId, code);
  if (!templateVersion) {
    return new Response(`El documento ${label} (${code}) no está disponible: falta una plantilla aprobada y vigente en el catálogo.`, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  if (!templateVersion.file_path || !/\.(md|txt|docx)$/i.test(templateVersion.file_path)) {
    return new Response(`La versión aprobada de ${label} no tiene un archivo de plantilla compatible (.md, .txt o .docx).`, {
      status: 422,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  let templateMarkdown = "";
  try {
    const fileBytes = await store.downloadArtifact(templateVersion.file_path);
    templateMarkdown = /\.docx$/i.test(templateVersion.file_path)
      ? extractDocxText(fileBytes)
      : new TextDecoder("utf-8").decode(fileBytes);
  } catch {
    return new Response(`No se pudo leer el archivo aprobado de la plantilla ${label}.`, {
      status: 422,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  if (!templateMarkdown.trim()) {
    return new Response(`El archivo aprobado de la plantilla ${label} está vacío o corrupto.`, {
      status: 422,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const customerName = order.customers?.full_name ?? "Cliente";
  const currency = order.sale_currency;
  const customerDocument = readableDocument(order.customers);
  const variables = loaded.buildVariablesWithExtras(validManualFields);

  const requiredVars = extractTemplateVariables(templateMarkdown);
  const missingVars = findMissingTemplateVariables(requiredVars, variables);
  if (missingVars.length > 0) {
    const guided = formatMissingVariablesGuidance(missingVars);
    return new Response(
      `No se puede emitir el documento final. Faltan datos obligatorios: ${guided.join("; ")}.`,
      { status: 409, headers: { "Cache-Control": "private, no-store" } }
    );
  }
  const totalAmount = Number(order.total || Math.round((Number(order.sale_price) + chargeableFeesTotal) * 100) / 100);
  const opFingerprint = computeOperationFingerprint({
    customerId: order.customer_id ?? "",
    vehicleId: order.vehicle_id,
    salePrice: Number(order.sale_price),
    downPayment: Number(order.down_payment),
    financedAmount: Number(order.financed_amount),
    dealerFinancedAmount: Number(order.dealer_financed_amount ?? 0),
    chargeableFeesTotal,
    totalAmount,
    saleCurrency: currency,
    saleType: order.sale_type,
    tradeInVehicleId: (loaded.structuredFingerprintData.tradeIn as { trade_in_vehicle_vin?: string })?.trade_in_vehicle_vin ?? null,
    tradeInAgreedValue: loaded.structuredFingerprintData.tradeIn
      ? Number((loaded.structuredFingerprintData.tradeIn as { trade_in_agreed_value?: string })?.trade_in_agreed_value ?? 0) || null
      : null
  });
  const docFingerprint = loaded.computeFingerprintWithExtras(code, validManualFields);

  const snapshot: Record<string, unknown> = {
    ...variables,
    _operation_fingerprint: opFingerprint,
    _doc_fingerprint: docFingerprint,
    _fingerprint_version: 2,
    _manual_fields: validManualFields,
    _template_version_id: templateVersion.id,
    _template_version_no: templateVersion.version_no ?? null
  };

  const model = documentModelInfo(code, templateVersion);
  const storedLegs = (financingLegs ?? []).map((leg) => ({ ...leg, creditor_kind: leg.creditor_kind as "external" | "dealer" }));
  const invoiceBlock = buildInvoiceBlock({
    total: figures.total,
    downPayment: figures.downPayment,
    tradeIn: figures.tradeIn,
    financedAmount: Number(order.financed_amount ?? 0),
    legs: storedLegs
  });
  const paymentCalendars = buildPaymentCalendars({
    legs: storedLegs,
    charges: (closingCharges ?? []).map((charge) => ({ leg_id: charge.leg_id, mode: charge.mode, interest_on_charge: charge.interest_on_charge, total_amount: Number(charge.total_amount) })),
    orderNo: order.order_no,
    saleDate: order.sale_date ?? santoDomingoDate(new Date(order.created_at)),
    total: figures.total,
    downPayment: figures.downPayment,
    tradeIn: figures.tradeIn
  });

  Object.assign(snapshot, {
    ...(code === "cuadre_operacion"
      ? { total: figures.total, down_payment: figures.downPayment, trade_in: figures.tradeIn, financed: figures.financed }
      : {})
  });

  const requestId = validRequestId(typeof body.requestId === "string" ? body.requestId : null);
  const useStructuredCuadre = code === "cuadre_operacion" && (templateVersion.variables as { renderer?: string })?.renderer === "structured_cuadre";

  let rendered: Uint8Array | null = null;
  try {
    const artifact = await generateSaleDocumentArtifact({
      store,
      dealerId,
      actorId: session.user.id,
      saleOrderId: orderId,
      documentCode: code,
      templateVersionId: templateVersion.id,
      requestId,
      data: snapshot,
      requiredVariables: requiredVars,
      render: async () => {
        let buffer: Buffer;
        if (useStructuredCuadre) {
          const { data: legRows } = await supabase.from("sale_order_financing_legs").select("id, position, creditor_kind, entity_name, principal, annual_rate, term_months").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("position");
          buffer = await renderToBuffer(
            <CuadrePdf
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
              financingLegs={(financingLegs ?? []).map((leg) => ({ label: financingLegLabel(leg), amount: Number(leg.principal) }))}
              closingCharges={(closingCharges ?? []).map((charge) => ({ label: `Gasto de cierre · ${charge.concept}`, amount: Number(charge.total_amount), modeLabel: chargeModeLabel(charge) }))}
              fees={allFees}
              total={figures.total}
              tradeIn={figures.tradeIn}
              invoiceBlock={invoiceBlock}
              paymentCalendars={paymentCalendars}
              model={model}
              notes={order.notes}
              draftLabel={draftLabel}
            />
          );
        } else if (code === "declaracion_responsabilidad_recepcion") {
          buffer = await renderToBuffer(
            <ReceiptPdf
              dealer={dealerView(dealer)}
              orderNo={order.order_no}
              date={fmtDate(order.sale_date)}
              customer={{ fullName: customerName, document: customerDocument, address: order.customers?.address ?? null, phone: order.customers?.phone ?? null }}
              vehicle={vehicleView(order.vehicles)}
              salesperson={order.profiles?.full_name ?? null}
              notes={order.notes}
              model={model}
            />
          );
        } else {
          const interpolated = interpolateTemplateContent(templateMarkdown, variables);
          if (/\{\{\s*[a-zA-Z0-9_]+\s*\}\}/.test(interpolated)) {
            throw new Error("El documento contiene variables sin resolver.");
          }
          buffer = await renderToBuffer(
            <TemplateMarkdownPdf
              dealer={dealerView(dealer)}
              title={label}
              orderNo={order.order_no}
              date={fmtDate(order.sale_date)}
              markdownContent={interpolated}
            />
          );
        }
        rendered = new Uint8Array(buffer);
        return rendered;
      }
    });

    if (!rendered) {
      rendered = await store.downloadArtifact(artifact.file_path);
    }

    const { error: complianceError } = await admin.rpc("record_generated_document_compliance", {
      p_dealer_id: dealerId,
      p_sale_order_id: orderId,
      p_document_code: code,
      p_artifact_id: artifact.id,
      p_requires_signature: effectiveDef.requiresSignature
    });
    if (complianceError) {
      return new Response(`El PDF se generó pero falló el registro de cumplimiento: ${complianceError.message}`, {
        status: 500,
        headers: { "Cache-Control": "private, no-store" }
      });
    }

    return pdfResponse(rendered, order.order_no, customerName, code, label, artifact.id);
  } catch (error) {
    const message = error instanceof Error ? error.message : "No se pudo generar el documento.";
    const status = message.includes("plantilla") || message.includes("variables") || message.includes("vigente") ? 409 : 500;
    return new Response(message, { status, headers: { "Cache-Control": "private, no-store" } });
  }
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

function pdfResponse(bytes: Uint8Array, orderNo: string, customerName: string, code: string, label: string, artifactId: string): Response {
  const filename = documentFileName(customerName, orderNo, label || code);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${filename}"`,
      "Cache-Control": "private, no-store",
      "X-Document-Artifact": artifactId
    }
  });
}
