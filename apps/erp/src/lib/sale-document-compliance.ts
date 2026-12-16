import { decryptPii } from "@autiva/database";
import type { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import {
  EXTERNAL_EVIDENCES_CATALOG,
  computeDocumentFingerprint,
  mergeCatalogRulesWithDatabase,
  type DocumentStage,
  type DocumentFingerprintData,
  type GlobalDocumentDefinition,
  type PersistedDbTemplateRule,
  type SaleOperationContext
} from "./document-process-rules";
import { SALE_DOCUMENT_TRADE_IN_GATE_CODES } from "./sale-document-requirements";
import {
  buildFingerprintDataFromVariables,
  buildSaleDocumentVariables,
  buildStructuredFingerprintData,
  extractSavedManualFields,
  isArtifactSnapshotStaleWithManualFields
} from "./sale-document-data";
import { groupSaleOrderFees } from "./sale-fee-presentation";
import { loadKycFormInput } from "./kyc-form-data";

type AdminClient = ReturnType<typeof createSupabaseAdminClient>;

export { extractSavedManualFields, isArtifactSnapshotStaleWithManualFields };

export function resolveApplicableTradeInRequirements(
  templates: PersistedDbTemplateRule[],
  context: SaleOperationContext
): Array<{ code: string; stage: Exclude<DocumentStage, "post_delivery"> }> {
  if (context.paymentMode !== "bank" || context.process !== "sale" || context.tradeInMode === "none") return [];

  const templatesByCode = new Map<string, { dealer?: PersistedDbTemplateRule; global?: PersistedDbTemplateRule }>();
  for (const template of templates) {
    const pair = templatesByCode.get(template.code) ?? {};
    if (template.scope === "dealer") pair.dealer = template;
    else if (template.scope === "global") pair.global = template;
    templatesByCode.set(template.code, pair);
  }

  const effective = new Map<string, PersistedDbTemplateRule>();
  for (const [code, { dealer, global }] of templatesByCode) {
    const dealerDisabled = (dealer?.rules as Record<string, unknown> | undefined)?.disabled === true;
    const selected = dealer && (dealer.status === "active" || dealerDisabled)
      ? dealer
      : global?.status === "active"
        ? global
        : dealer ?? global;
    if (selected) effective.set(code, selected);
  }

  const definitions = new Map(mergeCatalogRulesWithDatabase(templates).map((definition) => [definition.code, definition]));
  return SALE_DOCUMENT_TRADE_IN_GATE_CODES.flatMap((code) => {
    const template = effective.get(code);
    const stage = template?.rules?.stage;
    const definition = definitions.get(code);
    if (
      template?.status !== "active"
      || (template.rules as Record<string, unknown> | null)?.disabled === true
      || !["before_confirm", "before_invoice", "before_delivery"].includes(String(stage))
      || !definition?.applies(context)
    ) return [];
    return [{ code, stage: stage as Exclude<DocumentStage, "post_delivery"> }];
  });
}

export async function resolveEffectiveDocumentCatalog(
  admin: AdminClient,
  dealerId: string
): Promise<GlobalDocumentDefinition[]> {
  const { data, error } = await admin
    .from("document_templates")
    .select("code, name, scope, status, family, process_code, fulfillment_mode, rules")
    .or(`and(scope.eq.global,dealer_id.is.null),dealer_id.eq.${dealerId}`);

  if (error || !data) {
    return mergeCatalogRulesWithDatabase([]);
  }

  return mergeCatalogRulesWithDatabase(
    data.map((t) => ({
      code: t.code,
      name: t.name,
      scope: t.scope,
      status: t.status,
      family: t.family,
      process_code: t.process_code,
      fulfillment_mode: t.fulfillment_mode,
      rules: (t.rules ?? {}) as Record<string, unknown>
    })) satisfies PersistedDbTemplateRule[]
  );
}

export async function resolveEffectiveDocumentDefinition(
  admin: AdminClient,
  dealerId: string,
  code: string
): Promise<GlobalDocumentDefinition | null> {
  const catalog = await resolveEffectiveDocumentCatalog(admin, dealerId);
  const found = catalog.find((d) => d.code === code);
  if (found) return found;

  const ev = EXTERNAL_EVIDENCES_CATALOG.find((e) => e.code === code);
  if (!ev) return null;
  return {
    code: ev.code,
    name: ev.name,
    family: "formularios",
    parentCode: null,
    variantCode: null,
    processCode: ev.processCode,
    stage: ev.stage,
    fulfillmentMode: "external_evidence",
    requiresGeneration: false,
    requiresSignature: false,
    requiresExternalEvidence: true,
    requiredSigners: [ev.responsible],
    defaultModality: "general",
    fileName: null,
    applies: ev.applies
  };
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

function feeLabel(concept: string): string {
  return { placa: "Primera Placa", marbete: "Marbete", co2: "Emisiones CO2" }[concept] ?? concept;
}

export interface LoadedSaleDocumentOrderData {
  order: Record<string, unknown> & {
    id: string;
    order_no: string;
    status: string;
    created_at: string;
    customer_id: string | null;
    vehicle_id: string | null;
    sale_date: string | null;
    delivery_date: string | null;
    sale_currency: string;
    sale_type: string;
    sale_price: number;
    down_payment: number;
    financed_amount: number;
    dealer_financed_amount: number | null;
    total: number;
    interest_rate: number | null;
    term_months: number | null;
    dealer_interest_rate: number | null;
    dealer_term_months: number | null;
    financing_institution: string | null;
    financing_institution_id: string | null;
    notes: string | null;
    operation_context: Record<string, unknown> | null;
    customers: {
      full_name: string;
      cedula_enc: string | null;
      rnc_enc: string | null;
      nationality: string | null;
      civil_status: string | null;
      address: string | null;
      phone: string | null;
      email: string | null;
    } | null;
    vehicles: {
      make: string;
      model: string;
      year: number | null;
      vin: string;
      stock_no: string;
      color: string | null;
      mileage: number;
      plate: string | null;
      vehicle_type: string | null;
      source: string;
    } | null;
    profiles: { full_name: string | null } | null;
  };
  dealer: {
    name: string;
    legal_name: string | null;
    legal_representative: string | null;
    rnc: string | null;
    address: string | null;
    phone: string | null;
    email: string | null;
    logo_url: string | null;
    default_warranty_days: number | null;
    default_warranty_months: number | null;
    default_warranty_mileage: number | null;
    default_warranty_coverage: string | null;
  };
  allFees: Array<{ label: string; amount: string; modeLabel: string }>;
  chargeableFeesTotal: number;
  activePaymentsCount: number;
  variables: Record<string, string>;
  structuredFingerprintData: DocumentFingerprintData;
  buildVariablesWithExtras: (extras?: Record<string, string>) => Record<string, string>;
  computeFingerprintWithExtras: (docCode: string, extras?: Record<string, string>) => string;
}

export async function loadSaleDocumentOrderData(
  admin: AdminClient,
  dealerId: string,
  orderId: string
): Promise<LoadedSaleDocumentOrderData | null> {
  const [{ data: order }, { data: dealer }, { data: feeRows }, { data: tradeIn }, { data: directPayments }, { data: receivables }] =
    await Promise.all([
      admin
        .from("sale_orders")
        .select(
          "*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(*), profiles!sale_orders_salesperson_id_fkey(full_name)"
        )
        .eq("id", orderId)
        .eq("dealer_id", dealerId)
        .maybeSingle(),
      admin
        .from("dealers")
        .select(
          "name, legal_name, legal_representative, rnc, address, phone, email, logo_url, default_warranty_days, default_warranty_months, default_warranty_mileage, default_warranty_coverage"
        )
        .eq("id", dealerId)
        .maybeSingle(),
      admin
        .from("sale_order_fees")
        .select("concept, amount, base_amount, currency, mode")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", orderId)
        .order("sort_order"),
      admin
        .from("sale_trade_ins")
        .select("vehicle_id, owner_id, agreed_value, currency, settlement_mode, has_pending_loan, pending_loan_amount")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", orderId)
        .maybeSingle(),
      admin
        .from("payments")
        .select("id, amount, currency, method, date, note, record_status")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", orderId),
      admin
        .from("receivables")
        .select("id")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", orderId)
    ]);

  if (!order || !dealer) return null;

  const receivableIds = (receivables ?? []).map((r) => r.id);
  const { data: receivablePayments } =
    receivableIds.length > 0
      ? await admin
          .from("payments")
          .select("id, amount, currency, method, date, note, record_status")
          .eq("dealer_id", dealerId)
          .in("receivable_id", receivableIds)
      : { data: [] };

  const paymentMap = new Map<
    string,
    { id: string; amount: number; currency: string; method: string; date: string; note: string | null; record_status: string }
  >();
  for (const p of [...(directPayments ?? []), ...(receivablePayments ?? [])]) {
    paymentMap.set(p.id, {
      id: p.id,
      amount: Number(p.amount),
      currency: p.currency,
      method: p.method,
      date: p.date,
      note: p.note,
      record_status: p.record_status
    });
  }
  const allPayments = Array.from(paymentMap.values());
  const activePayments = allPayments
    .filter((p) => p.record_status === "active")
    .sort((a, b) => `${a.date}|${a.id}`.localeCompare(`${b.date}|${b.id}`));

  const [creditorRes, tradeInVehicleRes, tradeInOwnerRes, deliveryRes] = await Promise.all([
    order.financing_institution_id
      ? admin.from("dealer_financial_entities").select("name, rnc").eq("id", order.financing_institution_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null }),
    tradeIn
      ? admin.from("vehicles").select("make, model, year, vin, color, mileage, plate, vehicle_type").eq("id", tradeIn.vehicle_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null }),
    tradeIn
      ? admin.from("customers").select("full_name, address, cedula_enc, rnc_enc").eq("id", tradeIn.owner_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null }),
    admin
      .from("sale_deliveries")
      .select("delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered, pending_commitments")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", orderId)
      .maybeSingle()
  ]);

  const feeGroups = groupSaleOrderFees(feeRows ?? []);
  const allFees = [...feeGroups.chargeable, ...feeGroups.nonChargeable, ...feeGroups.legacyPending].map((fee) => ({
    label: feeLabel(fee.concept),
    amount: new Intl.NumberFormat("es-DO", { style: "currency", currency: fee.currency === "USD" ? "USD" : "DOP" }).format(fee.amount),
    modeLabel: fee.modeLabel
  }));
  const feesSummary = allFees.map((f) => `${f.label}: ${f.amount}`).join(", ");
  const paymentsSummary = activePayments
    .map((p) => `${p.date}: ${p.currency} ${Number(p.amount).toLocaleString("es-DO")} (${p.method})`)
    .join("; ");

  const customerName = order.customers?.full_name ?? "Cliente";
  const customerDocument = readableDocument(order.customers);
  const tradeInData = tradeIn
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
        currency: tradeIn.currency,
        settlementMode: tradeIn.settlement_mode,
        hasPendingLoan: Boolean(tradeIn.has_pending_loan),
        pendingLoanAmount: Number(tradeIn.pending_loan_amount ?? 0)
      }
    : null;

  const baseVarsInput = {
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
    tradeIn: tradeInData,
    delivery: deliveryRes.data,
    kyc: order.customers ? await loadKycFormInput(admin, dealerId, order.customers) : null,
    paymentsSummary,
    feesSummary
  };

  const variables = buildSaleDocumentVariables(baseVarsInput);
  const structuredFingerprintData = buildStructuredFingerprintData({
    order: {
      ...order,
      operation_context: (order.operation_context ?? {}) as Record<string, unknown>
    },
    chargeableFeesTotal: feeGroups.chargeableTotal,
    fees: (feeRows ?? []).map((f) => ({
      concept: f.concept,
      mode: f.mode,
      currency: f.currency,
      amount: Number(f.amount)
    })),
    payments: allPayments,
    dealer,
    creditor: creditorRes.data,
    customer: {
      full_name: customerName,
      document: customerDocument,
      nationality: order.customers?.nationality,
      civil_status: order.customers?.civil_status,
      address: order.customers?.address
    },
    vehicle: order.vehicles,
    tradeIn: tradeInData
  });

  return {
    order: order as LoadedSaleDocumentOrderData["order"],
    dealer,
    allFees,
    chargeableFeesTotal: feeGroups.chargeableTotal,
    activePaymentsCount: activePayments.length,
    variables,
    structuredFingerprintData,
    buildVariablesWithExtras: (extras?: Record<string, string>) =>
      buildSaleDocumentVariables({ ...baseVarsInput, extras }),
    computeFingerprintWithExtras: (docCode: string, extras?: Record<string, string>) =>
      computeDocumentFingerprint(docCode, {
        ...structuredFingerprintData,
        manualExtras: extras ?? {}
      })
  };
}

