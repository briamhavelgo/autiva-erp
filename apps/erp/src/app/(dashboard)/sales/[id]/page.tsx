import Link from "next/link";
import { notFound } from "next/navigation";
import { requireActiveDealer } from "@autiva/auth";
import { createSupabaseServerClient, decryptPii } from "@autiva/database";
import { createSupabaseAdminClient } from "@autiva/database/supabase-admin";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, HelpTooltip } from "@autiva/ui/components";
import { ArrowLeft, FileText } from "lucide-react";
import { cn } from "@autiva/ui/lib/utils";
import {
  resolveOperationContextFromPersistedOrder,
  type PersistedDbTemplateRule
} from "@/lib/document-process-rules";
import { loadSaleDocumentOrderData, resolveApplicableTradeInRequirements } from "@/lib/sale-document-compliance";
import { COMMISSION_STATUS_LABELS, fmtMoney, fmtMoneyDecimal, fmtDate, ORDER_STATUS_LABELS, ORDER_STATUS_VARIANTS } from "@/lib/format";
import { financingLegLabel } from "@/lib/financing-legs";
import { buildCrmLeadHref } from "@/lib/lead-quote-handoff";
import { chargeModeLabel } from "@/lib/closing-charges";
import { canReadDocuments } from "@/lib/permissions";
import { getPermissions } from "@/lib/user-permissions";
import { canAuthorizeDelivery } from "@/lib/sale-delivery";
import { saleAgreementTypeLabel } from "@/lib/sale-agreements";
import { buildSaleDocumentVariables, buildStructuredFingerprintData } from "@/lib/sale-document-data";
import { groupSaleOrderFees } from "@/lib/sale-fee-presentation";
import { OrderActions } from "./order-actions";
import { ExchangeRateMetaForm } from "./exchange-rate-meta-form";
import { exchangeRateMetaIncomplete, exchangeRateSourceLabel } from "@/lib/exchange-rate-meta";
import { SaleDocumentsPanel } from "./documents-panel";
import { SaleDeliveryPanel, type DeliveryView, type PendingAgreementView } from "./delivery-panel";
import { SaleDeliveryConduceCard, type DeliveryConduceView } from "./delivery-conduce-card";
import { SaleTradeInPanel, type TradeInRecordView } from "./trade-in-panel";
import { SaleAgreementsPanel } from "@/components/sale-agreements-panel";
import { JournalLinkPanel } from "@/components/journal-link-panel";
import { SaleIssuedDocumentsPanel } from "@/components/sale-issued-documents-panel";
import { CustomerAttachmentsSection } from "@/components/customer-attachments-section";
import { buildOrderChecklists, pendingByStage } from "@/lib/sale-document-checklist";

const FLOW = ["draft", "confirmed", "invoiced", "delivered"] as const;
const FEE_LABELS: Record<string, string> = { placa: "Primera Placa", marbete: "Marbete", co2: "Emisiones CO2" };
const STEP_HELP: Record<(typeof FLOW)[number], string> = {
  draft: "Borrador: la orden reserva el vehículo y registra el cobro inicial. Para avanzar, completa y aprueba los documentos de la etapa Confirmar.",
  confirmed: "Confirmada: la orden está confirmada. Completa y aprueba los documentos de la etapa Facturar y emite la factura NCF.",
  invoiced: "Facturada: la factura ya tiene NCF y el vehículo queda vendido. Registra los datos de entrega y hazlos autorizar por un administrador.",
  delivered: "Entregada: la entrega fue autorizada por un administrador; el vehículo y el conduce quedan cerrados."
};

function OrderStepper({ status }: { status: string }) {
  const idx = FLOW.indexOf(status as (typeof FLOW)[number]);
  if (status === "cancelled") {
    return (
      <Badge variant="destructive" className="px-3 py-1">Orden cancelada</Badge>
    );
  }
  return (
    <div className="flex items-center gap-0">
      {FLOW.map((step, i) => (
        <div key={step} className="flex items-center">
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full border text-xs font-semibold",
                i <= idx
                  ? "border-transparent bg-brand text-brand-foreground"
                  : "border-border bg-muted text-muted-foreground"
              )}
            >
              {i + 1}
            </span>
            <span className={cn("text-sm", i <= idx ? "font-medium text-foreground" : "text-muted-foreground")}>
              {ORDER_STATUS_LABELS[step]}
            </span>
            <HelpTooltip text={STEP_HELP[step]} />
          </div>
          {i < FLOW.length - 1 ? (
            <div className={cn("mx-2 h-px w-6", i < idx ? "bg-brand" : "bg-border")} />
          ) : null}
        </div>
      ))}
    </div>
  );
}

