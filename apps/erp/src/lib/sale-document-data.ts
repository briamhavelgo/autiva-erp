import { computeDocumentFingerprint, type DocumentFingerprintData } from "./document-process-rules";
import { extractTemplateVariables } from "./document-template-studio-shared";
import { buildKycFormVariables, type KycFormInput } from "./kyc-form-variables";

export interface BuildSaleDocumentVariablesInput {
  order: {
    order_no: string;
    sale_date?: string | null;
    delivery_date?: string | null;
    sale_currency: string;
    sale_price: number | string;
    down_payment: number | string;
    financed_amount: number | string;
    dealer_financed_amount?: number | string | null;
    total: number | string;
    financing_institution?: string | null;
    notes?: string | null;
    term_months?: number | null;
    interest_rate?: number | string | null;
    dealer_term_months?: number | null;
    dealer_interest_rate?: number | string | null;
    operation_context?: Record<string, unknown> | null;
    sale_type?: string | null;
  };
  /** Registro de entrega de la venta: llena los datos reales del conduce de entrega. */
  delivery?: SaleDeliveryDocumentInput | null;
  chargeableFeesTotal: number;
  dealer: {
    name: string;
    legal_name?: string | null;
    legal_representative?: string | null;
    rnc?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
    default_warranty_days?: number | null;
    default_warranty_months?: number | null;
    default_warranty_mileage?: number | null;
    default_warranty_coverage?: string | null;
  };
  creditor?: {
    name?: string | null;
    rnc?: string | null;
  } | null;
  customer: {
    full_name: string;
    document?: string;
    nationality?: string | null;
    civil_status?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
  };
  vehicle: {
    make: string;
    model: string;
    year?: number | null;
    color?: string | null;
    vin: string;
    stock_no: string;
    mileage?: number | null;
    plate?: string | null;
    vehicle_type?: string | null;
  } | null;
  salespersonName?: string | null;
  tradeIn?: {
    vehicleMake?: string;
    vehicleModel?: string;
    vehicleYear?: number | null;
    vehicleVin?: string;
    vehiclePlate?: string | null;
    vehicleColor?: string | null;
    vehicleType?: string | null;
    vehicleMileage?: number | null;
    ownerName?: string;
    ownerDocument?: string;
    ownerAddress?: string | null;
    agreedValue?: number;
    currency?: string;
  } | null;
  paymentsSummary?: string;
  disbursedTotal?: number;
  feesSummary?: string;
  /** Ficha «Conozca su Cliente» del cliente: llena el formulario imprimible. Sin ella, el formulario sale en blanco. */
  kyc?: KycFormInput | null;
  extras?: Record<string, string | null | undefined>;
}

export interface SaleDeliveryDocumentInput {
  delivered_at: string;
  odometer_km: number;
  received_by: string;
  vehicle_condition: string;
  accessories: string | null;
  keys_count: number;
  documents_delivered: string;
  pending_commitments: string | null;
}

/** Tipo de operación del conduce según la venta: contado o crédito. */
export function saleOperationTypeLabel(saleType: string | null | undefined): string {
  if (saleType === "cash") return "Venta contado";
  if (saleType === "financed") return "Venta crédito";
  return "";
}

/**
 * Variables del conduce de entrega que salen de la venta y de su registro de entrega. Solo se incluyen las que tienen
 * valor: una variable vacía debe seguir pidiéndose como campo manual en vez de quedar fija en blanco.
 */
export function saleDeliveryVariables(
  saleType: string | null | undefined,
  delivery: SaleDeliveryDocumentInput | null | undefined
): Record<string, string> {
  const vars: Record<string, string> = {};
  const operationType = saleOperationTypeLabel(saleType);
  if (operationType) vars.operation_type = operationType;
  // Un registro incompleto (sin kilometraje o sin llaves) no se usa a medias.
  if (!delivery || typeof delivery.odometer_km !== "number" || typeof delivery.keys_count !== "number") return vars;

  const condition = delivery.vehicle_condition.trim();
  const accessories = (delivery.accessories ?? "").trim();
  const pending = (delivery.pending_commitments ?? "").trim();
  vars.delivery_odometer = `${delivery.odometer_km.toLocaleString("es-DO")} km`;
  vars.delivery_keys_count = String(delivery.keys_count);
  vars.delivery_received_by = delivery.received_by.trim();
  vars.delivery_documents = delivery.documents_delivered.trim();
  if (condition) vars.delivery_vehicle_condition = condition;
  if (accessories) vars.delivery_accessories = accessories;
  if (pending) vars.delivery_pending_commitments = pending;
  const notes = [
    condition ? `Estado del vehículo: ${condition}.` : "",
    accessories ? `Accesorios: ${accessories}.` : "",
    `Llaves entregadas: ${delivery.keys_count}.`,
    pending ? `Compromisos pendientes: ${pending}.` : ""
  ].filter(Boolean);
  vars.delivery_notes = notes.join(" ");
  return vars;
}

