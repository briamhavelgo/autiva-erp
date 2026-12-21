"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { createSupabaseServerClient, decryptPii, encryptPii, type Currency, type Json } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { logAudit } from "@autiva/auth";
import { withPermission } from "@/lib/server-action";
import { revalidateVehicle } from "@/lib/vehicle-revalidation";
import { calcularFacturaDgii } from "@/lib/dgii-tax";
import { splitSaleFinancing, buildFinancingPortion, buildAmortizationSchedule, financingInstitutionForPortion } from "@/lib/sale-financing";
import { addMonthsKeepingDay, attachClosingCharges, buildFinancingLegs, buildLegReceivablePayload, parseExtraFinancingLegs } from "@/lib/financing-legs";
import { parseClosingCharges } from "@/lib/closing-charges";
import { parseSaleTradeInForm, tradeInErrorMessage } from "@/lib/sale-trade-in";
import { transmitEcfInvoice } from "@/lib/ecf-transmission";
import { verifyCustomerDocuments } from "@/lib/document-verification";
import { missingIssuerFields } from "@/lib/fiscal-document";
import { validateDocument } from "@/lib/document-validation";
import { validateFiscalInvoice } from "@/lib/fiscal-accounting-validation";
import { evaluateTraditionalNcfEmission } from "@/lib/ecf-lifecycle";
import { quoteListPrice } from "@/lib/consignment-sale-price";
import { buildConsignmentCommissionLine } from "@/lib/consignment-invoice";
import { salePriceFromListPrice, validateLeadQuoteHandoff, vehiclePriceBreakdown } from "@/lib/lead-quote-handoff";
import { logEvent } from "@/lib/logger";
import { saleDeliverySchema } from "@/lib/sale-delivery";
import { isSellableVehicleStatus } from "@/lib/vehicle-sale-status";
import { resolveSaleFeeChargeMode, resolveSaleFeeOrigin, type SaleFeeOriginClass } from "@/lib/sale-fee-policy-draft";
import { syncOrderDocumentStaleness } from "@/lib/sale-document-compliance";
import { activeDocumentStage } from "@/lib/sale-document-stage-view";
import { EXCHANGE_RATE_META_MISSING_MESSAGE, exchangeRateMetaIncomplete, isExchangeRateSource, isIsoDate, validateOrderExchangeRateMeta } from "@/lib/exchange-rate-meta";

export interface ActionResult {
  error?: string;
  success?: string;
}

type SaleDocumentStage = "before_confirm" | "before_invoice" | "before_delivery";

async function saleDocumentValidationError(orderId: string, dealerId: string, stage: SaleDocumentStage): Promise<string | null> {
  const admin = createSupabaseAdminClient();
  if (typeof admin.from === "function") {
    try {
      await syncOrderDocumentStaleness(admin, orderId, dealerId);
    } catch (err) {
      return err instanceof Error ? err.message : "No se pudo verificar la vigencia documental.";
    }
  }
  const { data, error } = await admin.rpc("validate_sale_order_documents", {
    p_order_id: orderId,
    p_dealer_id: dealerId,
    p_stage: stage
  });
  if (error) return "No se pudo validar el expediente documental. Intenta de nuevo o contacta a soporte.";
  const result = data as { allowed?: unknown; message?: unknown } | null;
  if (result?.allowed === true) return null;
  return typeof result?.message === "string" && result.message
    ? result.message
    : "No hay una política documental activa para esta etapa.";
}

function toNull<T>(v: T | undefined): T | null {
  return v === undefined || v === "" ? null : v;
}

function santoDomingoDate(): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "America/Santo_Domingo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export async function getCustomerDocAction(customerId: string): Promise<{ doc: string; is_company: boolean; verified: boolean } | null> {
  const supabase = await createSupabaseServerClient();
  const { data: c } = await supabase
    .from("customers")
    .select("is_company, cedula_enc, rnc_enc, cedula_verified, rnc_verified")
    .eq("id", customerId)
    .maybeSingle();
  if (!c) return null;
  try {
    if (c.is_company && c.rnc_enc) return { doc: decryptPii(c.rnc_enc), is_company: true, verified: c.rnc_verified };
    if (!c.is_company && c.cedula_enc) return { doc: decryptPii(c.cedula_enc), is_company: false, verified: c.cedula_verified };
  } catch {}
  return null;
}

const orderSchema = z.object({
  customer_id: z.string().min(1, "Cliente requerido"),
  vehicle_id: z.string().min(1, "Vehículo requerido"),
  lead_id: z.uuid().optional(),
  quote_id: z.uuid().optional(),
  sale_price: z.coerce.number().min(0, "Precio de venta inválido"),
  list_price: z.coerce.number().min(0).optional(),
  sale_currency: z.enum(["DOP", "USD"]).default("DOP"),
  down_payment: z.coerce.number().min(0).default(0),
  initial_payment_method: z.enum(["cash", "transfer", "card", "check"]).or(z.literal("")).optional(),
  initial_payment_source_id: z.string().uuid().or(z.literal("")).optional(),
  financed_amount: z.coerce.number().min(0).default(0),
  dealer_financed_amount: z.coerce.number().min(0).default(0),
  dealer_term_months: z.coerce.number().int().min(0).default(0),
  dealer_interest_rate: z.coerce.number().min(0).default(0),
  term_months: z.coerce.number().int().min(0).default(0),
  interest_rate: z.coerce.number().min(0).default(0),
  tasa_cambio: z.coerce.number().min(0).optional(),
  tasa_cambio_fecha: z.string().trim().optional(),
  tasa_cambio_fuente: z.string().trim().optional(),
  financing_institution: z.string().trim().max(80).optional(),
  financing_institution_id: z.string().optional(),
  extra_financing_legs: z.string().optional(),
  closing_charges: z.string().optional(),
  origin_bank_id: z.string().optional(),
  salesperson_id: z.string().optional(),
  sale_date: z.string().optional(),
  sale_type: z.enum(["cash", "financed"]).default("financed"),
  due_date: z.string().optional(),
  payment_method: z.string().trim().min(2).optional(),
  bank_origin_destination: z.string().trim().max(80).optional(),
  notes: z.string().trim().optional(),
  ncf_type: z.enum(["B01", "B02"]).optional(),
  customer_doc: z.string().optional(),
  save_doc_to_customer: z.coerce.boolean().optional()
});

const SALE_FEE_ORIGIN_CLASSES = ["imported", "local", "dealer_purchase", "excluded"] as const satisfies readonly SaleFeeOriginClass[];

function isSaleFeeOriginClass(value: unknown): value is SaleFeeOriginClass {
  return typeof value === "string" && SALE_FEE_ORIGIN_CLASSES.includes(value as SaleFeeOriginClass);
}

function decimalCents(value: unknown): bigint | null {
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
  const whole = match?.[1];
  const fraction = match?.[2] ?? "";
  return whole === undefined
    ? null
    : BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}