export async function syncOrderDocumentStaleness(
  admin: AdminClient,
  orderId: string,
  dealerId: string
): Promise<{ staleCodes: string[] }> {
  const { data: complianceRows } = await admin
    .from("sale_document_compliance")
    .select("id, document_code, status, latest_artifact_id, signed_document_id, is_stale")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId);

  if (!complianceRows || complianceRows.length === 0) {
    return { staleCodes: [] };
  }

  const loaded = await loadSaleDocumentOrderData(admin, dealerId, orderId);
  if (!loaded) return { staleCodes: [] };

  const { data: artifacts } = await admin
    .from("sale_document_artifacts")
    .select("id, document_code, snapshot")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId)
    .order("version_no", { ascending: false });

  const artifactById = new Map((artifacts ?? []).map((a) => [a.id, a]));
  const staleIds: string[] = [];
  const staleCodes: string[] = [];

  for (const row of complianceRows) {
    if (!row.latest_artifact_id) continue;
    const artifact = artifactById.get(row.latest_artifact_id);
    if (!artifact) continue;
    const stale = isArtifactSnapshotStaleWithManualFields(
      row.document_code,
      (artifact.snapshot ?? {}) as Record<string, unknown>,
      loaded.variables,
      loaded.structuredFingerprintData
    );
    if (stale) {
      staleCodes.push(row.document_code);
      if (!row.is_stale || row.status !== "outdated") {
        staleIds.push(row.id);
      }
    }
  }

  if (staleIds.length > 0) {
    const { error } = await admin
      .from("sale_document_compliance")
      .update({
        status: "outdated",
        is_stale: true,
        stale_reason: "Datos relevantes de la operación modificados tras la emisión",
        updated_at: new Date().toISOString()
      })
      .in("id", staleIds)
      .eq("dealer_id", dealerId);
    if (error) {
      throw new Error(`No se pudo sincronizar la vigencia documental: ${error.message}`);
    }
  }

  return { staleCodes };
}

export function buildLegacyFingerprintFromVariables(
  variables: Record<string, string>,
  extras?: Record<string, string>
) {
  return buildFingerprintDataFromVariables(variables, extras);
}