const MONTHS_ES = [
  "enero", "febrero", "marzo", "abril", "mayo", "junio",
  "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"
];

function fmtMoneyVal(amount: number): string {
  return new Intl.NumberFormat("es-DO", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

function splitDateParts(isoDate: string): { day: string; month: string; year: string } {
  const match = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return { day: "", month: "", year: "" };
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  return { year: match[1]!, month: MONTHS_ES[monthIdx] ?? match[2]!, day: String(Number(match[3])) };
}

function strOrEmpty(val: unknown): string {
  if (val === null || val === undefined) return "";
  return String(val).trim();
}

export const MISSING_VARIABLE_GUIDANCE: Record<string, string> = {
  dealer_legal_name: "Configuración > Empresa (Razón social)",
  dealer_rnc: "Configuración > Empresa (RNC)",
  dealer_address: "Configuración > Empresa (Dirección)",
  dealer_manager_name: "Configuración > Empresa (Representante legal)",
  creditor_legal_name: "Orden de venta / Configuración > Financieras",
  creditor_rnc: "Configuración > Financieras (RNC de la financiera)",
  lender_name: "Orden de venta / Configuración > Financieras",
  customer_document: "Ficha del Cliente (Cédula o RNC)",
  customer_address: "Ficha del Cliente (Dirección)",
  customer_nationality: "Ficha del Cliente (Nacionalidad)",
  customer_civil_status: "Ficha del Cliente (Estado civil)",
  buyer_document: "Ficha del Cliente (Cédula o RNC)",
  buyer_address: "Ficha del Cliente (Dirección)",
  buyer_nationality: "Ficha del Cliente (Nacionalidad)",
  buyer_civil_status: "Ficha del Cliente (Estado civil)",
  grantor_document: "Ficha del Cliente (Cédula o RNC)",
  grantor_address: "Ficha del Cliente (Dirección)",
  grantor_nationality: "Ficha del Cliente (Nacionalidad)",
  grantor_civil_status: "Ficha del Cliente (Estado civil)",
  vehicle_make: "Ficha del Vehículo (Marca)",
  vehicle_model: "Ficha del Vehículo (Modelo)",
  vehicle_year: "Ficha del Vehículo (Año)",
  vehicle_color: "Ficha del Vehículo (Color)",
  vehicle_vin: "Ficha del Vehículo (VIN / Chasis)",
  vehicle_plate: "Ficha del Vehículo (Placa)",
  vehicle_type: "Ficha del Vehículo (Tipo)",
  delivery_date: "Orden de Venta (Fecha de entrega)",
  warranty_days: "Orden de Venta / Configuración > Garantía (Días)",
  warranty_months: "Orden de Venta / Configuración > Garantía (Meses)",
  warranty_mileage: "Orden de Venta / Configuración > Garantía (Kilometraje)",
  warranty_coverage: "Orden de Venta / Configuración > Garantía (Cobertura)",
  default_grace_days: "Orden de Venta (Días de gracia)",
  trade_in_vehicle_plate: "Vehículo recibido (Placa)",
  trade_in_vehicle_type: "Vehículo recibido (Tipo)",
  trade_in_owner_document: "Propietario del vehículo recibido (Documento)"
};

export function buildSaleDocumentVariables(input: BuildSaleDocumentVariablesInput): Record<string, string> {
  const salePrice = Number(input.order.sale_price ?? 0);
  const downPayment = Number(input.order.down_payment ?? 0);
  const financedAmount = Number(input.order.financed_amount ?? 0);
  const dealerFinanced = Number(input.order.dealer_financed_amount ?? 0);
  const bankFinanced = Math.max(0, financedAmount - dealerFinanced);
  const totalAmount = Number(input.order.total || Math.round((salePrice + input.chargeableFeesTotal) * 100) / 100);
  const issueDate = new Date().toISOString().slice(0, 10);
  const saleDateStr = input.order.sale_date ?? "";
  const saleParts = splitDateParts(saleDateStr);
  const issueParts = splitDateParts(issueDate);
  const dealerLegal = input.dealer.legal_name || input.dealer.name;
  const currency = input.order.sale_currency || "DOP";
  const ctx = (input.order.operation_context ?? {}) as Record<string, unknown>;

  const isInternalOnlyFinancing = dealerFinanced > 0 && bankFinanced <= 0;
  const creditorName = isInternalOnlyFinancing
    ? dealerLegal
    : (input.creditor?.name || input.order.financing_institution || "");
  const creditorRnc = isInternalOnlyFinancing
    ? (input.dealer.rnc ?? "")
    : (input.creditor?.rnc ?? "");

  const warrantyDays = strOrEmpty(ctx.warranty_days ?? input.dealer.default_warranty_days);
  const warrantyMonths = strOrEmpty(ctx.warranty_months ?? input.dealer.default_warranty_months);
  const warrantyMileage = strOrEmpty(ctx.warranty_mileage ?? input.dealer.default_warranty_mileage);
  const warrantyCoverage = strOrEmpty(ctx.warranty_coverage ?? input.dealer.default_warranty_coverage);
  const graceDays = strOrEmpty(ctx.default_grace_days);

  const pendingDisbursement = Math.max(0, financedAmount - Number(input.disbursedTotal ?? 0));

  const base: Record<string, string> = {
    order_no: input.order.order_no,
    sale_date: saleDateStr,
    sale_day: saleParts.day,
    sale_month: saleParts.month,
    sale_year: saleParts.year,
    issue_date: issueDate,
    issue_day: issueParts.day,
    issue_month: issueParts.month,
    issue_year: issueParts.year,
    delivery_date: input.order.delivery_date ?? "",
    sale_currency: currency,
    currency,
    loan_currency: currency,
    payment_currency: currency,
    sale_price: fmtMoneyVal(salePrice),
    authorized_additional_fees_total: fmtMoneyVal(input.chargeableFeesTotal),
    total_amount: fmtMoneyVal(totalAmount),
    initial_payment: fmtMoneyVal(downPayment),
    financed_amount: fmtMoneyVal(financedAmount),
    approved_loan_amount: fmtMoneyVal(financedAmount),
    dealer_financed_amount: fmtMoneyVal(dealerFinanced),
    interest_rate: input.order.interest_rate != null ? String(input.order.interest_rate) : "",
    term_months: input.order.term_months != null ? String(input.order.term_months) : "",
    dealer_interest_rate: input.order.dealer_interest_rate != null ? String(input.order.dealer_interest_rate) : "",
    dealer_term_months: input.order.dealer_term_months != null ? String(input.order.dealer_term_months) : "",
    lender_name: creditorName,
    creditor_legal_name: creditorName,
    creditor_rnc: creditorRnc,
    salesperson_name: input.salespersonName ?? "",

    customer_name: input.customer.full_name,
    customer_document: input.customer.document ?? "",
    customer_nationality: input.customer.nationality ?? "",
    customer_civil_status: input.customer.civil_status ?? "",
    customer_address: input.customer.address ?? "",
    customer_phone: input.customer.phone ?? "",
    customer_email: input.customer.email ?? "",
    buyer_name: input.customer.full_name,
    buyer_document: input.customer.document ?? "",
    buyer_address: input.customer.address ?? "",
    buyer_nationality: input.customer.nationality ?? "",
    buyer_civil_status: input.customer.civil_status ?? "",
    grantor_name: input.customer.full_name,
    grantor_document: input.customer.document ?? "",
    grantor_address: input.customer.address ?? "",
    grantor_nationality: input.customer.nationality ?? "",
    grantor_civil_status: input.customer.civil_status ?? "",

    seller_name: dealerLegal,
    seller_document: input.dealer.rnc ?? "",
    seller_address: input.dealer.address ?? "",
    dealer_legal_name: dealerLegal,
    dealer_rnc: input.dealer.rnc ?? "",
    dealer_address: input.dealer.address ?? "",
    dealer_phone: input.dealer.phone ?? "",
    dealer_email: input.dealer.email ?? "",
    dealer_manager_name: input.dealer.legal_representative ?? "",
    prepared_by: input.salespersonName ?? "",

    vehicle_make: input.vehicle?.make ?? "",
    vehicle_model: input.vehicle?.model ?? "",
    vehicle_year: input.vehicle?.year ? String(input.vehicle.year) : "",
    vehicle_type: input.vehicle?.vehicle_type ?? "",
    vehicle_color: input.vehicle?.color ?? "",
    vehicle_vin: input.vehicle?.vin ?? "",
    vehicle_plate: input.vehicle?.plate ?? "",
    vehicle_stock_no: input.vehicle?.stock_no ?? "",
    vehicle_mileage: input.vehicle?.mileage != null ? input.vehicle.mileage.toLocaleString("es-DO") : "",

    settlement_summary: `Precio ${currency} ${fmtMoneyVal(salePrice)} + cargos ${currency} ${fmtMoneyVal(input.chargeableFeesTotal)} = Total ${currency} ${fmtMoneyVal(totalAmount)}. ${input.feesSummary ?? ""}`.trim(),
    verified_payments_summary: input.paymentsSummary || "Sin pagos verificados registrados.",
    pending_disbursements_summary: pendingDisbursement > 0
      ? `Financiado pendiente de desembolso: ${currency} ${fmtMoneyVal(pendingDisbursement)}.`
      : "Sin desembolsos pendientes.",
    closing_conditions: input.order.notes ?? "Operación conforme al cuadre aprobado en el ERP.",

    warranty_days: warrantyDays,
    warranty_months: warrantyMonths,
    warranty_mileage: warrantyMileage ? Number(warrantyMileage).toLocaleString("es-DO") : "",
    warranty_coverage: warrantyCoverage,
    default_grace_days: graceDays,
    overdue_balance: fmtMoneyVal(pendingDisbursement)
  };

  if (input.tradeIn) {
    base.trade_in_vehicle_make = input.tradeIn.vehicleMake ?? "";
    base.trade_in_vehicle_model = input.tradeIn.vehicleModel ?? "";
    base.trade_in_vehicle_year = input.tradeIn.vehicleYear ? String(input.tradeIn.vehicleYear) : "";
    base.trade_in_vehicle_vin = input.tradeIn.vehicleVin ?? "";
    base.trade_in_vehicle_plate = input.tradeIn.vehiclePlate ?? "";
    base.trade_in_vehicle_color = input.tradeIn.vehicleColor ?? "";
    base.trade_in_vehicle_type = input.tradeIn.vehicleType ?? "";
    base.trade_in_vehicle_mileage = input.tradeIn.vehicleMileage != null ? input.tradeIn.vehicleMileage.toLocaleString("es-DO") : "";
    base.trade_in_owner_name = input.tradeIn.ownerName ?? "";
    base.trade_in_owner_document = input.tradeIn.ownerDocument ?? "";
    base.trade_in_owner_address = input.tradeIn.ownerAddress ?? "";
    base.trade_in_buyer_name = dealerLegal;
    base.trade_in_buyer_document = input.dealer.rnc ?? "";
    base.trade_in_buyer_address = input.dealer.address ?? "";
    const agreed = Number(input.tradeIn.agreedValue ?? 0);
    const tiCurr = input.tradeIn.currency ?? currency;
    base.trade_in_currency = tiCurr;
    base.trade_in_agreed_value = fmtMoneyVal(agreed);
    base.trade_in_settlement_summary = `${base.trade_in_vehicle_make} ${base.trade_in_vehicle_model} (${base.trade_in_vehicle_vin}) recibido por ${tiCurr} ${base.trade_in_agreed_value}.`;
  } else {
    base.trade_in_settlement_summary = "No aplica vehículo recibido en parte de pago.";
  }

  for (const [k, v] of Object.entries(saleDeliveryVariables(input.order.sale_type, input.delivery))) {
    if (!Object.prototype.hasOwnProperty.call(base, k)) base[k] = v;
  }

  // Siempre con valor (dato o línea en blanco): el formulario KYC no debe pedir campos manuales ni bloquear la emisión.
  for (const [k, v] of Object.entries(buildKycFormVariables(input.kyc))) {
    if (!Object.prototype.hasOwnProperty.call(base, k)) base[k] = v;
  }

  if (input.extras) {
    for (const [k, v] of Object.entries(input.extras)) {
      if (typeof v === "string" && v.trim() !== "" && !Object.prototype.hasOwnProperty.call(base, k)) {
        base[k] = v.trim();
      }
    }
  }

  return base;
}

export function buildFingerprintDataFromVariables(
  vars: Record<string, string>,
  extras?: Record<string, string>
): DocumentFingerprintData {
  return {
    parties: {
      customer_name: vars.customer_name,
      customer_document: vars.customer_document,
      customer_address: vars.customer_address,
      customer_nationality: vars.customer_nationality,
      customer_civil_status: vars.customer_civil_status,
      dealer_legal_name: vars.dealer_legal_name,
      dealer_rnc: vars.dealer_rnc,
      dealer_manager_name: vars.dealer_manager_name
    },
    vehicle: {
      vehicle_make: vars.vehicle_make,
      vehicle_model: vars.vehicle_model,
      vehicle_year: vars.vehicle_year,
      vehicle_type: vars.vehicle_type,
      vehicle_color: vars.vehicle_color,
      vehicle_vin: vars.vehicle_vin,
      vehicle_plate: vars.vehicle_plate,
      vehicle_mileage: vars.vehicle_mileage
    },
    pricing: {
      sale_currency: vars.sale_currency,
      sale_price: vars.sale_price,
      authorized_additional_fees_total: vars.authorized_additional_fees_total,
      total_amount: vars.total_amount,
      initial_payment: vars.initial_payment,
      settlement_summary: vars.settlement_summary
    },
    financing: {
      financed_amount: vars.financed_amount,
      dealer_financed_amount: vars.dealer_financed_amount,
      creditor_legal_name: vars.creditor_legal_name,
      creditor_rnc: vars.creditor_rnc,
      interest_rate: vars.interest_rate,
      term_months: vars.term_months,
      dealer_interest_rate: vars.dealer_interest_rate,
      dealer_term_months: vars.dealer_term_months
    },
    warranty: {
      warranty_days: vars.warranty_days,
      warranty_months: vars.warranty_months,
      warranty_mileage: vars.warranty_mileage,
      warranty_coverage: vars.warranty_coverage
    },
    tradeIn: {
      trade_in_vehicle_vin: vars.trade_in_vehicle_vin,
      trade_in_vehicle_plate: vars.trade_in_vehicle_plate,
      trade_in_owner_name: vars.trade_in_owner_name,
      trade_in_owner_document: vars.trade_in_owner_document,
      trade_in_agreed_value: vars.trade_in_agreed_value,
      trade_in_currency: vars.trade_in_currency
    },
    dates: {
      sale_date: vars.sale_date,
      delivery_date: vars.delivery_date
    },
    manualExtras: extras ?? {}
  };
}

export interface StructuredFingerprintFee {
  concept: string;
  mode: string;
  currency: string;
  amount: number;
}

export interface StructuredFingerprintPayment {
  id: string;
  date: string;
  currency: string;
  method: string;
  amount: number;
  note?: string | null;
  record_status: string;
}

export interface StructuredFingerprintInput {
  order: {
    customer_id?: string | null;
    vehicle_id?: string | null;
    sale_currency: string;
    sale_type: string;
    sale_price: number | string;
    down_payment: number | string;
    financed_amount: number | string;
    dealer_financed_amount?: number | string | null;
    total: number | string;
    interest_rate?: number | string | null;
    term_months?: number | null;
    dealer_interest_rate?: number | string | null;
    dealer_term_months?: number | null;
    sale_date?: string | null;
    delivery_date?: string | null;
    operation_context?: Record<string, unknown> | null;
  };
  chargeableFeesTotal: number;
  fees?: StructuredFingerprintFee[];
  payments?: StructuredFingerprintPayment[];
  dealer: {
    legal_name?: string | null;
    name: string;
    legal_representative?: string | null;
    rnc?: string | null;
    address?: string | null;
    default_warranty_days?: number | null;
    default_warranty_months?: number | null;
    default_warranty_mileage?: number | null;
    default_warranty_coverage?: string | null;
  };
  creditor?: {
    name?: string | null;
    rnc?: string | null;
  } | null;
  customer: {
    full_name: string;
    document?: string;
    nationality?: string | null;
    civil_status?: string | null;
    address?: string | null;
  };
  vehicle: {
    make: string;
    model: string;
    year?: number | null;
    vehicle_type?: string | null;
    color?: string | null;
    vin: string;
    plate?: string | null;
    mileage?: number | null;
  } | null;
  tradeIn?: {
    vehicleVin?: string;
    vehiclePlate?: string | null;
    ownerName?: string;
    ownerDocument?: string;
    agreedValue?: number;
    currency?: string;
    settlementMode?: string | null;
    hasPendingLoan?: boolean;
    pendingLoanAmount?: number;
  } | null;
  extras?: Record<string, string | null | undefined>;
}

function normNum(val: number | string | null | undefined, decimals = 2): string {
  if (val === null || val === undefined || val === "") return "";
  const n = Number(val);
  return Number.isFinite(n) ? n.toFixed(decimals) : "";
}

function normInt(val: number | string | null | undefined): string {
  if (val === null || val === undefined || val === "") return "";
  const n = Number(val);
  return Number.isFinite(n) ? String(Math.trunc(n)) : "";
}

function normStr(val: unknown): string {
  return typeof val === "string" ? val.trim() : val == null ? "" : String(val).trim();
}

export function buildStructuredFingerprintData(input: StructuredFingerprintInput): DocumentFingerprintData {
  const ctx = (input.order.operation_context ?? {}) as Record<string, unknown>;
  const salePrice = Number(input.order.sale_price ?? 0);
  const totalAmount = Number(input.order.total || Math.round((salePrice + input.chargeableFeesTotal) * 100) / 100);

  const normalizedFees = (input.fees ?? [])
    .map((f) => ({
      concept: normStr(f.concept),
      mode: normStr(f.mode),
      currency: normStr(f.currency),
      amount: normNum(f.amount)
    }))
    .sort((a, b) =>
      `${a.concept}|${a.mode}|${a.currency}|${a.amount}`.localeCompare(`${b.concept}|${b.mode}|${b.currency}|${b.amount}`)
    );

  const normalizedPayments = (input.payments ?? [])
    .filter((p) => p.record_status === "active")
    .map((p) => ({
      id: normStr(p.id),
      date: normStr(p.date),
      currency: normStr(p.currency),
      method: normStr(p.method),
      amount: normNum(p.amount),
      note: normStr(p.note),
      record_status: normStr(p.record_status)
    }))
    .sort((a, b) =>
      `${a.date}|${a.currency}|${a.method}|${a.amount}|${a.note}|${a.id}`.localeCompare(
        `${b.date}|${b.currency}|${b.method}|${b.amount}|${b.note}|${b.id}`
      )
    );

  const manualExtras: Record<string, string> = {};
  if (input.extras) {
    for (const [k, v] of Object.entries(input.extras)) {
      const s = normStr(v);
      if (s !== "") manualExtras[k] = s;
    }
  }

  return {
    parties: {
      customer_id: normStr(input.order.customer_id),
      customer_name: normStr(input.customer.full_name),
      customer_document: normStr(input.customer.document),
      customer_address: normStr(input.customer.address),
      customer_nationality: normStr(input.customer.nationality),
      customer_civil_status: normStr(input.customer.civil_status),
      dealer_legal_name: normStr(input.dealer.legal_name || input.dealer.name),
      dealer_rnc: normStr(input.dealer.rnc),
      dealer_manager_name: normStr(input.dealer.legal_representative)
    },
    vehicle: {
      vehicle_id: normStr(input.order.vehicle_id),
      vehicle_make: normStr(input.vehicle?.make),
      vehicle_model: normStr(input.vehicle?.model),
      vehicle_year: normInt(input.vehicle?.year),
      vehicle_type: normStr(input.vehicle?.vehicle_type),
      vehicle_color: normStr(input.vehicle?.color),
      vehicle_vin: normStr(input.vehicle?.vin),
      vehicle_plate: normStr(input.vehicle?.plate),
      vehicle_mileage: normInt(input.vehicle?.mileage)
    },
    pricing: {
      sale_currency: normStr(input.order.sale_currency),
      sale_type: normStr(input.order.sale_type),
      sale_price: normNum(salePrice),
      down_payment: normNum(input.order.down_payment),
      chargeable_fees_total: normNum(input.chargeableFeesTotal),
      total_amount: normNum(totalAmount),
      has_discount: Boolean(ctx.has_discount),
      fees: normalizedFees
    },
    financing: {
      financed_amount: normNum(input.order.financed_amount),
      dealer_financed_amount: normNum(input.order.dealer_financed_amount ?? 0),
      creditor_legal_name: normStr(input.creditor?.name),
      creditor_rnc: normStr(input.creditor?.rnc),
      interest_rate: normNum(input.order.interest_rate),
      term_months: normInt(input.order.term_months),
      dealer_interest_rate: normNum(input.order.dealer_interest_rate),
      dealer_term_months: normInt(input.order.dealer_term_months)
    },
    warranty: {
      warranty_days: normInt((ctx.warranty_days as number | string | undefined) ?? input.dealer.default_warranty_days),
      warranty_months: normInt((ctx.warranty_months as number | string | undefined) ?? input.dealer.default_warranty_months),
      warranty_mileage: normInt((ctx.warranty_mileage as number | string | undefined) ?? input.dealer.default_warranty_mileage),
      warranty_coverage: normStr((ctx.warranty_coverage as string | undefined) ?? input.dealer.default_warranty_coverage),
      default_grace_days: normInt(ctx.default_grace_days as number | string | undefined)
    },
    tradeIn: input.tradeIn
      ? {
          trade_in_vehicle_vin: normStr(input.tradeIn.vehicleVin),
          trade_in_vehicle_plate: normStr(input.tradeIn.vehiclePlate),
          trade_in_owner_name: normStr(input.tradeIn.ownerName),
          trade_in_owner_document: normStr(input.tradeIn.ownerDocument),
          trade_in_agreed_value: normNum(input.tradeIn.agreedValue),
          trade_in_currency: normStr(input.tradeIn.currency),
          trade_in_settlement_mode: normStr(input.tradeIn.settlementMode),
          trade_in_has_pending_loan: Boolean(input.tradeIn.hasPendingLoan),
          trade_in_pending_loan_amount: normNum(input.tradeIn.pendingLoanAmount)
        }
      : {},
    payments: normalizedPayments,
    dates: {
      sale_date: normStr(input.order.sale_date),
      delivery_date: normStr(input.order.delivery_date)
    },
    manualExtras
  };
}

export function extractSavedManualFields(snapshot: Record<string, unknown> | null | undefined): Record<string, string> {
  if (!snapshot) return {};
  const raw = snapshot._manual_fields;
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof v === "string" && v.trim() !== "") out[k] = v.trim();
  }
  return out;
}

