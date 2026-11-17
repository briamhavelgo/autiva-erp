import { randomUUID } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { CuadrePdf, TemplateMarkdownPdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import {
  computeDocumentFingerprint,
  computeOperationFingerprint,
  findGlobalDocumentDefinition,
  validateManualFieldsInput
} from "@/lib/document-process-rules";
import { extractDocxText, extractTemplateVariables } from "@/lib/document-template-studio";
import { fmtDate } from "@/lib/format";
import { canEditModule, canViewModule } from "@/lib/permissions";
import {
  buildFingerprintDataFromVariables,
  buildSaleDocumentVariables,
  findMissingTemplateVariables,
  formatMissingVariablesGuidance,
  interpolateTemplateContent
} from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";
import { createSupabaseArtifactStore, generateSaleDocumentArtifact } from "@/lib/sale-document-artifacts";

export const runtime = "nodejs";

const AUTHORIZED_LENDER_APPROVAL_ROLES = new Set(["owner", "admin", "manager", "finance"]);

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string; code: string }> }
) {
  const { orderId, code } = await context.params;
  const globalDef = findGlobalDocumentDefinition(code);
  const label = globalDef?.name ?? SALE_DOCUMENT_LABELS[code];
  if (!label) return new Response("Documento no soportado", { status: 404 });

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
  const globalDef = findGlobalDocumentDefinition(code);
  const label = globalDef?.name ?? SALE_DOCUMENT_LABELS[code];
  if (!label) return new Response("Documento no soportado", { status: 404 });

  if (globalDef?.fulfillmentMode === "pending_content") {
    return new Response(`El documento ${label} está pendiente de formato fuente; adjúntalo manualmente al expediente.`, {
      status: 409,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const session = await requireActiveDealer();
  if (!canEditModule(session.profile.role, "sales")) {
    return new Response("Sin permisos para emitir nuevos documentos.", { status: 403, headers: { "Cache-Control": "private, no-store" } });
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
  const dealerId = session.profile.dealer_id!;
  const [{ data: order }, { data: dealer }, { data: feeRows }, { data: tradeIn }, { data: payments }] = await Promise.all([
    supabase
      .from("sale_orders")
      .select("*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(*), profiles!sale_orders_salesperson_id_fkey(full_name)")
      .eq("id", orderId)
      .eq("dealer_id", dealerId)
      .maybeSingle(),
    supabase
      .from("dealers")
      .select("name, legal_name, legal_representative, rnc, address, phone, email, logo_url, default_warranty_days, default_warranty_months, default_warranty_mileage, default_warranty_coverage")
      .eq("id", dealerId)
      .maybeSingle(),
    supabase.from("sale_order_fees").select("concept, amount, currency, mode").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("sort_order"),
    supabase.from("sale_trade_ins").select("vehicle_id, owner_id, agreed_value, currency, settlement_mode, has_pending_loan, pending_loan_amount").eq("dealer_id", dealerId).eq("sale_order_id", orderId).maybeSingle(),
    supabase.from("payments").select("amount, currency, method, date, record_status").eq("dealer_id", dealerId).eq("sale_order_id", orderId).eq("record_status", "active")
  ]);
  if (!order || !dealer) return new Response("Orden no encontrada", { status: 404 });

  const admin = createSupabaseAdminClient();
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

  const [creditorRes, tradeInVehicleRes, tradeInOwnerRes] = await Promise.all([
    order.financing_institution_id
      ? supabase.from("dealer_financial_entities").select("name, rnc").eq("id", order.financing_institution_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null }),
    tradeIn
      ? supabase.from("vehicles").select("make, model, year, vin, color, mileage, plate, vehicle_type").eq("id", tradeIn.vehicle_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null }),
    tradeIn
      ? supabase.from("customers").select("full_name, address, cedula_enc, rnc_enc").eq("id", tradeIn.owner_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null })
  ]);

  const customerName = order.customers?.full_name ?? "Cliente";
  const currency = order.sale_currency;
  const customerDocument = readableDocument(order.customers);
  const feeGroups = groupSaleOrderFees(feeRows ?? []);
  const allFees = [...feeGroups.chargeable, ...feeGroups.nonChargeable, ...feeGroups.legacyPending].map((fee) => ({
    label: feeLabel(fee.concept),
    amount: new Intl.NumberFormat("es-DO", { style: "currency", currency: fee.currency === "USD" ? "USD" : "DOP" }).format(fee.amount),
    modeLabel: fee.modeLabel
  }));

  const paymentsSummary = (payments ?? [])
    .map((p) => `${p.date}: ${p.currency} ${Number(p.amount).toLocaleString("es-DO")} (${p.method})`)
    .join("; ");

  const variables = buildSaleDocumentVariables({
    order: {
      ...order,
      operation_context: (order.operation_context ?? {}) as Record<string, unknown>
    },
    chargeableFeesTotal: feeGroups.chargeableTotal,
    dealer,
    creditor: creditorRes.data,
    customer: {
      full_name: customerName,
      document: customerDocument,
      nationality: order.customers?.nationality,
      civil_status: order.customers?.civil_status,
      address: order.customers?.address,
      phone: order.customers?.phone,
      email: order.customers?.email
    },
    vehicle: order.vehicles,
    salespersonName: order.profiles?.full_name ?? null,
    tradeIn: tradeIn
      ? {
          vehicleMake: tradeInVehicleRes.data?.make,
          vehicleModel: tradeInVehicleRes.data?.model,
          vehicleYear: tradeInVehicleRes.data?.year,
          vehicleVin: tradeInVehicleRes.data?.vin,
          vehiclePlate: tradeInVehicleRes.data?.plate,
          vehicleColor: tradeInVehicleRes.data?.color,
          vehicleType: tradeInVehicleRes.data?.vehicle_type,
          vehicleMileage: tradeInVehicleRes.data?.mileage,
          ownerName: tradeInOwnerRes.data?.full_name,
          ownerDocument: readableDocument(tradeInOwnerRes.data ?? null),
          ownerAddress: tradeInOwnerRes.data?.address,
          agreedValue: Number(tradeIn.agreed_value),
          currency: tradeIn.currency
        }
      : null,
    paymentsSummary,
    feesSummary: allFees.map((f) => `${f.label}: ${f.amount}`).join(", "),
    extras: validManualFields
  });

  const requiredVars = extractTemplateVariables(templateMarkdown);
  const missingVars = findMissingTemplateVariables(requiredVars, variables);
  if (missingVars.length > 0) {
    const guided = formatMissingVariablesGuidance(missingVars);
    return new Response(
      `No se puede emitir el documento final. Faltan datos obligatorios: ${guided.join("; ")}.`,
      { status: 409, headers: { "Cache-Control": "private, no-store" } }
    );
  }

  const totalAmount = Number(order.total || Math.round((Number(order.sale_price) + feeGroups.chargeableTotal) * 100) / 100);
  const opFingerprint = computeOperationFingerprint({
    customerId: order.customer_id ?? "",
    vehicleId: order.vehicle_id,
    salePrice: Number(order.sale_price),
    downPayment: Number(order.down_payment),
    financedAmount: Number(order.financed_amount),
    dealerFinancedAmount: Number(order.dealer_financed_amount ?? 0),
    chargeableFeesTotal: feeGroups.chargeableTotal,
    totalAmount,
    saleCurrency: currency,
    saleType: order.sale_type,
    tradeInVehicleId: tradeIn?.vehicle_id ?? null,
    tradeInAgreedValue: tradeIn ? Number(tradeIn.agreed_value) : null
  });
  const docFingerprint = computeDocumentFingerprint(code, buildFingerprintDataFromVariables(variables, validManualFields));

  const snapshot: Record<string, unknown> = {
    ...variables,
    _operation_fingerprint: opFingerprint,
    _doc_fingerprint: docFingerprint,
    _manual_fields: validManualFields,
    _template_version_id: templateVersion.id,
    _template_version_no: templateVersion.version_no ?? null
  };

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
              fees={allFees}
              total={totalAmount}
              notes={order.notes}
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

    const nextComplianceStatus = globalDef?.requiresSignature ? "pending_signature" : "generated";
    await admin.from("sale_document_compliance").upsert(
      {
        dealer_id: dealerId,
        sale_order_id: orderId,
        document_code: code,
        status: nextComplianceStatus,
        latest_artifact_id: artifact.id,
        is_stale: false,
        stale_reason: null,
        updated_at: new Date().toISOString()
      },
      { onConflict: "dealer_id,sale_order_id,document_code" }
    );

    return pdfResponse(rendered, order.order_no, customerName, code, label, artifact.id);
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