export default async function OrderDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await requireActiveDealer();
  const permissions = await getPermissions();
  const dealerId = session.profile.dealer_id!;
  const supabase = await createSupabaseServerClient();

  const { data: order } = await supabase
    .from("sale_orders")
    .select("*, customers!sale_orders_same_dealer_customer_fkey(*), vehicles!sale_orders_same_dealer_vehicle_fkey(id, make, model, year, vin, stock_no, color, mileage, plate, vehicle_type, source), leads(name), profiles!sale_orders_salesperson_id_fkey(full_name), commissions(rate, amount, status)")
    .eq("id", id)
    .eq("dealer_id", dealerId)
    .maybeSingle();
  if (!order) notFound();
  const admin = createSupabaseAdminClient();
  const { data: modalityResolution, error: modalityResolutionError } = await admin.rpc("resolve_sale_document_modalities", {
    p_order_id: order.id,
    p_dealer_id: dealerId
  });
  const modalityPayload = modalityResolution && typeof modalityResolution === "object" && !Array.isArray(modalityResolution)
    ? modalityResolution as { modalities?: unknown }
    : null;
  const modalities = Array.isArray(modalityPayload?.modalities)
    && modalityPayload.modalities.length > 0
    && modalityPayload.modalities.every((modality): modality is string =>
      ["financing", "bank", "bank_cash", "bank_additional"].includes(String(modality))
    )
    ? modalityPayload.modalities
    : null;
  if (modalityResolutionError || !modalities) {
    throw new Error("No se pudo resolver la modalidad documental de la venta.");
  }

  const [{ data: invoice }, { data: initialPayment }, { data: movements }, { data: saleDocuments }, { data: feeLines }, { data: tradeInRows }, { data: dealerRow }, { data: artifactRows }, { data: activeTemplates }, { data: complianceRows }, { data: creditorRow }, { data: activePayments }, { data: financingLegs }, { data: closingChargeRows }] = await Promise.all([
    supabase.from("invoices").select("id, ncf, invoice_no, total, status").eq("order_id", id).maybeSingle(),
    admin.from("payments").select("id, amount, currency, method, date, record_status, void_reason").eq("dealer_id", dealerId).eq("sale_order_id", id).maybeSingle(),
    admin.from("transactions").select("cash_box_id, bank_account_id, cash_boxes(name), bank_accounts(name)").eq("dealer_id", dealerId).eq("sale_order_id", id).order("created_at", { ascending: false }).limit(1),
    supabase.from("documents").select("id, name, mime, size, created_at, sale_document_code, version, is_current, review_status, review_notes, is_signed_copy, is_external_evidence, artifact_id").eq("dealer_id", dealerId).eq("sale_order_id", id).order("created_at", { ascending: false }),
    supabase.from("sale_order_fees").select("concept, amount, base_amount, currency, mode").eq("dealer_id", dealerId).eq("sale_order_id", id).order("sort_order"),
    supabase
      .from("sale_trade_ins")
      .select("*, vehicles!sale_trade_ins_same_dealer_vehicle_fkey(id, stock_no, vin, make, model, year, status, plate, vehicle_type, color, mileage), customers!sale_trade_ins_same_dealer_owner_fkey(id, full_name), purchase_orders!sale_trade_ins_same_dealer_po_fkey(id, po_no, status, total, currency, dealer_invoice_no)")
      .eq("sale_order_id", id)
      .order("created_at", { ascending: false }),
    supabase.from("dealers").select("name, legal_name, legal_representative, rnc, address, phone, email, default_warranty_days, default_warranty_months, default_warranty_mileage, default_warranty_coverage").eq("id", dealerId).maybeSingle(),
    supabase.from("sale_document_artifacts").select("id, document_code, version_no, generated_at, snapshot").eq("dealer_id", dealerId).eq("sale_order_id", id).order("version_no", { ascending: false }),
    supabase.from("document_templates").select("id, code, name, scope, status, family, process_code, fulfillment_mode, rules").or(`and(scope.eq.global,dealer_id.is.null),dealer_id.eq.${dealerId}`),
    supabase.from("sale_document_compliance").select("document_code, status, review_status, review_notes, is_stale, latest_artifact_id, signed_document_id").eq("dealer_id", dealerId).eq("sale_order_id", id),
    order.financing_institution_id
      ? supabase.from("dealer_financial_entities").select("name, rnc").eq("id", order.financing_institution_id).eq("dealer_id", dealerId).maybeSingle()
      : Promise.resolve({ data: null }),
    supabase.from("payments").select("amount, currency, method, date, record_status").eq("dealer_id", dealerId).eq("sale_order_id", id).eq("record_status", "active"),
    supabase.from("sale_order_financing_legs").select("id, position, creditor_kind, entity_name, principal, annual_rate, term_months").eq("dealer_id", dealerId).eq("sale_order_id", id).order("position"),
    supabase.from("sale_order_financing_leg_charges").select("leg_id, concept, mode, interest_on_charge, total_amount, tax_amount, beneficiary_kind, beneficiary_name, waiver_cost_borne_by").eq("dealer_id", dealerId).eq("sale_order_id", id).order("position")
  ]);
  const { data: activePolicies } = await supabase
    .from("sale_document_policies")
    .select("id, modality, version")
    .eq("dealer_id", dealerId)
    .eq("status", "active")
    .in("modality", modalities);
  const { data: policyRequirements } = (activePolicies ?? []).length > 0
    ? await supabase
        .from("sale_document_policy_requirements")
        .select("policy_id, stage, document_code")
        .eq("dealer_id", dealerId)
        .in("policy_id", (activePolicies ?? []).map((policy) => policy.id))
    : { data: [] as Array<{ policy_id: string; stage: string; document_code: string }> };
  const policyIds = (activePolicies ?? []).map((policy) => policy.id);
  const { data: policyExceptions, error: policyExceptionsError } = policyIds.length > 0
    ? await admin
        .from("sale_document_exceptions")
        .select("id, policy_id, modality, stage, document_code, reason, actor_profile_id, created_at")
        .eq("dealer_id", dealerId)
        .eq("sale_order_id", order.id)
        .in("policy_id", policyIds)
      : { data: [], error: null };
  // Cotización de origen: se lee con el cliente de servidor porque el rol de la venta puede no ser del CRM.
  const { data: originQuote } = order.lead_quote_id
    ? await admin.from("lead_vehicle_quotes").select("id, quote_no, lead_id").eq("dealer_id", dealerId).eq("id", order.lead_quote_id).maybeSingle()
    : { data: null };
  const loadedOrderData = await loadSaleDocumentOrderData(admin, dealerId, id);
  const canManageExceptions = permissions.has("sales.document_exceptions");
  const dbTemplates: PersistedDbTemplateRule[] = (activeTemplates ?? []).map((t) => ({
    code: t.code,
    name: t.name,
    scope: t.scope,
    status: t.status,
    family: t.family,
    process_code: t.process_code,
    fulfillment_mode: t.fulfillment_mode,
    rules: (t.rules ?? {}) as Record<string, unknown>
  }));
  const initialOperationContext = resolveOperationContextFromPersistedOrder({
    saleType: order.sale_type,
    financedAmount: Number(order.financed_amount),
    dealerFinancedAmount: Number(order.dealer_financed_amount ?? 0),
    financingInstitution: order.financing_institution,
    vehicleSource: order.vehicles?.source,
    hasTradeIn: (tradeInRows ?? []).some((row) => row.status === "active"),
    tradeInSettlementMode: (tradeInRows ?? []).find((row) => row.status === "active")?.settlement_mode,
    tradeInHasPendingLoan: Boolean((tradeInRows ?? []).find((row) => row.status === "active")?.has_pending_loan),
    hasActiveDeposits:
      Number(order.down_payment ?? 0) > 0 ||
      (loadedOrderData?.activePaymentsCount ?? (activePayments ?? []).length) > 0,
    persistedContext: (order.operation_context ?? {}) as Record<string, unknown>
  });
  const activeTradeInRequirements = resolveApplicableTradeInRequirements(dbTemplates, {
    ...initialOperationContext,
    paymentMode: modalities.includes("bank") ? "bank" : initialOperationContext.paymentMode
  });
  const documentChecklists = buildOrderChecklists({
    modalities,
    policies: (activePolicies ?? []).map((policy) => ({
      id: policy.id,
      modality: policy.modality,
      version: policy.version,
      requirements: (policyRequirements ?? []).filter((row) => row.policy_id === policy.id)
    })),
    documents: saleDocuments ?? [],
    exceptions: policyExceptions ?? [],
    hasTradeIn: (tradeInRows ?? []).some((row) => row.status === "active"),
    activeTradeInRequirements,
    hasDiscount: Boolean((order.operation_context as Record<string, unknown> | null)?.has_discount)
  });
  const documentPendingStages = pendingByStage(documentChecklists);
  const visibleDocumentChecklists = canManageExceptions
    ? documentChecklists
    : documentChecklists.map((checklist) => ({
        ...checklist,
        items: checklist.items.map((item) => ({ ...item, exceptions: [] }))
      }));

  const templateIds = (activeTemplates ?? []).map((t) => t.id);
  const { data: approvedVersions } = templateIds.length > 0
    ? await supabase
        .from("document_template_versions")
        .select("template_id, dealer_id, variables")
        .in("template_id", templateIds)
        .eq("status", "approved")
        .is("retired_at", null)
    : { data: [] };

  const templateRequiredVars: Record<string, string[]> = {};
  for (const tpl of activeTemplates ?? []) {
    if (tpl.scope !== "global") continue;
    const globalVer = (approvedVersions ?? []).find((v) => v.template_id === tpl.id && v.dealer_id === null);
    const req = globalVer && typeof globalVer.variables === "object" && globalVer.variables && !Array.isArray(globalVer.variables)
      ? (globalVer.variables as { required?: unknown }).required
      : null;
    if (Array.isArray(req)) {
      templateRequiredVars[tpl.code] = req.map(String);
    }
  }
  for (const tpl of activeTemplates ?? []) {
    if (tpl.scope !== "dealer") continue;
    const dealerVer = (approvedVersions ?? []).find((v) => v.template_id === tpl.id && v.dealer_id === dealerId);
    const req = dealerVer && typeof dealerVer.variables === "object" && dealerVer.variables && !Array.isArray(dealerVer.variables)
      ? (dealerVer.variables as { required?: unknown }).required
      : null;
    if (Array.isArray(req)) {
      templateRequiredVars[tpl.code] = req.map(String);
    }
  }
  const [{ data: deliveryRow }, { data: pendingAgreementRows }, { data: conduceRow }] = await Promise.all([
    supabase
      .from("sale_deliveries")
      .select("delivered_at, odometer_km, received_by, vehicle_condition, accessories, keys_count, documents_delivered, pending_commitments, authorized_at, profiles!sale_deliveries_authorized_by_fkey(full_name)")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", id)
      .maybeSingle(),
    // Los acuerdos los protege el CRM: sin rol o plan para verlos la lista llega vacía.
    supabase
      .from("sale_agreements")
      .select("id, agreement_type, description, committed_date")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", id)
      .eq("status", "pending")
      .order("committed_date"),
    supabase
      .from("vehicle_exits")
      .select("id, conduce_no, returned_at, signed_at")
      .eq("dealer_id", dealerId)
      .eq("sale_order_id", id)
      .is("voided_at", null)
      .maybeSingle()
  ]);
  const conduceView: DeliveryConduceView | null = conduceRow
    ? { id: conduceRow.id, conduce_no: conduceRow.conduce_no, delivered: Boolean(conduceRow.returned_at), signed: Boolean(conduceRow.signed_at) }
    : null;
  const deliveryView: DeliveryView | null = deliveryRow
    ? {
        delivered_at: deliveryRow.delivered_at,
        odometer_km: deliveryRow.odometer_km,
        received_by: deliveryRow.received_by,
        vehicle_condition: deliveryRow.vehicle_condition,
        accessories: deliveryRow.accessories,
        keys_count: deliveryRow.keys_count,
        documents_delivered: deliveryRow.documents_delivered,
        pending_commitments: deliveryRow.pending_commitments,
        authorized_at: deliveryRow.authorized_at,
        authorized_by_name: deliveryRow.profiles?.full_name ?? null
      }
    : null;
  const pendingAgreementViews: PendingAgreementView[] = (pendingAgreementRows ?? []).map((agreement) => ({
    id: agreement.id,
    type_label: saleAgreementTypeLabel(agreement.agreement_type),
    description: agreement.description,
    committed_date: fmtDate(agreement.committed_date)
  }));
  const feeGroups = groupSaleOrderFees(feeLines ?? []);
  const mappedTradeIns: TradeInRecordView[] = (tradeInRows ?? []).map((row) => ({
    id: row.id,
    vehicle_id: row.vehicle_id,
    owner_id: row.owner_id,
    owner_authorization_ref: row.owner_authorization_ref,
    purchase_order_id: row.purchase_order_id,
    acquisition_doc_ref: row.acquisition_doc_ref,
    agreed_value: Number(row.agreed_value),
    currency: row.currency as "DOP" | "USD",
    exchange_rate: row.exchange_rate !== null ? Number(row.exchange_rate) : null,
    applied_amount: Number(row.applied_amount),
    received_at: row.received_at,
    notes: row.notes,
    status: row.status,
    void_reason: row.void_reason,
    voided_at: row.voided_at,
    vehicle: row.vehicles ?? null,
    owner: row.customers ?? null,
    purchase_order: row.purchase_orders ?? null
  }));
  const activeTradeIn = mappedTradeIns.find((row) => row.status === "active") ?? null;
  const voidedTradeIns = mappedTradeIns.filter((row) => row.status === "void");
  const canEditSales = permissions.has("sales.documents");
  const canEditTradeIn = permissions.has("sales.trade_in");
  const canRegisterTradeIn = canEditTradeIn && (order.status === "draft" || order.status === "confirmed") && !activeTradeIn;

  const [{ data: resaleOrder }, { data: tradeInCustomers }, { data: tradeInCandidates }, { data: activeTradeInVehicles }, { data: openVehicleOrders }] = await Promise.all([
    activeTradeIn
      ? supabase
        .from("sale_orders")
        .select("id, order_no, status")
        .eq("dealer_id", dealerId)
        .eq("vehicle_id", activeTradeIn.vehicle_id)
        .neq("id", order.id)
        .neq("status", "cancelled")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle()
      : Promise.resolve({ data: null }),
    canRegisterTradeIn
      ? supabase.from("customers").select("id, full_name").order("full_name")
      : Promise.resolve({ data: [] }),
    canRegisterTradeIn
      ? admin
        .from("vehicles")
        .select("id, stock_no, vin, make, model, year, purchase_price, purchase_currency, dealer_invoice_no")
        .eq("dealer_id", dealerId)
        .eq("source", "trade_in")
        .in("status", ["in_stock", "available"])
        .order("created_at", { ascending: false })
      : Promise.resolve({ data: [] }),
    canRegisterTradeIn
      ? admin.from("sale_trade_ins").select("vehicle_id").eq("dealer_id", dealerId).eq("status", "active")
      : Promise.resolve({ data: [] }),
    canRegisterTradeIn
      ? admin.from("sale_orders").select("vehicle_id").eq("dealer_id", dealerId).neq("status", "cancelled").not("vehicle_id", "is", null)
      : Promise.resolve({ data: [] })
  ]);

  const blockedTradeInIds = new Set([
    ...(activeTradeInVehicles ?? []).map((row) => row.vehicle_id),
    ...(openVehicleOrders ?? []).map((row) => row.vehicle_id).filter((vehicleId): vehicleId is string => Boolean(vehicleId))
  ]);
  const eligibleTradeInVehicles = (tradeInCandidates ?? [])
    .filter((v) => !blockedTradeInIds.has(v.id) && v.id !== order.vehicle_id)
    .map((v) => ({
      id: v.id,
      label: `${v.stock_no} · ${v.make} ${v.model} ${v.year ?? ""} (${v.vin})`,
      purchase_price: v.purchase_price,
      purchase_currency: v.purchase_currency,
      dealer_invoice_no: v.dealer_invoice_no
    }));
  const initialMovement = movements?.[0];
  const initialPaymentMethodLabels: Record<string, string> = {
    cash: "Efectivo",
    transfer: "Transferencia",
    card: "Tarjeta",
    check: "Cheque"
  };
  const initialPaymentDestination = initialMovement?.cash_boxes?.name
    ? `Caja: ${initialMovement.cash_boxes.name}`
    : initialMovement?.bank_accounts?.name
      ? `Cuenta: ${initialMovement.bank_accounts.name}`
      : null;

  let customerDocument = "";
  try {
    if (order.customers?.cedula_enc) customerDocument = `Cédula No. ${decryptPii(order.customers.cedula_enc)}`;
    else if (order.customers?.rnc_enc) customerDocument = `RNC No. ${decryptPii(order.customers.rnc_enc)}`;
  } catch {
    customerDocument = "";
  }

  const paymentsSummary = (activePayments ?? [])
    .map((p) => `${p.date}: ${p.currency} ${Number(p.amount).toLocaleString("es-DO")} (${p.method})`)
    .join("; ");

  const activeTradeInRow = (tradeInRows ?? []).find((row) => row.status === "active") ?? null;
  const tradeInRecord = activeTradeInRow;
  const tradeInVehicle = activeTradeInRow?.vehicles ?? null;
  const tradeInOwner = activeTradeInRow?.customers ?? null;

  const knownVariables =
    loadedOrderData?.variables ??
    buildSaleDocumentVariables({
      order: {
        ...order,
        operation_context: (order.operation_context ?? {}) as Record<string, unknown>
      },
      chargeableFeesTotal: feeGroups.chargeableTotal,
      dealer: dealerRow ?? { name: "Dealer" },
      creditor: creditorRow,
      customer: {
        full_name: order.customers?.full_name ?? "Cliente",
        document: customerDocument,
        nationality: order.customers?.nationality,
        civil_status: order.customers?.civil_status,
        address: order.customers?.address,
        phone: order.customers?.phone,
        email: order.customers?.email
      },
      vehicle: order.vehicles,
      salespersonName: order.profiles?.full_name ?? null,
      tradeIn: tradeInRecord
        ? {
            vehicleMake: tradeInVehicle?.make,
            vehicleModel: tradeInVehicle?.model,
            vehicleYear: tradeInVehicle?.year,
            vehicleVin: tradeInVehicle?.vin,
            vehiclePlate: tradeInVehicle?.plate,
            vehicleColor: tradeInVehicle?.color,
            vehicleType: tradeInVehicle?.vehicle_type,
            vehicleMileage: tradeInVehicle?.mileage,
            ownerName: tradeInOwner?.full_name,
            agreedValue: Number(tradeInRecord.agreed_value),
            currency: tradeInRecord.currency
          }
        : null,
      delivery: deliveryRow,
      paymentsSummary
    });

  const fingerprintData =
    loadedOrderData?.structuredFingerprintData ??
    buildStructuredFingerprintData({
      order: {
        ...order,
        operation_context: (order.operation_context ?? {}) as Record<string, unknown>
      },
      chargeableFeesTotal: feeGroups.chargeableTotal,
      dealer: dealerRow ?? { name: "Dealer" },
      creditor: creditorRow,
      customer: {
        full_name: order.customers?.full_name ?? "Cliente",
        document: customerDocument,
        nationality: order.customers?.nationality,
        civil_status: order.customers?.civil_status,
        address: order.customers?.address
      },
      vehicle: order.vehicles
    });
  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between">
        <div>
          <Link
            href="/sales"
            className="mb-1.5 inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Volver a ventas
          </Link>
          <h1 className="text-2xl font-semibold">Orden {order.order_no}</h1>
          <p className="text-sm text-muted-foreground">
            {fmtDate(order.sale_date)} · {order.customers?.full_name ?? "Sin cliente"}
          </p>
        </div>
        <Badge variant={(ORDER_STATUS_VARIANTS[order.status] ?? "outline") as never}>{ORDER_STATUS_LABELS[order.status]}</Badge>
      </div>

      <OrderStepper status={order.status} />

      <OrderActions
        orderId={order.id}
        status={order.status}
        ncfType={order.ncf_type}
        pendingStages={documentPendingStages}
      />

      <SaleDeliveryPanel
        orderId={order.id}
        status={order.status}
        delivery={deliveryView}
        canEdit={permissions.has("sales.delivery")}
        canAuthorize={canAuthorizeDelivery(session.profile.role)}
        pendingAgreements={pendingAgreementViews}
        nowIso={new Date().toISOString()}
      />

      <SaleDeliveryConduceCard
        orderId={order.id}
        status={order.status}
        conduce={conduceView}
        canEdit={permissions.has("sales.delivery")}
      />

      <div className="grid min-w-0 gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              Detalle
              <HelpTooltip text="Resumen económico y comercial de la orden: vehículo, precio, conceptos, tasa de cambio, cobros y financiamiento." />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <p className="flex justify-between"><span className="text-muted-foreground">Vehículo</span>
              <span>{order.vehicles ? `${order.vehicles.make} ${order.vehicles.model} ${order.vehicles.year ?? ""}` : "-"}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">VIN</span>
              <span className="font-mono text-xs">{order.vehicles?.vin ?? "-"}</span></p>
            <p className="flex justify-between"><span className="text-muted-foreground">Precio vehículo</span>
              <b>{fmtMoney(order.sale_price, order.sale_currency)}</b></p>
            {order.sale_currency === "USD" ? (
              <div className="space-y-1 rounded-lg border p-3">
                <p className="flex justify-between"><span className="inline-flex items-center gap-1 text-muted-foreground">
                  Tasa de cambio (USD→DOP)
                  <HelpTooltip text="Tasa usada para convertir los importes en USD a DOP. Para facturar, la orden necesita la fecha y la fuente de la tasa; al facturar queda fijada." />
                </span>
                  <b>{Number(order.exchange_rate) > 0 ? `RD$ ${Number(order.exchange_rate).toFixed(4)}` : "Sin tasa"}</b></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Fecha de la tasa</span>
                  <span>{order.exchange_rate_date ? fmtDate(order.exchange_rate_date) : "Sin registrar"}</span></p>
                <p className="flex justify-between"><span className="text-muted-foreground">Fuente de la tasa</span>
                  <span>{exchangeRateSourceLabel(order.exchange_rate_source)}</span></p>
                {order.status === "invoiced" || order.status === "delivered" ? (
                  <p className="text-xs text-muted-foreground">La tasa quedó fijada al facturar y no se puede modificar.</p>
                ) : null}
                {(order.status === "draft" || order.status === "confirmed")
                  && permissions.has("sales.edit_context")
                  && exchangeRateMetaIncomplete({ rate: order.exchange_rate, date: order.exchange_rate_date, source: order.exchange_rate_source }) ? (
                  <ExchangeRateMetaForm orderId={order.id} />
                ) : null}
              </div>
            ) : null}
            {feeGroups.chargeable.map((fee) => (
              <p key={`chargeable-${fee.concept}`} className="flex justify-between"><span className="text-muted-foreground">{FEE_LABELS[fee.concept] ?? fee.concept}</span>
                <span>{fmtMoney(fee.amount, fee.currency)} · Cobrable</span></p>
            ))}
            {feeGroups.nonChargeable.length > 0 ? (
              <div className="rounded-lg border border-dashed p-3 text-muted-foreground">
                <p className="font-medium text-foreground">Conceptos no cobrables</p>
                <p className="text-xs">Solo informan el cálculo; no suman al total de la orden.</p>
                {feeGroups.nonChargeable.map((fee) => (
                  <p key={`non-chargeable-${fee.concept}`} className="flex justify-between gap-3">
                    <span>{FEE_LABELS[fee.concept] ?? fee.concept} · {fee.modeLabel}</span>
                    <span>{fmtMoney(fee.amount, fee.currency)}</span>
                  </p>
                ))}
              </div>
            ) : null}
            {feeGroups.legacyPending.length > 0 ? (
              <div className="sale-warning rounded-lg border p-3">
                <p className="font-medium">Cargo legacy pendiente de clasificación</p>
                <p className="text-xs">El importe histórico se conserva y no se recalcula; requiere clasificación antes de una nueva emisión.</p>
                {feeGroups.legacyPending.map((fee) => (
                  <p key={`legacy-${fee.concept}`} className="flex justify-between gap-3">
                    <span>{FEE_LABELS[fee.concept] ?? fee.concept}</span>
                    <span>{fmtMoney(fee.amount, fee.currency)}</span>
                  </p>
                ))}
              </div>
            ) : null}

            <div className="rounded-lg bg-muted/50 p-3 space-y-1.5 border my-2">
              <p className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-medium">{fmtMoney(order.subtotal || Math.round(((order.sale_price / 1.18) + (order.placa_amount || 0) + (order.marbete_amount || 0) + (order.co2_amount || 0)) * 100) / 100, order.sale_currency)}</span>
              </p>
              <p className="flex justify-between text-muted-foreground">
                <span>ITBIS (18%)</span>
                <span className="font-medium">{fmtMoney(order.itbis || Math.round(((order.sale_price / 1.18) * 0.18) * 100) / 100, order.sale_currency)}</span>
              </p>
              <p className="flex justify-between font-bold text-base border-t pt-1.5 text-foreground">
                <span>Total Orden</span>
                <span className="text-brand">{fmtMoney(order.total || Math.round((order.sale_price + (order.placa_amount || 0) + (order.marbete_amount || 0) + (order.co2_amount || 0)) * 100) / 100, order.sale_currency)}</span>
              </p>
            </div>

            {order.financing_institution && (financingLegs ?? []).length === 0 ? (
              <p className="flex justify-between"><span className="text-muted-foreground">Institución financiera</span>
                <span>{order.financing_institution}</span></p>
            ) : null}
            {order.bank_origin_destination ? (
              <p className="flex justify-between"><span className="text-muted-foreground">Banco origen/destino</span>
                <span>{order.bank_origin_destination}</span></p>
            ) : null}
            {Number(order.trade_in_amount ?? 0) > 0 ? (
              <p className="flex justify-between"><span className="text-muted-foreground">Permuta aplicada</span>
                <span>{fmtMoney(order.trade_in_amount, order.sale_currency)}</span></p>
            ) : null}
            {order.sale_type === "financed" ? (
              <>
                <p className="flex justify-between"><span className="text-muted-foreground">Cuota inicial</span>
                  <span>{fmtMoney(order.down_payment, order.sale_currency)}</span></p>
                {(financingLegs ?? []).length > 0 ? (financingLegs ?? []).map((leg) => {
                  const legCharges = (closingChargeRows ?? []).filter((charge) => charge.leg_id === leg.id);
                  const financedExtra = legCharges.filter((charge) => charge.mode === "financed").reduce((sum, charge) => sum + Number(charge.total_amount), 0);
                  return (
                    <div key={leg.id} className="space-y-1 rounded-md border-l-2 border-muted pl-3">
                      <p className="flex justify-between gap-4"><span className="font-medium">{financingLegLabel(leg)}</span>
                        <span>{fmtMoney(leg.principal, order.sale_currency)}{leg.term_months > 0 ? ` · ${leg.term_months} meses @ ${leg.annual_rate}%` : ""}</span></p>
                      {legCharges.map((charge, index) => (
                        <p key={`${leg.id}-${index}`} className="flex justify-between gap-4 text-xs">
                          <span className="text-muted-foreground">Gasto de cierre · {charge.concept}{charge.beneficiary_kind === "third_party" && charge.beneficiary_name ? ` (${charge.beneficiary_name})` : ""}</span>
                          <span>{fmtMoneyDecimal(charge.total_amount, order.sale_currency)} · {chargeModeLabel(charge)}{Number(charge.tax_amount) > 0 ? ` · ITBIS ${fmtMoneyDecimal(charge.tax_amount, order.sale_currency)}` : ""}</span>
                        </p>
                      ))}
                      {financedExtra > 0 ? (
                        <p className="flex justify-between gap-4 text-xs font-medium">
                          <span className="text-muted-foreground">Capital a amortizar con gastos financiados</span>
                          <span>{fmtMoneyDecimal(Number(leg.principal) + financedExtra, order.sale_currency)}</span>
                        </p>
                      ) : null}
                    </div>
                  );
                }) : (
                <p className="flex justify-between"><span className="text-muted-foreground">Financiamiento bancario</span>
                  <span>{fmtMoney(Math.max(0, Number(order.financed_amount) - Number(order.dealer_financed_amount ?? 0)), order.sale_currency)} · {order.term_months} meses @ {order.interest_rate}%</span></p>
                )}
                {(financingLegs ?? []).length === 0 && Number(order.dealer_financed_amount ?? 0) > 0 ? (
                  <p className="flex justify-between"><span className="text-muted-foreground">Financiamiento directo dealer</span>
                    <span>{fmtMoney(order.dealer_financed_amount, order.sale_currency)} · {order.dealer_term_months} meses @ {order.dealer_interest_rate}%</span></p>
                ) : null}
              </>
            ) : null}
            <p className="flex justify-between"><span className="inline-flex items-center gap-1 text-muted-foreground">
              Tipo de venta
              <HelpTooltip text="Indica si la venta es al contado o financiada y qué tipo de NCF le corresponde." />
            </span>
              <span>{order.sale_type === "cash" ? "Contado" : "Financiamiento"}{order.ncf_type ? ` · NCF ${order.ncf_type}` : ""}</span></p>
            {Number(order.down_payment) > 0 ? (
              <div className="mt-3 rounded-lg border bg-muted/30 p-3">
                <p className="flex items-center gap-1 font-medium">
                  Cobro de la cuota inicial
                  <HelpTooltip text="Pago inicial registrado al crear la orden; muestra el método, la fecha y la caja o cuenta donde ingresó." />
                </p>
                {initialPayment ? (
                  <div className="mt-1 space-y-1 text-muted-foreground">
                    <p className="flex justify-between gap-3">
                      <span>{initialPayment.record_status === "active" ? "Registrado" : "Anulado"}</span>
                      <span className={initialPayment.record_status === "active" ? "text-foreground" : "line-through"}>
                        {fmtMoney(initialPayment.amount, initialPayment.currency)}
                      </span>
                    </p>
                    <p className="flex justify-between gap-3">
                      <span>{initialPaymentMethodLabels[initialPayment.method] ?? initialPayment.method}</span>
                      <span>{fmtDate(initialPayment.date)}</span>
                    </p>
                    {initialPaymentDestination ? <p>{initialPaymentDestination}</p> : null}
                    {initialPayment.void_reason ? <p>Motivo: {initialPayment.void_reason}</p> : null}
                  </div>
                ) : <p className="mt-1 text-muted-foreground">No consta un cobro inicial asociado a esta orden.</p>}
              </div>
            ) : null}
            <p className="flex justify-between"><span className="inline-flex items-center gap-1 text-muted-foreground">
              Vendedor
              <HelpTooltip text="Vendedor asignado a la orden; se usa para calcular la comisión y para los documentos que lo requieren." />
            </span>
              <span>{order.profiles?.full_name ?? (order.leads?.name ? `Lead: ${order.leads.name}` : "-")}</span></p>
            {originQuote ? (
              <p className="flex justify-between"><span className="inline-flex items-center gap-1 text-muted-foreground">
                Cotización de origen
                <HelpTooltip text="Cotización del CRM que dio origen a esta orden de venta." />
              </span>
                <a
                  className="font-mono text-xs underline underline-offset-2"
                  href={buildCrmLeadHref(process.env.NEXT_PUBLIC_CRM_URL ?? "http://localhost:3001", originQuote.lead_id)}
                  target="_blank"
                  rel="noreferrer"
                >
                  {originQuote.quote_no}
                </a>
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              Factura y contrato
              <HelpTooltip text="Factura NCF emitida para la orden y acceso al contrato de compraventa." />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {invoice ? (
              <div className="rounded-lg border p-3 text-sm">
                <p className="font-medium">{invoice.invoice_no}</p>
                <p className="font-mono text-xs">{invoice.ncf}</p>
                <p className="mt-1">{fmtMoney(invoice.total, order.sale_currency)}</p>
                <Button asChild variant="outline" size="sm" className="mt-2">
                  <Link href={`/invoices/${invoice.id}`}>
                    <FileText />
                    Ver factura
                  </Link>
                </Button>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">Sin factura emitida. Confirma la orden y emite el NCF.</p>
            )}
            {order.vehicles ? (
              <Button asChild variant="outline">
                <Link href={`/contracts/${order.id}`}>
                  <FileText />
                  Ver contrato de compraventa
                </Link>
              </Button>
            ) : null}
            {order.commissions && order.commissions.length > 0 ? (
              <div className="border-t pt-3 text-sm">
                <p className="flex items-center gap-1 font-medium">
                  Comisión vendedor
                  <HelpTooltip text="Comisión calculada sobre la venta según la tasa configurada; el estado indica si está pendiente o pagada." />
                </p>
                <p className="text-muted-foreground">{order.commissions[0]?.rate}% · {fmtMoney(order.commissions[0]?.amount ?? 0, order.sale_currency)} · {COMMISSION_STATUS_LABELS[order.commissions[0]?.status ?? ""] ?? order.commissions[0]?.status}</p>              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <SaleTradeInPanel
        orderId={order.id}
        customerId={order.customer_id}
        orderCurrency={order.sale_currency as "DOP" | "USD"}
        orderStatus={order.status}
        saleType={order.sale_type}
        downPayment={Number(order.down_payment ?? 0)}
        orderTotal={Number(order.total ?? 0)}
        dealerFinancedAmount={Number(order.dealer_financed_amount ?? 0)}
        defaultExchangeRate={order.exchange_rate !== null ? Number(order.exchange_rate) : null}
        canEdit={canEditTradeIn}
        activeTradeIn={activeTradeIn}
        voidedTradeIns={voidedTradeIns}
        resaleOrder={resaleOrder ?? null}
        customers={tradeInCustomers ?? []}
        tradeInVehicles={eligibleTradeInVehicles}
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-1.5">
            Expediente de la venta
            <HelpTooltip text="Documentos, evidencias y excepciones que respaldan esta venta. Cada requisito indica la etapa que bloquea y su estado; los bloqueos impiden confirmar, facturar o entregar." />
          </CardTitle>
        </CardHeader>
        <CardContent>
            <SaleDocumentsPanel
            orderId={order.id}
            orderStatus={order.status}
            canEdit={canEditSales}
            documents={saleDocuments ?? []}
            artifacts={(artifactRows ?? []).map((a) => ({
              id: a.id,
              documentCode: a.document_code,
              versionNo: a.version_no,
              generatedAt: a.generated_at,
              snapshot: (a.snapshot ?? {}) as Record<string, unknown>
            }))}
            complianceRows={complianceRows ?? []}
            dbTemplates={dbTemplates}
            initialContext={initialOperationContext}
            knownVariables={knownVariables}
            fingerprintData={fingerprintData}
              templateRequiredVars={templateRequiredVars}
              checklists={visibleDocumentChecklists}
              pendingStages={documentPendingStages}
              canManageExceptions={canManageExceptions}
              exceptionReadError={Boolean(policyExceptionsError)}
               canReadDocuments={canReadDocuments(session.profile.role)}
            />
        </CardContent>
      </Card>
      {order.customer_id ? <CustomerAttachmentsSection customerId={order.customer_id} role={session.profile.role} readOnly /> : null}
      <SaleIssuedDocumentsPanel orderId={order.id} />
      <SaleAgreementsPanel orderId={order.id} />
      <JournalLinkPanel orderId={order.id} />
    </div>
  );
}