export function isArtifactSnapshotStaleWithManualFields(
  docCode: string,
  snapshot: Record<string, unknown> | null | undefined,
  knownVariables: Record<string, string>,
  structuredFingerprintData?: DocumentFingerprintData
): boolean {
  if (!snapshot) return false;
  const savedDocFp = snapshot._doc_fingerprint;
  if (typeof savedDocFp !== "string" || savedDocFp.length === 0) return false;
  const savedManualFields = extractSavedManualFields(snapshot);

  if (snapshot._fingerprint_version === 2 && structuredFingerprintData) {
    return (
      savedDocFp !==
      computeDocumentFingerprint(docCode, {
        ...structuredFingerprintData,
        manualExtras: savedManualFields
      })
    );
  }

  const fpData = buildFingerprintDataFromVariables(knownVariables, savedManualFields);
  return savedDocFp !== computeDocumentFingerprint(docCode, fpData);
}

export function findMissingTemplateVariables(
  markdownOrVars: string | string[],
  values: Record<string, string>
): string[] {
  const keys = Array.isArray(markdownOrVars) ? markdownOrVars : extractTemplateVariables(markdownOrVars);
  return keys.filter((key) => {
    const val = values[key];
    return val === undefined || val === null || val.trim() === "";
  });
}

export function formatMissingVariablesGuidance(missingKeys: string[]): string[] {
  return missingKeys.map((key) => {
    const hint = MISSING_VARIABLE_GUIDANCE[key];
    return hint ? `${key} (completar en ${hint})` : key;
  });
}

export function interpolateTemplateContent(markdown: string, values: Record<string, string>): string {
  return markdown.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = values[key];
    if (val === undefined || val === null || val.trim() === "") {
      return `{{${key}}}`;
    }
    return val;
  });
}