async function validateDealerPurchaseEvidence(
  admin: ReturnType<typeof createSupabaseAdminClient>,
  dealerId: string,
  vehicle: { id: string; purchase_price: number | null; purchase_currency: string | null }
): Promise<string | null> {
  const purchasePrice = decimalCents(vehicle.purchase_price);
  if (purchasePrice === null || purchasePrice <= 0n || !vehicle.purchase_currency) {
    return "La compra a dealer requiere un precio de adquisición pactado.";
  }

  const { data: items, error: itemsError } = await admin
    .from("purchase_order_items")
    .select("amount, itbis, currency, purchase_order_id")
    .eq("dealer_id", dealerId)
    .eq("vehicle_id", vehicle.id);
  if (itemsError) return "No se pudo verificar la partida de compra del vehículo.";
  if (!items || items.length !== 1 || !items[0]) return "La compra a dealer requiere una única partida vinculada al vehículo.";

  const item = items[0];
  const amount = decimalCents(item.amount);
  const itbis = decimalCents(item.itbis ?? 0);
  if (
    amount === null
    || itbis === null
    || amount + itbis !== purchasePrice
    || item.currency !== vehicle.purchase_currency
  ) {
    return "La partida de compra debe coincidir exactamente con el precio y moneda de adquisición.";
  }

  const { data: order, error: orderError } = await admin
    .from("purchase_orders")
    .select("id, currency, dealer_invoice_no")
    .eq("id", item.purchase_order_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (orderError || !order || order.currency !== vehicle.purchase_currency) {
    return "La orden de compra debe coincidir con la moneda de adquisición del vehículo.";
  }

  const [{ data: supportDocuments, error: supportError }, { data: supplierDocuments, error: supplierError }] = await Promise.all([
    admin.from("purchase_order_support_documents")
      .select("status, source_file_path")
      .eq("dealer_id", dealerId)
      .eq("purchase_order_id", order.id)
      .eq("status", "active"),
    admin.from("supplier_tax_documents")
      .select("ncf, record_status, source_file_path")
      .eq("dealer_id", dealerId)
      .eq("purchase_order_id", order.id)
      .eq("record_status", "active")
  ]);
  if (supportError || supplierError) return "No se pudo verificar el soporte activo de compra a dealer.";

  const hasPurchaseSupport = (supportDocuments ?? []).some(
    (document) => document.status === "active" && Boolean(document.source_file_path)
  );
  const hasMatchingTaxDocument = Boolean(order.dealer_invoice_no) && (supplierDocuments ?? []).some(
    (document) => document.record_status === "active"
      && document.ncf === order.dealer_invoice_no
      && Boolean(document.source_file_path)
  );
  return hasPurchaseSupport || hasMatchingTaxDocument
    ? null
    : "La compra a dealer requiere soporte activo vinculado a la misma orden.";
}

async function nextOrderNo(supabase: Awaited<ReturnType<typeof createSupabaseServerClient>>, dealerId: string): Promise<string> {
  for (let i = 0; i < 5; i++) {
    const { count } = await supabase.from("sale_orders").select("*", { count: "exact", head: true }).eq("dealer_id", dealerId);
    const no = `OV-${String((count ?? 0) + 1).padStart(5, "0")}`;
    const { data: existing } = await supabase.from("sale_orders").select("id").eq("order_no", no).maybeSingle();
    if (!existing) return no;
  }
  return `OV-${Date.now().toString().slice(-6)}`;
}

export const createSaleOrderAction = withPermission("sales.create", async (formData: FormData, dealerId: string, userId: string) => {
  const parsed = orderSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };

  const d = parsed.data;
  const admin = createSupabaseAdminClient();
  const { data: activePolicy, error: policyError } = await admin
    .from("dealer_sale_fee_policy_versions")
    .select("id, rules")
    .eq("dealer_id", dealerId)
    .eq("status", "active")
    .maybeSingle();
  if (policyError) return { error: "No se pudo consultar la política activa de cargos." };
  const supabase = await createSupabaseServerClient();

  // Validar que el vehículo siga disponible.
  const { data: vehicle } = await admin
    .from("vehicles")
    .select("id, dealer_id, status, source, cif_usd, cif_exchange_rate, co2_g_km, year, placa_amount, placa_currency, marbete_amount, co2_amount, co2_currency, list_price, list_currency, updated_at, purchase_price, purchase_currency")
    .eq("id", d.vehicle_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo no encontrado" };
  if (!isSellableVehicleStatus(vehicle.status)) {
    return { error: "El vehículo no está disponible para venta" };
  }

  let policyOrigin: SaleFeeOriginClass | null = null;
  if (activePolicy) {
    const policyRules = activePolicy.rules as {
      schema_version?: unknown;
      origin_rules?: unknown;
      rules?: { additional?: { currently_blocked?: unknown } };
    };
    if (
      policyRules?.schema_version !== 2
      || !policyRules.origin_rules
      || typeof policyRules.origin_rules !== "object"
      || Array.isArray(policyRules.origin_rules)
      || policyRules.rules?.additional?.currently_blocked !== true
    ) {
      return { error: "La política activa no contiene reglas v2 válidas; no se puede crear la venta." };
    }
    const originRules = policyRules.origin_rules as Record<string, SaleFeeOriginClass | null>;
    const submittedOrigin = originRules[vehicle.source];
    if (!isSaleFeeOriginClass(submittedOrigin)) {
      return { error: "El origen del vehículo no está clasificado en la política activa." };
    }
    policyOrigin = resolveSaleFeeOrigin(vehicle.source, { origin_rules: originRules });
    if (policyOrigin === "excluded") {
      return { error: "El origen del vehículo está excluido de la venta bajo la política activa." };
    }
    if (!policyOrigin) return { error: "El origen del vehículo no está clasificado en la política activa." };
    if (!Number.isFinite(d.list_price) || (d.list_price ?? 0) <= 0) {
      return { error: "Indica el precio de lista pactado para esta venta." };
    }
    if (policyOrigin === "dealer_purchase") {
      const purchaseError = await validateDealerPurchaseEvidence(admin, dealerId, vehicle);
      if (purchaseError) return { error: purchaseError };
    }
  }

  let acceptedQuotePrice: number | null = null;
  if (d.lead_id || d.quote_id) {
    if (!d.lead_id || !d.quote_id) return { error: "El enlace del prospecto y la cotización está incompleto." };
    const [{ data: lead, error: leadError }, { data: quote, error: quoteError }] = await Promise.all([
      supabase.from("leads").select("id, dealer_id, archived_at").eq("id", d.lead_id).maybeSingle(),
      supabase.from("lead_vehicle_quotes").select("id, dealer_id, lead_id, vehicle_id, price, currency, valid_until, status").eq("id", d.quote_id).eq("lead_id", d.lead_id).maybeSingle()
    ]);
    if (leadError || quoteError) return { error: "No se pudo verificar el prospecto y su cotización." };
    // En una unidad consignada el precio vigente es el pactado con el propietario.
    const consignment = vehicle.status === "consigned"
      ? (await createSupabaseAdminClient()
        .from("consignments")
        .select("list_price, agreed_currency")
        .eq("dealer_id", dealerId)
        .eq("vehicle_id", vehicle.id)
        .eq("status", "in")
        .maybeSingle()).data
      : null;
    const priced = quoteListPrice(vehicle, consignment);
    const validation = validateLeadQuoteHandoff({
      dealerId,
      leadId: d.lead_id,
      quoteId: d.quote_id,
      today: santoDomingoDate(),
      lead,
      quote,
      submitted: { vehicleId: d.vehicle_id, listPrice: d.list_price, currency: d.sale_currency },
      vehicle: {
        id: vehicle.id,
        dealer_id: vehicle.dealer_id,
        status: priced.status,
        list_price: priced.list_price,
        list_currency: priced.list_currency
      }
    });
    if (!validation.ok) return { error: validation.error };
    acceptedQuotePrice = validation.listPrice;
  }

  // Tasas DGII (fuente de verdad en el servidor).
  // Las tasas de importados se cobran como líneas exentas sumadas al vehículo (el total es el precio de lista);
  // las de compra a dealer ya están incluidas en el precio pactado y las locales no generan cargos automáticos.
  const feeChargeMode = activePolicy
    ? resolveSaleFeeChargeMode(vehicle.source, policyOrigin)
    : vehicle.status === "consigned"
      ? "none"
      : resolveSaleFeeChargeMode(vehicle.source, null);
  const isDealerPurchase = feeChargeMode === "included";
  const hasCif = policyOrigin === "local" ? false : Boolean(vehicle.cif_usd);
  const tasaCambio = d.tasa_cambio || (vehicle.cif_exchange_rate ?? 0);
  const tradeInParsed = parseSaleTradeInForm(formData, {
    saleCurrency: d.sale_currency as "DOP" | "USD",
    customerId: d.customer_id,
    soldVehicleId: d.vehicle_id,
    exchangeRate: tasaCambio > 0 ? tasaCambio : null,
    today: santoDomingoDate()
  });
  if (!tradeInParsed.ok) return { error: tradeInParsed.error };
  const tradeIn = tradeInParsed.tradeIn;
  const tradeInAmount = tradeIn ? tradeIn.applied_amount : 0;
  const hasCrossCurrencyTradeIn = Boolean(tradeIn && tradeIn.currency !== d.sale_currency);

  const storedCurrencyMismatch = isDealerPurchase
    && [vehicle.placa_currency || "DOP", "DOP", vehicle.co2_currency || "DOP"].some((currency) => currency !== d.sale_currency);
  if ((d.sale_currency === "USD" || hasCif || storedCurrencyMismatch) && tasaCambio <= 0) {
    return { error: "Tasa de cambio requerida para esta venta" };
  }
  const exchangeRateMeta = validateOrderExchangeRateMeta({
    saleCurrency: d.sale_currency,
    rate: tasaCambio,
    date: d.tasa_cambio_fecha,
    source: d.tasa_cambio_fuente,
    today: santoDomingoDate()
  });
  if (!exchangeRateMeta.ok) return { error: exchangeRateMeta.error };

  const saleListPrice = acceptedQuotePrice ?? d.list_price ?? vehicle.list_price ?? 0;
  if (!Number.isFinite(saleListPrice) || saleListPrice <= 0) {
    return { error: "Indica el precio de lista pactado para esta venta." };
  }
  const feeMode = feeChargeMode === "additional" ? "additional" : feeChargeMode === "included" ? "included" : "informational";
  const factura = calcularFacturaDgii({
    cifUsd: vehicle.cif_usd,
    tasaCambio,
    co2GPerKm: vehicle.co2_g_km,
    anioFabricacion: vehicle.year,
    anioActual: new Date().getFullYear(),
    precioVenta: saleListPrice,
    moneda: d.sale_currency as "DOP" | "USD",
    feeModes: {
      placa: feeMode,
      marbete: feeMode,
      co2: feeMode
    },
    tasasGuardadas: isDealerPurchase ? {
      placa: { amount: vehicle.placa_amount, currency: (vehicle.placa_currency || "DOP") as "DOP" | "USD" },
      marbete: { amount: vehicle.marbete_amount, currency: "DOP" },
      co2: { amount: vehicle.co2_amount, currency: (vehicle.co2_currency || "DOP") as "DOP" | "USD" }
    } : undefined
  });
  const { placa, marbete, co2 } = factura;

  const finalPlaca = placa;
  const finalMarbete = marbete;
  const baseCo2 = co2;
  const feePayload = (feeChargeMode === "none" ? [] : factura.feeLines)
    .filter((fee) => Number(fee.amount) > 0)
    .map((fee, index) => ({
      concept: fee.concept,
      amount: Number(fee.amount),
      currency: fee.currency,
      mode: fee.mode,
      base_amount: fee.currency === "USD" ? Math.round(Number(fee.amount) * tasaCambio * 100) / 100 : Number(fee.amount),
      exchange_rate: fee.currency === "USD" ? tasaCambio : null,
      policy_version: activePolicy?.id ?? "d1-manual-v1",
      sort_order: index + 1
    }));

  const feeTotal = Math.round(factura.feeLines.reduce((total, fee) => total + Number(fee.amount), 0) * 100) / 100;
  const salePrice = salePriceFromListPrice(saleListPrice, vehicle.source, feeTotal, policyOrigin ?? undefined);
  const totalVenta = Math.round((salePrice + finalPlaca + finalMarbete + baseCo2) * 100) / 100;
  const downPayment = d.sale_type === "cash"
    ? Math.max(0, Math.round((totalVenta - tradeInAmount) * 100) / 100)
    : Math.round((d.down_payment ?? 0) * 100) / 100;
  const dealerFinanced = d.sale_type === "cash" ? 0 : Math.round((d.dealer_financed_amount ?? 0) * 100) / 100;
  const split = splitSaleFinancing({
    total: totalVenta,
    downPayment,
    tradeInAmount,
    dealerAmount: dealerFinanced,
    saleType: d.sale_type
  });
  if (split.error) return { error: split.error };
  const extraLegsParsed = d.sale_type === "financed" ? parseExtraFinancingLegs(d.extra_financing_legs) : { legs: [] };
  if (extraLegsParsed.error) return { error: extraLegsParsed.error };
  const extraLegsTotal = Math.round(extraLegsParsed.legs.reduce((sum, leg) => sum + leg.principal, 0) * 100) / 100;
  if (d.sale_type === "financed" && split.bankAmount - extraLegsTotal > 0.004 && d.term_months <= 0) {
    return { error: "Indica el plazo de la financiera principal." };
  }
  if (d.sale_type === "financed" && dealerFinanced > 0 && d.dealer_term_months <= 0) {
    return { error: "Indica el plazo del financiamiento directo del dealer." };
  }
  const co2Final = baseCo2;
  const financedAmount = split.financedAmount;

  const dealerOnlyFinancing = d.sale_type === "financed" && split.bankAmount === 0 && dealerFinanced > 0;
  const financingInstitutionId = dealerOnlyFinancing ? null : toNull(d.financing_institution_id);
  const originBankId = toNull(d.origin_bank_id);
  let financingInstitution = d.sale_type === "cash" ? null : toNull(d.financing_institution);
  let bankOrigin = toNull(d.bank_origin_destination);

  const entityNames = new Map<string, string>();
  if (financingInstitutionId || originBankId || extraLegsParsed.legs.length > 0) {
    const ids = [financingInstitutionId, originBankId, ...extraLegsParsed.legs.map((leg) => leg.financial_entity_id)].filter((id): id is string => Boolean(id));
    const { data: entities, error: entitiesError } = await supabase
      .from("dealer_financial_entities")
      .select("id, kind, name")
      .eq("dealer_id", dealerId)
      .eq("is_active", true)
      .in("id", ids);
    if (entitiesError) return { error: "No se pudieron validar los catálogos de venta." };
    const entitiesById = new Map((entities ?? []).map((entity) => [entity.id, entity]));
    for (const entity of entities ?? []) entityNames.set(entity.id, entity.name);
    for (const extra of extraLegsParsed.legs) {
      const entity = entitiesById.get(extra.financial_entity_id);
      if (!entity || entity.kind !== "financing") return { error: "Una financiera adicional no es válida o está inactiva." };
    }

    if (financingInstitutionId) {
      const entity = entitiesById.get(financingInstitutionId);
      if (!entity || entity.kind !== "financing") return { error: "Institución financiera no válida." };
      financingInstitution = entity.name;
    }
    if (originBankId) {
      const entity = entitiesById.get(originBankId);
      if (!entity || entity.kind !== "bank") return { error: "Banco de origen no válido." };
      bankOrigin = entity.name;
    }
  }

  financingInstitution = financingInstitutionForPortion(split.bankAmount, dealerFinanced, financingInstitution);

  const legsResult = d.sale_type === "financed"
    ? buildFinancingLegs({
        externalAmount: split.bankAmount,
        primaryEntityId: financingInstitutionId,
        primaryRate: d.interest_rate,
        primaryTerm: d.term_months,
        extras: extraLegsParsed.legs,
        dealerAmount: dealerFinanced,
        dealerRate: d.dealer_interest_rate,
        dealerTerm: d.dealer_term_months
      })
    : { legs: [] };
  if (legsResult.error) return { error: legsResult.error };
  const chargesParsed = d.sale_type === "financed" ? parseClosingCharges(d.closing_charges) : { charges: [] };
  if (chargesParsed.error) return { error: chargesParsed.error };
  const chargedLegs = attachClosingCharges(legsResult.legs, chargesParsed.charges, { salePrice, actorId: userId });
  if (chargedLegs.error) return { error: chargedLegs.error };
  const financingLegs = chargedLegs.legs;
  // Con tramos, las columnas anteriores de la orden resumen la primera financiera externa.
  const firstExternalLeg = financingLegs.find((leg) => leg.creditor_kind === "external");
  const hasLegs = financingLegs.length > 0;
  const legacyInstitutionId = hasLegs ? firstExternalLeg?.financial_entity_id ?? null : financingInstitutionId;
  const legacyInstitutionName = hasLegs && firstExternalLeg?.financial_entity_id
    ? entityNames.get(firstExternalLeg.financial_entity_id) ?? financingInstitution
    : financingInstitution;
  const legacyTerm = hasLegs ? firstExternalLeg?.term_months ?? 0 : d.term_months;
  const legacyRate = hasLegs ? firstExternalLeg?.annual_rate ?? 0 : d.interest_rate;
  
  const orderNo = await nextOrderNo(supabase, dealerId);
  const { itbis: vehicleItbis } = vehiclePriceBreakdown(salePrice);
  const orderTotal = totalVenta;
  const orderSubtotal = Math.round((orderTotal - vehicleItbis) * 100) / 100;

  const initialPaymentMethod = downPayment > 0 ? d.initial_payment_method || null : null;
  const initialPaymentSourceId = downPayment > 0 ? toNull(d.initial_payment_source_id) : null;
  if (downPayment > 0 && !initialPaymentMethod) {
    return { error: "Selecciona cómo se cobrará la cuota inicial." };
  }
  if (downPayment > 0 && !initialPaymentSourceId) {
    return { error: initialPaymentMethod === "cash" ? "Selecciona la caja que recibirá el efectivo." : "Selecciona la cuenta bancaria que recibirá el pago." };
  }

  const orderPayload = {
    order_no: orderNo,
    customer_id: d.customer_id,
    vehicle_id: d.vehicle_id,
    sale_price: salePrice,
    sale_currency: d.sale_currency as Currency,
    subtotal: orderSubtotal,
    itbis: vehicleItbis,
    total: orderTotal,
    down_payment: downPayment,
    trade_in_amount: tradeInAmount,
    financed_amount: financedAmount,
    dealer_financed_amount: dealerFinanced,
    dealer_term_months: d.sale_type === "cash" ? 0 : d.dealer_term_months,
    dealer_interest_rate: d.sale_type === "cash" ? 0 : d.dealer_interest_rate,
    term_months: d.sale_type === "cash" ? 0 : legacyTerm,
    interest_rate: d.sale_type === "cash" ? 0 : legacyRate,
    placa_amount: finalPlaca,
    marbete_amount: finalMarbete,
    co2_amount: co2Final,
    exchange_rate: d.sale_currency === "USD" || hasCif || storedCurrencyMismatch
      ? tasaCambio
      : hasCrossCurrencyTradeIn
        ? tradeIn?.exchange_rate ?? null
        : null,
    exchange_rate_date: exchangeRateMeta.date,
    exchange_rate_source: exchangeRateMeta.source,
    financing_institution: legacyInstitutionName,
    financing_institution_id: d.sale_type === "cash" ? null : legacyInstitutionId,
    origin_bank_id: originBankId,
    salesperson_id: toNull(d.salesperson_id),
    sale_date: d.sale_date || new Date().toISOString().slice(0, 10),
    sale_type: d.sale_type,
    due_date: d.due_date || null,
    payment_method: d.sale_type === "cash" && downPayment === 0 && tradeInAmount > 0
      ? "permuta"
      : toNull(d.payment_method),
    bank_origin_destination: bankOrigin,
    notes: toNull(d.notes),
    ncf_type: d.ncf_type ?? null,
    trade_in: tradeIn ? (tradeIn as unknown as Json) : null,
    ...(hasLegs ? { financing_legs: financingLegs as unknown as Json } : {}),
    ...(activePolicy ? {
      fee_policy_id: activePolicy.id,
      expected_vehicle_updated_at: vehicle.updated_at
    } : {})
  };
  const rpcArgs = {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_order: orderPayload,
    p_payment_id: downPayment > 0 ? randomUUID() : null,
    p_payment_method: initialPaymentMethod,
    p_cash_box_id: initialPaymentMethod === "cash" ? initialPaymentSourceId : null,
    p_bank_account_id: initialPaymentMethod && initialPaymentMethod !== "cash" ? initialPaymentSourceId : null
  };
  const { data: orderId, error } = d.lead_id && d.quote_id
    ? await admin.rpc("create_sale_order_from_lead_with_quote_and_fees", {
      ...rpcArgs,
      p_lead_id: d.lead_id,
      p_quote_id: d.quote_id,
      p_fees: feePayload
    })
    : await admin.rpc("create_sale_order_with_initial_payment_and_fees", { ...rpcArgs, p_fees: feePayload });
  if (error || !orderId) return { error: tradeInErrorMessage(error, error?.message ?? "No se pudo crear la orden.") };

  if (d.save_doc_to_customer && d.customer_doc) {
    const doc = d.customer_doc.replace(/\D/g, "");
    if (doc.length === 9 || doc.length === 11) {
      try {
        const enc = encryptPii(doc);
        const updates = doc.length === 9
          ? { rnc_enc: enc.ciphertext, rnc_hash: enc.hash, is_company: true }
          : { cedula_enc: enc.ciphertext, cedula_hash: enc.hash };
        const { error: customerError } = await supabase
          .from("customers")
          .update({ ...updates, ...(doc.length === 9 ? { rnc_verified: false } : { cedula_verified: false }) })
          .eq("id", d.customer_id)
          .eq("dealer_id", dealerId);
        if (customerError) return { error: `No se pudo guardar el documento: ${customerError.message}` };
        try {
          await verifyCustomerDocuments(supabase, d.customer_id);
        } catch {
          // La venta no depende de la disponibilidad del proveedor externo.
        }
      } catch {}
    }
  }

  await logAudit({ action: "create", entity: "sale_order", entityId: orderId, meta: { initial_payment: downPayment > 0, initial_payment_method: initialPaymentMethod, trade_in_amount: tradeInAmount }, dealerId });
  revalidatePath("/sales");
  revalidateVehicle(d.vehicle_id);
  if (tradeIn) revalidatePath("/inventory/[id]", "page");
  revalidatePath("/purchases");
  revalidatePath("/finance");
  redirect(`/sales/${orderId}`);
});

export const confirmSaleOrderAction = withPermission("sales.confirm", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Orden no encontrada" };
  const documentError = await saleDocumentValidationError(orderId, dealerId, "before_confirm");
  if (documentError) return { error: documentError };
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("sale_orders")
    .update({ status: "confirmed" })
    .eq("id", orderId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { to: "confirmed" }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  return { success: "Orden confirmada" };
});

// Completa la fecha y la fuente de la tasa de una orden en USD anterior a estos campos. No cambia la tasa:
// los cargos y la permuta de la orden se calcularon con ella. Tras facturar, la base de datos lo rechaza.
export const registerOrderExchangeRateMetaAction = withPermission("sales.edit_context", async (formData: FormData, dealerId: string): Promise<ActionResult> => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!z.uuid().safeParse(orderId).success) return { error: "Orden no encontrada" };
  const date = String(formData.get("tasa_cambio_fecha") ?? "").trim();
  const source = String(formData.get("tasa_cambio_fuente") ?? "").trim();
  if (!isExchangeRateSource(source)) return { error: "Indica la fuente de la tasa de cambio: Banco Central, tasa del vehículo o manual." };
  if (!isIsoDate(date)) return { error: "Indica la fecha a la que corresponde la tasa de cambio." };
  if (date > santoDomingoDate()) return { error: "La fecha de la tasa de cambio no puede ser futura." };

  const supabase = await createSupabaseServerClient();
  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("id, status, sale_currency, exchange_rate")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "Orden no encontrada" };
  if (order.status !== "draft" && order.status !== "confirmed") return { error: "La tasa de una orden facturada no se puede modificar." };
  if (order.sale_currency !== "USD" || !(Number(order.exchange_rate) > 0)) return { error: "Solo las ventas en USD con tasa registran fecha y fuente de la tasa." };

  const { error } = await supabase
    .from("sale_orders")
    .update({ exchange_rate_date: date, exchange_rate_source: source })
    .eq("id", orderId)
    .eq("dealer_id", dealerId);
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { exchange_rate_date: date, exchange_rate_source: source }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  return { success: "Fecha y fuente de la tasa registradas" };
});

