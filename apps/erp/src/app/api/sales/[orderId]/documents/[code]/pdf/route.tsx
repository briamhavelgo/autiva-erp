import { randomUUID } from "node:crypto";
import { renderToBuffer } from "@react-pdf/renderer";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { CuadrePdf, ReceiptPdf, TemplateMarkdownPdf } from "@/lib/pdf-documents";
import { documentFileName } from "@/lib/document-file-name";
import {
  computeOperationFingerprint,
  findGlobalDocumentDefinition
} from "@/lib/document-process-rules";
import { extractDocxText, extractTemplateVariables } from "@/lib/document-template-studio";
import { fmtDate } from "@/lib/format";
import { canEditModule, canViewModule } from "@/lib/permissions";
import {
  buildSaleDocumentVariables,
  findMissingTemplateVariables,
  interpolateTemplateContent
} from "@/lib/sale-document-data";
import { SALE_DOCUMENT_LABELS } from "@/lib/sale-document-requirements";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";
import { createSupabaseArtifactStore, generateSaleDocumentArtifact } from "@/lib/sale-document-artifacts";

export const runtime = "nodejs";

const LEGACY_REQUIRED: Record<string, string[]> = {
  cuadre_operacion: ["order_no", "customer_name", "vehicle_vin", "sale_price", "currency"],
  declaracion_responsabilidad_recepcion: ["order_no", "customer_name", "vehicle_vin", "currency"]
};

const AUTHORIZED_LENDER_APPROVAL_ROLES = new Set(["owner", "admin", "manager", "finance"]);

function parseExtraOverrides(url: URL): Record<string, string> {
  const extras: Record<string, string> = {};
  for (const [k, v] of url.searchParams.entries()) {
    if (k.startsWith("var_") && v.trim() !== "") {
      extras[k.slice(4)] = v.trim();
    }
  }
  return extras;
}

