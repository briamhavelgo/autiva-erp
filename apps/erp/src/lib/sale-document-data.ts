import { extractTemplateVariables } from "./document-template-studio-shared";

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
  };
  chargeableFeesTotal: number;
  dealer: {
    name: string;
    legal_name?: string | null;
    rnc?: string | null;
    address?: string | null;
    phone?: string | null;
    email?: string | null;
  };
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
  feesSummary?: string;
  extras?: Record<string, string | null | undefined>;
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

export function buildSaleDocumentVariables(input: BuildSaleDocumentVariablesInput): Record<string, string> {
  const salePrice = Number(input.order.sale_price ?? 0);
  const downPayment = Number(input.order.down_payment ?? 0);
  const financedAmount = Number(input.order.financed_amount ?? 0);
  const dealerFinanced = Number(input.order.dealer_financed_amount ?? 0);
  const totalAmount = Number(input.order.total || Math.round((salePrice + input.chargeableFeesTotal) * 100) / 100);
  const issueDate = new Date().toISOString().slice(0, 10);
  const saleDateStr = input.order.sale_date ?? issueDate;
  const saleParts = splitDateParts(saleDateStr);
  const issueParts = splitDateParts(issueDate);
  const dealerLegal = input.dealer.legal_name || input.dealer.name;
  const currency = input.order.sale_currency || "DOP";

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
    delivery_date: input.order.delivery_date ?? issueDate,
    sale_currency: currency,
    currency,
    sale_price: fmtMoneyVal(salePrice),
    authorized_additional_fees_total: fmtMoneyVal(input.chargeableFeesTotal),
    total_amount: fmtMoneyVal(totalAmount),
    initial_payment: fmtMoneyVal(downPayment),
    financed_amount: fmtMoneyVal(financedAmount),
    dealer_financed_amount: fmtMoneyVal(dealerFinanced),
    lender_name: input.order.financing_institution ?? dealerLegal,
    creditor_legal_name: input.order.financing_institution ?? dealerLegal,
    creditor_rnc: input.dealer.rnc ?? "",
    salesperson_name: input.salespersonName ?? "",

    customer_name: input.customer.full_name,
    customer_document: input.customer.document ?? "",
    customer_nationality: input.customer.nationality ?? "Dominicana",
    customer_civil_status: input.customer.civil_status ?? "",
    customer_address: input.customer.address ?? "",
    customer_phone: input.customer.phone ?? "",
    customer_email: input.customer.email ?? "",
    buyer_name: input.customer.full_name,
    buyer_document: input.customer.document ?? "",
    buyer_address: input.customer.address ?? "",
    buyer_nationality: input.customer.nationality ?? "Dominicana",
    buyer_civil_status: input.customer.civil_status ?? "",
    grantor_name: input.customer.full_name,
    grantor_document: input.customer.document ?? "",
    grantor_address: input.customer.address ?? "",
    grantor_nationality: input.customer.nationality ?? "Dominicana",
    grantor_civil_status: input.customer.civil_status ?? "",

    seller_name: dealerLegal,
    seller_document: input.dealer.rnc ?? "",
    seller_address: input.dealer.address ?? "",
    dealer_legal_name: dealerLegal,
    dealer_rnc: input.dealer.rnc ?? "",
    dealer_address: input.dealer.address ?? "",
    dealer_phone: input.dealer.phone ?? "",
    dealer_email: input.dealer.email ?? "",
    dealer_manager_name: input.salespersonName ?? input.dealer.name,
    prepared_by: input.salespersonName ?? input.dealer.name,

    vehicle_make: input.vehicle?.make ?? "",
    vehicle_model: input.vehicle?.model ?? "",
    vehicle_year: input.vehicle?.year ? String(input.vehicle.year) : "",
    vehicle_type: input.vehicle?.vehicle_type ?? "Automóvil",
    vehicle_color: input.vehicle?.color ?? "",
    vehicle_vin: input.vehicle?.vin ?? "",
    vehicle_plate: input.vehicle?.plate ?? "En trámite",
    vehicle_stock_no: input.vehicle?.stock_no ?? "",
    vehicle_mileage: input.vehicle?.mileage != null ? input.vehicle.mileage.toLocaleString("es-DO") : "0",

    settlement_summary: `Precio ${currency} ${fmtMoneyVal(salePrice)} + cargos ${currency} ${fmtMoneyVal(input.chargeableFeesTotal)} = Total ${currency} ${fmtMoneyVal(totalAmount)}. ${input.feesSummary ?? ""}`.trim(),
    verified_payments_summary: input.paymentsSummary || `Inicial registrado: ${currency} ${fmtMoneyVal(downPayment)}.`,
    pending_disbursements_summary: financedAmount > 0 ? `Financiado pendiente de desembolso/cuotas: ${currency} ${fmtMoneyVal(financedAmount)}.` : "Sin desembolsos pendientes.",
    closing_conditions: input.order.notes ?? "Operación conforme al cuadre aprobado en el ERP.",

    warranty_days: "90",
    warranty_months: "3",
    warranty_mileage: "8,000",
    warranty_coverage: "Motor y transmisión",
    default_grace_days: "30",
    overdue_balance: fmtMoneyVal(financedAmount)
  };

  if (input.tradeIn) {
    base.trade_in_vehicle_make = input.tradeIn.vehicleMake ?? "";
    base.trade_in_vehicle_model = input.tradeIn.vehicleModel ?? "";
    base.trade_in_vehicle_year = input.tradeIn.vehicleYear ? String(input.tradeIn.vehicleYear) : "";
    base.trade_in_vehicle_vin = input.tradeIn.vehicleVin ?? "";
    base.trade_in_vehicle_plate = input.tradeIn.vehiclePlate ?? "En trámite";
    base.trade_in_vehicle_color = input.tradeIn.vehicleColor ?? "";
    base.trade_in_vehicle_type = input.tradeIn.vehicleType ?? "Automóvil";
    base.trade_in_vehicle_mileage = input.tradeIn.vehicleMileage != null ? input.tradeIn.vehicleMileage.toLocaleString("es-DO") : "0";
    base.trade_in_owner_name = input.tradeIn.ownerName ?? input.customer.full_name;
    base.trade_in_owner_document = input.tradeIn.ownerDocument ?? input.customer.document ?? "";
    base.trade_in_owner_address = input.tradeIn.ownerAddress ?? input.customer.address ?? "";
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

  if (input.extras) {
    for (const [k, v] of Object.entries(input.extras)) {
      if (typeof v === "string" && v.trim() !== "") {
        base[k] = v.trim();
      }
    }
  }

  return base;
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

export function interpolateTemplateContent(markdown: string, values: Record<string, string>): string {
  return markdown.replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (_, key: string) => {
    const val = values[key];
    if (val === undefined || val === null || val.trim() === "") {
      return `{{${key}}}`;
    }
    return val;
  });
}