export const grantSaleDocumentExceptionAction = withPermission("sales.document_exceptions", async (
  formData: FormData,
  dealerId: string,
  userId: string
): Promise<ActionResult> => {
  const parsed = z.object({
    order_id: z.uuid("Orden no encontrada"),
    stage: z.enum(["before_confirm", "before_invoice", "before_delivery"]),
    document_code: z.string().trim().min(1).max(100),
    reason: z.string().trim().min(3, "Indica un motivo de al menos 3 caracteres.").max(1000)
  }).safeParse({
    order_id: String(formData.get("order_id") ?? ""),
    stage: String(formData.get("stage") ?? ""),
    document_code: String(formData.get("document_code") ?? ""),
    reason: String(formData.get("reason") ?? "")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de excepción inválidos." };

  const { order_id: orderId, stage, document_code: documentCode, reason } = parsed.data;
  const supabase = await createSupabaseServerClient();
  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("status")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "Orden no encontrada." };
  if (activeDocumentStage(order.status) !== stage) {
    return { error: "La excepción solo puede autorizarse para la etapa documental activa de la venta." };
  }

  const { error } = await createSupabaseAdminClient().rpc("grant_sale_document_exception", {
    p_dealer_id: dealerId,
    p_actor_profile_id: userId,
    p_sale_order_id: orderId,
    p_stage: stage,
    p_document_code: documentCode,
    p_reason: reason
  });
  if (error) return { error: error.message };

  revalidatePath(`/sales/${orderId}`);
  return { success: "Excepción documental autorizada." };
});

export const cancelSaleOrderAction = withPermission("sales.cancel", async (formData: FormData, dealerId: string, userId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  const reason = String(formData.get("reason") ?? "");
  const supabase = await createSupabaseServerClient();
  const [{ data: order }, { data: tradeIn }] = await Promise.all([
    supabase.from("sale_orders").select("vehicle_id").eq("id", orderId).eq("dealer_id", dealerId).maybeSingle(),
    supabase.from("sale_trade_ins").select("vehicle_id").eq("sale_order_id", orderId).eq("dealer_id", dealerId).eq("status", "active").maybeSingle()
  ]);
  const { error } = await supabase.rpc("cancel_sale_order_with_agreements", {
    p_order_id: orderId,
    p_reason: reason
  });
  if (error) return { error: tradeInErrorMessage(error, error.message) };
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { to: "cancelled", reason }, dealerId, actorId: userId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  if (order?.vehicle_id) revalidateVehicle(order.vehicle_id);
  if (tradeIn?.vehicle_id && tradeIn.vehicle_id !== order?.vehicle_id) revalidateVehicle(tradeIn.vehicle_id);
  if (!order?.vehicle_id && !tradeIn?.vehicle_id) revalidatePath("/inventory");
  revalidatePath("/purchases");
  revalidatePath("/finance");
  return { success: "Orden cancelada" };
});

export const emitInvoiceAction = withPermission("sales.invoice", async (formData: FormData, dealerId: string) => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!orderId) return { error: "Orden no encontrada" };
  const documentError = await saleDocumentValidationError(orderId, dealerId, "before_invoice");
  if (documentError) return { error: documentError };
  const supabase = await createSupabaseServerClient();

  const { data: issuer } = await supabase
    .from("dealers")
    .select("name, legal_name, rnc, issuer_document_type, issuer_document, address, phone, email, ecf_mandatory_at")
    .eq("id", dealerId)
    .maybeSingle();
  const missing = missingIssuerFields(issuer ?? {});
  if (missing.length > 0) return { error: "Completa los datos fiscales del emisor en Configuración antes de emitir facturas." };

  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("*, customers!sale_orders_same_dealer_customer_fkey(full_name, is_company, cedula_enc, cedula_hash, rnc_enc, rnc_hash, address, phone), profiles!sale_orders_salesperson_id_fkey(full_name)")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "Orden no encontrada" };
  if (order.status !== "confirmed" && order.status !== "draft") return { error: "La orden debe estar confirmada para facturar" };
  if (!order.vehicle_id) return { error: "La orden no tiene un vehículo asociado" };
  // La factura copia la tasa, su fecha y su fuente de la orden; las órdenes anteriores a esta regla las completan antes.
  if (order.sale_currency === "USD" && exchangeRateMetaIncomplete({ rate: order.exchange_rate, date: order.exchange_rate_date, source: order.exchange_rate_source })) {
    return { error: EXCHANGE_RATE_META_MISSING_MESSAGE };
  }

  const { data: vehicle } = await createSupabaseAdminClient()
    .from("vehicles")
    .select("make, model, year, vin, source, cif_usd, co2_g_km, placa_amount, placa_currency, marbete_amount, co2_amount, co2_currency")
    .eq("id", order.vehicle_id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!vehicle) return { error: "Vehículo de la orden no encontrado" };

  // En unidades consignadas se factura únicamente la comisión pactada con el propietario.
  const { data: consignment, error: consignmentError } = await createSupabaseAdminClient()
    .from("consignments")
    .select("id, commission_rate, commission_amount")
    .eq("vehicle_id", order.vehicle_id)
    .eq("dealer_id", dealerId)
    .eq("status", "in")
    .maybeSingle();
  if (consignmentError) return { error: "No se pudo verificar la consignación del vehículo." };

  const price = Number(order.sale_price);
  const tasaCambio = Number(order.exchange_rate ?? 0);
  const placa = Number(order.placa_amount ?? 0);
  const marbete = Number(order.marbete_amount ?? 0);
  const co2 = Number(order.co2_amount ?? 0);

  let lines: Array<{
    description: string;
    qty: number;
    unit_price: number;
    amount: number;
    itbis: number;
    itbis_rate: number;
    is_exempt: boolean;
  }>;

  if (consignment) {
    const commissionResult = buildConsignmentCommissionLine({
      salePrice: price,
      commissionRate: Number(consignment.commission_rate ?? 0),
      commissionAmount: consignment.commission_amount != null ? Number(consignment.commission_amount) : null,
      vehicleLabel: `${vehicle.make} ${vehicle.model} ${vehicle.year ?? ""} · VIN ${vehicle.vin}`.trim()
    });
    if (!commissionResult.ok) return { error: commissionResult.error };
    lines = [commissionResult.line];
  } else {
    const { vehicleSubtotal, vehicleItbis } = calcularFacturaDgii({
      cifUsd: vehicle?.cif_usd,
      tasaCambio,
      co2GPerKm: vehicle?.co2_g_km,
      anioFabricacion: vehicle?.year,
      anioActual: new Date().getFullYear(),
      precioVenta: price,
      moneda: order.sale_currency as "DOP" | "USD",
      tasasGuardadas: vehicle?.source === "dealer_purchase" ? {
        placa: { amount: vehicle.placa_amount, currency: (vehicle.placa_currency || "DOP") as "DOP" | "USD" },
        marbete: { amount: vehicle.marbete_amount, currency: "DOP" },
        co2: { amount: vehicle.co2_amount, currency: (vehicle.co2_currency || "DOP") as "DOP" | "USD" }
      } : undefined
    });

    lines = [
      {
        description: `Vehículo ${vehicle?.make} ${vehicle?.model} ${vehicle?.year ?? ""} · VIN ${vehicle?.vin}`,
        qty: 1,
        unit_price: vehicleSubtotal,
        amount: vehicleSubtotal,
        itbis: vehicleItbis,
        itbis_rate: 18,
        is_exempt: false
      }
    ];
    if (placa > 0) lines.push({ description: "Primera Placa", qty: 1, unit_price: placa, amount: placa, itbis: 0, itbis_rate: 0, is_exempt: true });
    if (marbete > 0) lines.push({ description: "Marbete", qty: 1, unit_price: marbete, amount: marbete, itbis: 0, itbis_rate: 0, is_exempt: true });
    if (co2 > 0) lines.push({ description: "Emisiones CO2", qty: 1, unit_price: co2, amount: co2, itbis: 0, itbis_rate: 0, is_exempt: true });
  }

  let customerDocument: { type: "rnc" | "cedula"; hash: string | null; value: string } | null = null;
  try {
    const candidate = order.customers?.is_company && order.customers.rnc_enc
      ? { type: "rnc" as const, encrypted: order.customers.rnc_enc, hash: order.customers.rnc_hash }
      : !order.customers?.is_company && order.customers?.cedula_enc
        ? { type: "cedula" as const, encrypted: order.customers.cedula_enc, hash: order.customers.cedula_hash }
        : order.customers?.rnc_enc
          ? { type: "rnc" as const, encrypted: order.customers.rnc_enc, hash: order.customers.rnc_hash }
          : order.customers?.cedula_enc
            ? { type: "cedula" as const, encrypted: order.customers.cedula_enc, hash: order.customers.cedula_hash }
            : null;
    if (candidate) {
      const value = decryptPii(candidate.encrypted);
      if (validateDocument(value, candidate.type).verified) customerDocument = { type: candidate.type, hash: candidate.hash, value };
    }
  } catch {
    customerDocument = null;
  }

  const ncfType = order.ncf_type ?? (order.customers?.is_company ? "B01" : "B02");
  const dealerFinanced = Number(order.dealer_financed_amount ?? 0);
  const bankPrincipal = Math.round((Number(order.financed_amount ?? 0) - dealerFinanced) * 100) / 100;
  const financingInstitution = financingInstitutionForPortion(bankPrincipal, dealerFinanced, order.financing_institution);
  if (issuer?.ecf_mandatory_at) {
    const issueDate = santoDomingoDate();
    const { data: contingencies, error: contingencyError } = await supabase
      .from("ecf_contingency_authorizations")
      .select("reference, valid_from, valid_until, document_path, revoked_at")
      .eq("dealer_id", dealerId)
      .is("revoked_at", null)
      .lte("valid_from", issueDate)
      .gte("valid_until", issueDate);
    if (contingencyError) return { error: "No se pudo validar la autorización de contingencia DGII." };
    const decision = evaluateTraditionalNcfEmission({
      issueDate,
      mandatoryAt: issuer.ecf_mandatory_at,
      contingencies: (contingencies ?? []).map((authorization) => ({
        validFrom: authorization.valid_from,
        validUntil: authorization.valid_until,
        reference: authorization.reference,
        dgiiAuthorizationReference: authorization.reference,
        documentPath: authorization.document_path,
        revokedAt: authorization.revoked_at
      }))
    });
    if (!decision.allowed) {
      return { error: `La emisión de comprobantes B está bloqueada desde ${issuer.ecf_mandatory_at}. Configura e-CF o registra una contingencia DGII vigente y documentada.` };
    }
  }
  const needsCustomerDocument = ncfType === "B01" || order.sale_type === "financed" || placa > 0 || marbete > 0 || co2 > 0;
  if (needsCustomerDocument && !customerDocument) return { error: "El cliente debe tener una cédula o RNC válido para esta factura." };
  if (ncfType === "B01" && customerDocument?.type !== "rnc") return { error: "Una Factura de Crédito Fiscal requiere el RNC del cliente." };
  if (order.sale_type === "financed" && !order.due_date) return { error: "La fecha límite de pago es obligatoria para ventas a crédito." };

  const fiscalValidation = validateFiscalInvoice({
    emisor: { name: issuer?.name, legal_name: issuer?.legal_name, document_type: issuer?.issuer_document_type, document: issuer?.issuer_document, address: issuer?.address, phone: issuer?.phone, email: issuer?.email },
    comprobante: { type: ncfType, ncf: `B${ncfType.slice(1)}${"0".repeat(8)}` },
    cliente: { name: order.customers?.full_name, document_type: customerDocument?.type, document: customerDocument?.value, address: order.customers?.address, phone: order.customers?.phone },
    fecha_emision: order.sale_date,
    fecha_vencimiento: order.due_date,
    condicion_pago: order.sale_type === "financed" ? "Crédito" : "Contado",
    metodo_pago: order.payment_method || (order.sale_type === "cash" && Number(order.down_payment ?? 0) === 0 && Number(order.trade_in_amount ?? 0) > 0 ? "permuta" : undefined),
    monto_inicial: order.down_payment,
    monto_financiar: order.financed_amount,
    entidad_financiera: financingInstitution,
    banco_origen_destino: order.bank_origin_destination,
    moneda: order.sale_currency,
    exchange_rate: order.exchange_rate,
    total: lines.reduce((sum, line) => sum + line.amount + line.itbis, 0),
    lineas: lines.map((line) => ({ qty: line.qty, unit_price: line.unit_price, amount: line.amount, itbis: line.itbis, itbis_rate: line.itbis_rate, is_exempt: line.is_exempt, description: line.description }))
  });
  if (!fiscalValidation.es_valida) return { error: `Factura inválida: ${fiscalValidation.errores.join(", ")}` };

  if (financingInstitution && financingInstitution !== order.financing_institution) {
    const { error: institutionError } = await supabase
      .from("sale_orders")
      .update({ financing_institution: financingInstitution })
      .eq("id", order.id)
      .eq("dealer_id", dealerId);
    if (institutionError) return { error: `No se pudo registrar la entidad financiera: ${institutionError.message}` };
  }

  const payload: any = {
    customer_name: order.customers?.full_name ?? "Consumidor Final",
    customer_id_hash: customerDocument?.type === "rnc" ? customerDocument.hash : null,
    ncf_type: ncfType,
    lines,
    has_financing: false,
    has_commission: false
  };

  // Tramos de financiamiento: una cuenta por cobrar por tramo. Sin tramos, flujo anterior.
  const { data: storedLegs, error: storedLegsError } = await supabase
    .from("sale_order_financing_legs")
    .select("id, position, creditor_kind, entity_name, principal, annual_rate, term_months")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", order.id)
    .order("position");
  const { data: storedCharges, error: storedChargesError } = await supabase
    .from("sale_order_financing_leg_charges")
    .select("leg_id, mode, interest_on_charge, total_amount")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", order.id);
  if (storedChargesError) return { error: "No se pudieron leer los gastos de cierre." };
  if (storedLegsError) return { error: "No se pudieron leer los tramos de financiamiento." };
  const orderHasLegs = order.sale_type === "financed" && (storedLegs ?? []).length > 0;
  if (orderHasLegs) {
    payload.financing_legs = (storedLegs ?? [])
      .map((leg) => buildLegReceivablePayload({ ...leg, creditor_kind: leg.creditor_kind as "external" | "dealer" }, order.order_no, new Date(), (storedCharges ?? []).filter((charge) => charge.leg_id === leg.id)))
      .filter((leg): leg is NonNullable<typeof leg> => leg !== null);
  }

  // Las cuotas vencen el mismo día de cada mes que la fecha de emisión.
  const todayIso = new Date().toISOString().slice(0, 10);

  // Financiamiento (solo si sale_type = financed): porción banco + porción dealer.
  if (order.sale_type === "financed" && dealerFinanced > 0 && Number(order.dealer_term_months) <= 0) {
    return { error: "El financiamiento directo del dealer requiere un plazo." };
  }

  if (!orderHasLegs && order.sale_type === "financed" && bankPrincipal > 0 && Number(order.term_months) > 0) {
    const portion = buildFinancingPortion(bankPrincipal, Number(order.interest_rate), Number(order.term_months));

    payload.has_financing = true;
    payload.financing = {
      description: `Financiamiento bancario ${order.order_no}${financingInstitution ? ` — ${financingInstitution}` : ""}`,
      principal: portion.principal,
      interest: portion.interest,
      total: portion.total,
      months: portion.months,
      start_date: todayIso,
      next_due_date: addMonthsKeepingDay(todayIso, 1)
    };

    payload.amortizations = buildAmortizationSchedule(portion).map((amount, i) => {
      return {
        due_date: addMonthsKeepingDay(todayIso, i + 1),
        amount
      };
    });
  }

  if (!orderHasLegs && order.sale_type === "financed" && dealerFinanced > 0 && Number(order.dealer_term_months) > 0) {
    const portion = buildFinancingPortion(dealerFinanced, Number(order.dealer_interest_rate), Number(order.dealer_term_months));

    payload.has_dealer_financing = true;
    payload.dealer_financing = {
      description: `Financiamiento directo ${order.order_no}`,
      principal: portion.principal,
      interest: portion.interest,
      total: portion.total,
      months: portion.months,
      start_date: todayIso,
      next_due_date: addMonthsKeepingDay(todayIso, 1)
    };

    payload.dealer_amortizations = buildAmortizationSchedule(portion).map((amount, i) => {
      return {
        due_date: addMonthsKeepingDay(todayIso, i + 1),
        amount
      };
    });
  }

  // Comision
  if (order.salesperson_id) {
    const { data: commission } = await supabase.from("commissions").select("id").eq("sale_order_id", order.id).maybeSingle();
    if (!commission) {
      const rate = 2;
      payload.has_commission = true;
      payload.commission = {
        rate,
        amount: Math.round((price * rate) / 100 * 100) / 100
      };
    }
  }

  const adminSupabase = createSupabaseAdminClient();
  const { data: rpcData, error: rpcError } = await adminSupabase.rpc("emit_invoice_transaction", {
    p_order_id: order.id,
    p_dealer_id: dealerId,
    p_payload: payload
  });
  if (rpcError || !rpcData) return { error: `Facturación falló: ${rpcError?.message ?? "No se recibió confirmación"}` };

  await logAudit({ action: "ncf", entity: "invoice", entityId: rpcData.invoice_id, meta: { ncf: rpcData.ncf }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  revalidateVehicle(order.vehicle_id);
  revalidatePath("/facturacion");
  revalidatePath("/impuestos");
  revalidatePath("/accounts");

  if (rpcData.ecf) {
    revalidatePath(`/invoices/${rpcData.invoice_id}`);
    const transmission = await transmitEcfInvoice(rpcData.invoice_id);
    if (!transmission.ok) {
      logEvent("error", "ecf_transmission_failed", {
        invoiceId: rpcData.invoice_id,
        dealerId,
        route: transmission.route,
        status: transmission.status,
        error: transmission.error
      });
      const instruction = transmission.status === "unknown"
        ? "Consulta DGII/OFV por e-NCF antes de reintentar."
        : transmission.status === "not_sent"
          ? "No se confirmó el envío; puedes reintentar desde la factura."
          : "Revisa el error antes de volver a enviar.";
      return { success: `Factura e-CF ${rpcData.ncf} emitida; ${transmission.error} ${instruction}` };
    }
    if (transmission.route === "rfce_summary") {
      const resultMessage = transmission.status === "accepted"
        ? `el RFCE fue recibido y aceptado inmediatamente por DGII.`
        : transmission.status === "accepted_conditional"
          ? `el RFCE fue recibido con aceptación condicional por DGII.`
          : `DGII rechazó el RFCE; revisa la respuesta antes de corregir el comprobante.`;
      return { success: `Factura e-CF ${rpcData.ncf} emitida; ${resultMessage}` };
    }
    return { success: `Factura e-CF ${rpcData.ncf} enviada a DGII; aceptación pendiente (trackId ${transmission.trackId}).` };
  }

  return { success: `Factura emitida con NCF ${rpcData.ncf}` };
});