export async function GET(request: Request, { params }: { params: Promise<{ orderId: string; code: string }> }) {
  const { orderId, code } = await params;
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
  if (!canViewModule(session.profile.role, "sales")) {
    return new Response("No autorizado", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }
  if (code === "carta_aprobacion_prestamo" && !AUTHORIZED_LENDER_APPROVAL_ROLES.has(session.profile.role ?? "")) {
    return new Response("Solo un emisor autorizado de crédito puede generar la carta de aprobación de préstamo.", {
      status: 403,
      headers: { "Cache-Control": "private, no-store" }
    });
  }

  const supabase = await createSupabaseServerClient();
  const dealerId = session.profile.dealer_id!;
  const [{ data: order }, { data: dealer }, { data: feeRows }, { data: tradeIn }, { data: payments }] = await Promise.all([
    supabase
      .from("sale_orders")
      .select(`*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(id, dealer_id, branch_id, stock_no, vin, make, model, year, color, mileage, engine, transmission, status, source, lot_number, co2_g_km, list_price, list_currency, acquired_at, arrived_at, location, description, created_at, updated_at, photos), profiles!sale_orders_salesperson_id_fkey(full_name)`)
      .eq("id", orderId)
      .eq("dealer_id", dealerId)
      .maybeSingle(),
    supabase.from("dealers").select("name, legal_name, rnc, address, phone, email, logo_url").eq("id", dealerId).maybeSingle(),
    supabase.from("sale_order_fees").select("concept, amount, currency, mode").eq("dealer_id", dealerId).eq("sale_order_id", orderId).order("sort_order"),
    supabase.from("sale_trade_ins").select("vehicle_id, owner_id, agreed_value, currency").eq("dealer_id", dealerId).eq("sale_order_id", orderId).maybeSingle(),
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

  const url = new URL(request.url);
  const shouldGenerate = url.searchParams.get("generate") === "1";
  if (!shouldGenerate) {
    const latest = await store.findLatestArtifact(dealerId, orderId, code);
    if (latest) {
      try {
        const bytes = await store.downloadArtifact(latest.file_path);
        return pdfResponse(bytes, order.order_no, order.customers?.full_name ?? "Cliente", code, label, latest.id);
      } catch {
        return new Response("No se pudo recuperar el documento emitido.", { status: 500, headers: { "Cache-Control": "private, no-store" } });
      }
    }
  }

  if (!canEditModule(session.profile.role, "sales")) {
    return new Response("Sin permisos para emitir nuevos documentos.", { status: 403, headers: { "Cache-Control": "private, no-store" } });
  }

  const [tradeInVehicleRes, tradeInOwnerRes] = tradeIn
    ? await Promise.all([
        supabase.from("vehicles").select("make, model, year, vin, color, mileage").eq("id", tradeIn.vehicle_id).eq("dealer_id", dealerId).maybeSingle(),
        supabase.from("customers").select("full_name, address, cedula_enc, rnc_enc").eq("id", tradeIn.owner_id).eq("dealer_id", dealerId).maybeSingle()
      ])
    : [{ data: null }, { data: null }];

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

  const extras = parseExtraOverrides(url);
  const variables = buildSaleDocumentVariables({
    order,
    chargeableFeesTotal: feeGroups.chargeableTotal,
    dealer,
    customer: {
      full_name: customerName,
      document: customerDocument,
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
          vehicleColor: tradeInVehicleRes.data?.color,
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
    extras
  });

  const totalAmount = Number(order.total || Math.round((Number(order.sale_price) + feeGroups.chargeableTotal) * 100) / 100);
  const fingerprint = computeOperationFingerprint({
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

  // Resolve template markdown content when available for full rendering
  let templateMarkdown = "";
  if (templateVersion.file_path && /\.(md|txt|docx)$/i.test(templateVersion.file_path)) {
    try {
      const fileBytes = await store.downloadArtifact(templateVersion.file_path);
      if (/\.docx$/i.test(templateVersion.file_path)) {
        templateMarkdown = extractDocxText(fileBytes);
      } else {
        templateMarkdown = new TextDecoder("utf-8").decode(fileBytes);
      }
    } catch {
      templateMarkdown = "";
    }
  }

  const versionVars = Array.isArray((templateVersion.variables as { required?: unknown })?.required)
    ? ((templateVersion.variables as { required: unknown[] }).required).map(String)
    : [];
  const requiredVars =
    code in LEGACY_REQUIRED
      ? LEGACY_REQUIRED[code]!
      : templateMarkdown
        ? extractTemplateVariables(templateMarkdown)
        : versionVars;

  if (code !== "cuadre_operacion" && code !== "declaracion_responsabilidad_recepcion") {
    const missingVars = findMissingTemplateVariables(requiredVars, variables);
    if (missingVars.length > 0) {
      return new Response(
        `No se puede generar el documento final: faltan datos por completar (${missingVars.join(", ")}).`,
        { status: 409, headers: { "Cache-Control": "private, no-store" } }
      );
    }
  }

  const snapshot: Record<string, unknown> = {
    ...variables,
    _operation_fingerprint: fingerprint,
    _template_version_id: templateVersion.id,
    _template_version_no: templateVersion.version_no ?? null
  };

  let rendered: Uint8Array | null = null;
  try {
    const artifact = await generateSaleDocumentArtifact({
      store,
      dealerId,
      actorId: session.user.id,
      saleOrderId: orderId,
      documentCode: code,
      templateVersionId: templateVersion.id,
      requestId: validRequestId(url.searchParams.get("request_id")),
      data: snapshot,
      requiredVariables: code in LEGACY_REQUIRED ? LEGACY_REQUIRED[code]! : [],
      render: async () => {
        let buffer: Buffer;
        if (code === "cuadre_operacion") {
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
        } else if (code === "declaracion_responsabilidad_recepcion" && !templateMarkdown) {
          buffer = await renderToBuffer(
            <ReceiptPdf
              dealer={dealerView(dealer)}
              orderNo={order.order_no}
              date={fmtDate(order.sale_date)}
              customer={{
                fullName: customerName,
                document: customerDocument,
                address: order.customers?.address ?? null,
                phone: order.customers?.phone ?? null
              }}
              vehicle={vehicleView(order.vehicles)}
              salesperson={order.profiles?.full_name ?? null}
              notes={order.notes}
            />
          );
        } else {
          const interpolated = interpolateTemplateContent(
            templateMarkdown || `# ${label}\n\nCliente: ${customerName}\nOrden: ${order.order_no}\nTotal: ${currency} ${variables.total_amount}`,
            variables
          );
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
    if (!rendered) throw new Error("El documento generado está vacío.");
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