// Autorizar la entrega la hace el administrador (respuesta D2): la base marca la venta como entregada en la misma
// operación y no deja que una sesión de usuario lo haga sin una entrega autorizada.
async function authorizeDelivery(orderId: string, dealerId: string): Promise<ActionResult> {
  const documentError = await saleDocumentValidationError(orderId, dealerId, "before_delivery");
  if (documentError) return { error: documentError };
  const supabase = await createSupabaseServerClient();
  const { data: order } = await supabase
    .from("sale_orders")
    .select("vehicle_id")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  const { error } = await supabase.rpc("authorize_sale_delivery", { p_order_id: orderId });
  if (error) return { error: error.message };
  await logAudit({ action: "update", entity: "sale_order", entityId: orderId, meta: { to: "delivered", authorized: true }, dealerId });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  revalidatePath("/conduces");
  if (order?.vehicle_id) revalidateVehicle(order.vehicle_id);
  else revalidatePath("/inventory");
  return { success: "Entrega autorizada y registrada" };
}

export const authorizeSaleDeliveryAction = withPermission("sales.delivery", async (formData: FormData, dealerId: string): Promise<ActionResult> => {
  const orderId = String(formData.get("order_id") ?? "");
  if (!z.uuid().safeParse(orderId).success) return { error: "Orden no encontrada" };
  return authorizeDelivery(orderId, dealerId);
});

export const saveSaleDeliveryAction = withPermission("sales.delivery", async (formData: FormData, dealerId: string): Promise<ActionResult> => {
  const field = (name: string) => {
    const value = formData.get(name);
    return typeof value === "string" ? value : "";
  };
  const parsed = saleDeliverySchema.safeParse({
    order_id: field("order_id"),
    delivered_at: field("delivered_at"),
    odometer_km: field("odometer_km"),
    received_by: field("received_by"),
    vehicle_condition: field("vehicle_condition"),
    accessories: field("accessories"),
    keys_count: field("keys_count"),
    documents_delivered: field("documents_delivered"),
    pending_commitments: field("pending_commitments")
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Datos de entrega inválidos" };
  const { order_id: orderId, ...delivery } = parsed.data;

  const supabase = await createSupabaseServerClient();
  const { data: initialDelivery, error: readError } = await supabase
    .from("sale_deliveries")
    .select("id, authorized_at")
    .eq("dealer_id", dealerId)
    .eq("sale_order_id", orderId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (initialDelivery?.authorized_at) return { error: "La entrega ya fue autorizada y no se puede modificar" };
  let existing = initialDelivery;

  const values = {
    delivered_at: delivery.delivered_at,
    odometer_km: delivery.odometer_km,
    received_by: delivery.received_by,
    vehicle_condition: delivery.vehicle_condition,
    accessories: delivery.accessories || null,
    keys_count: delivery.keys_count,
    documents_delivered: delivery.documents_delivered,
    pending_commitments: delivery.pending_commitments || null
  };
  let { data: updatedDelivery, error } = existing
    ? await supabase.from("sale_deliveries").update(values).eq("id", existing.id).eq("dealer_id", dealerId)
      .is("authorized_at", null).select("id").maybeSingle()
    : await supabase.from("sale_deliveries").insert({ dealer_id: dealerId, sale_order_id: orderId, ...values });
  if (existing && !updatedDelivery && !error) {
    return { error: "No se pudo guardar la entrega. Recarga la página e inténtalo de nuevo." };
  }
  if (
    !existing &&
    error?.code === "23505" &&
    [error.message, error.details].some((detail) => detail?.includes("sale_deliveries_one_per_order"))
  ) {
    const { data: concurrentDelivery, error: retryReadError } = await supabase
      .from("sale_deliveries")
      .select("id, authorized_at")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", orderId)
      .maybeSingle();
    if (retryReadError || !concurrentDelivery) return { error: "No se pudo guardar la entrega. Recarga la página e inténtalo de nuevo." };
    if (concurrentDelivery.authorized_at) return { error: "La entrega ya fue autorizada y no se puede modificar" };
    existing = concurrentDelivery;
    ({ data: updatedDelivery, error } = await supabase.from("sale_deliveries").update(values)
      .eq("id", existing.id).eq("dealer_id", dealerId).is("authorized_at", null).select("id").maybeSingle());
    if (error || !updatedDelivery) return { error: "No se pudo actualizar la entrega existente. Recarga la página e inténtalo de nuevo." };
  } else if (error) {
    return { error: error.message };
  }
  await logAudit({
    action: existing ? "update" : "create",
    entity: "sale_delivery",
    entityId: orderId,
    meta: { odometer_km: values.odometer_km, delivered_at: values.delivered_at },
    dealerId
  });

  // "Guardar y autorizar": la gerencia registra y autoriza en un solo paso.
  if (String(formData.get("intent") ?? "") === "authorize") return authorizeDelivery(orderId, dealerId);
  revalidatePath(`/sales/${orderId}`);
  return { success: "Datos de entrega guardados; falta la autorización del administrador" };
});

export const registerSaleTradeInAction = withPermission("sales.trade_in", async (formData: FormData, dealerId: string, userId: string): Promise<ActionResult> => {
  const orderId = String(formData.get("order_id") ?? "").trim();
  if (!z.uuid().safeParse(orderId).success) {
    return { error: "Orden de venta inválida." };
  }

  const supabase = await createSupabaseServerClient();
  const { data: order, error: orderError } = await supabase
    .from("sale_orders")
    .select("id, dealer_id, customer_id, vehicle_id, sale_currency, exchange_rate, status")
    .eq("id", orderId)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (orderError) return { error: orderError.message };
  if (!order) return { error: "Orden de venta no encontrada." };
  if (order.status !== "draft" && order.status !== "confirmed") {
    return { error: "Solo puedes registrar permutas en órdenes sin factura." };
  }
  if (!order.customer_id) {
    return { error: "La orden debe tener un cliente asignado para vincular la permuta." };
  }

  const parsed = parseSaleTradeInForm(formData, {
    saleCurrency: order.sale_currency as "DOP" | "USD",
    customerId: order.customer_id,
    soldVehicleId: order.vehicle_id ?? undefined,
    exchangeRate: order.exchange_rate ? Number(order.exchange_rate) : null,
    today: santoDomingoDate(),
    requireEnabled: true
  });
  if (!parsed.ok) return { error: parsed.error };
  if (!parsed.tradeIn) return { error: "Completa los datos de la permuta." };

  const { error } = await createSupabaseAdminClient().rpc("register_sale_trade_in", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_order_id: order.id,
    p_trade_in: parsed.tradeIn as unknown as Json
  });
  if (error) return { error: tradeInErrorMessage(error) };

  const { data: tradeInRow } = await supabase
    .from("sale_trade_ins")
    .select("vehicle_id")
    .eq("sale_order_id", order.id)
    .eq("dealer_id", dealerId)
    .eq("status", "active")
    .maybeSingle();
  await logAudit({
    action: "update",
    entity: "sale_order",
    entityId: order.id,
    meta: { trade_in: "registered", applied_amount: parsed.tradeIn.applied_amount },
    dealerId
  });
  revalidatePath(`/sales/${order.id}`);
  revalidatePath("/sales");
  if (order.vehicle_id) revalidateVehicle(order.vehicle_id);
  if (tradeInRow?.vehicle_id) revalidateVehicle(tradeInRow.vehicle_id);
  if (!order.vehicle_id && !tradeInRow?.vehicle_id) revalidatePath("/inventory");
  revalidatePath("/purchases");
  return { success: "Permuta registrada y vinculada a la orden." };
});

export const voidSaleTradeInAction = withPermission("sales.trade_in", async (formData: FormData, dealerId: string, userId: string): Promise<ActionResult> => {
  const orderId = String(formData.get("order_id") ?? "").trim();
  const reason = String(formData.get("void_reason") ?? "").trim();
  if (!z.uuid().safeParse(orderId).success) {
    return { error: "Orden de venta inválida." };
  }
  if (reason.length < 5 || reason.length > 300) {
    return { error: "Indica un motivo de anulación entre 5 y 300 caracteres." };
  }

  const supabase = await createSupabaseServerClient();
  const [{ data: order }, { data: tradeIn }] = await Promise.all([
    supabase.from("sale_orders").select("vehicle_id").eq("id", orderId).eq("dealer_id", dealerId).maybeSingle(),
    supabase.from("sale_trade_ins").select("vehicle_id").eq("sale_order_id", orderId).eq("dealer_id", dealerId).eq("status", "active").maybeSingle()
  ]);
  const { error } = await createSupabaseAdminClient().rpc("void_sale_trade_in", {
    p_dealer_id: dealerId,
    p_actor_id: userId,
    p_order_id: orderId,
    p_reason: reason
  });
  if (error) return { error: tradeInErrorMessage(error) };

  await logAudit({
    action: "update",
    entity: "sale_order",
    entityId: orderId,
    meta: { trade_in: "void", reason },
    dealerId
  });
  revalidatePath(`/sales/${orderId}`);
  revalidatePath("/sales");
  if (order?.vehicle_id) revalidateVehicle(order.vehicle_id);
  if (tradeIn?.vehicle_id) revalidateVehicle(tradeIn.vehicle_id);
  if (!order?.vehicle_id && !tradeIn?.vehicle_id) revalidatePath("/inventory");
  revalidatePath("/purchases");
  return { success: "Permuta anulada y saldos actualizados." };
});
