import type { SaleFeeOriginClass } from "./sale-fee-policy-draft";

type HandoffInput = {
  dealerId: string;
  leadId: string;
  quoteId: string;
  today: string;
  lead: { id: string; dealer_id: string; archived_at: string | null } | null;
  quote: {
    id: string;
    dealer_id: string;
    lead_id: string;
    vehicle_id: string;
    price: number;
    currency: string;
    valid_until: string;
    status: string;
  } | null;
  submitted?: { vehicleId: string; listPrice: number | undefined; currency: string };
  vehicle: {
    id: string;
    dealer_id: string;
    status: string;
    list_price: number | null;
    list_currency: string;
  } | null;
};

type HandoffResult =
  | { ok: true; vehicleId: string; listPrice: number; currency: "DOP" | "USD" }
  | { ok: false; error: string };

export function validateLeadQuoteHandoff(_input: HandoffInput): HandoffResult {
  const { dealerId, leadId, quoteId, today, lead, quote, submitted, vehicle } = _input;
  if (!lead || lead.id !== leadId || lead.dealer_id !== dealerId || lead.archived_at) {
    return { ok: false, error: "El prospecto no está activo en este concesionario." };
  }
  if (quote && quote.id === quoteId && quote.dealer_id === dealerId && quote.lead_id === leadId) {
    if (quote.status === "converted") return { ok: false, error: "La cotización ya se convirtió en una venta." };
    if (quote.status === "expired") return { ok: false, error: "La cotización está vencida; crea una cotización nueva." };
  }
  if (!quote || quote.id !== quoteId || quote.dealer_id !== dealerId || quote.lead_id !== leadId
    || quote.status !== "accepted" || quote.valid_until < today) {
    return { ok: false, error: "La cotización no está aceptada, vigente o vinculada al prospecto." };
  }
  if (!vehicle || vehicle.id !== quote.vehicle_id || vehicle.dealer_id !== dealerId
    || (vehicle.status !== "available" && vehicle.status !== "consigned")) {
    return { ok: false, error: "El vehículo de la cotización ya no está disponible." };
  }

  const quotePrice = Number(quote.price);
  const listPrice = Number(vehicle.list_price);
  if (!Number.isFinite(quotePrice) || quotePrice <= 0 || !Number.isFinite(listPrice) || listPrice <= 0
    || Math.round(quotePrice * 100) !== Math.round(listPrice * 100)
    || quote.currency !== vehicle.list_currency
    || (quote.currency !== "DOP" && quote.currency !== "USD")) {
    return { ok: false, error: "El precio vigente cambió desde la cotización; crea una cotización actualizada." };
  }
  if (submitted && (submitted.vehicleId !== vehicle.id
    || !Number.isFinite(submitted.listPrice)
    || Math.round((submitted.listPrice ?? 0) * 100) !== Math.round(quotePrice * 100)
    || submitted.currency !== quote.currency)) {
    return { ok: false, error: "El vehículo o el precio enviado no coincide con la cotización aceptada." };
  }

  return { ok: true, vehicleId: vehicle.id, listPrice, currency: quote.currency };
}

/** Tipo de venta con que abre el formulario del ERP según la forma de pago de la cotización. */
export function saleTypeFromQuotePaymentForm(paymentForm: string | null | undefined): "cash" | "financed" {
  return paymentForm === "cash" ? "cash" : "financed";
}

/** Enlace a la pantalla del prospecto en el CRM, donde viven sus cotizaciones. */
export function buildCrmLeadHref(crmUrl: string, leadId: string): string {
  return new URL(`/leads/${encodeURIComponent(leadId)}`, crmUrl).toString();
}

export function salePriceFromListPrice(
  listPrice: number,
  source: string,
  totalTaxes: number,
  policyOrigin?: SaleFeeOriginClass
): number {
  return policyOrigin === "local" || policyOrigin === "dealer_purchase" || (!policyOrigin && source === "dealer_purchase")
    ? listPrice
    : Math.max(0, Math.round((listPrice - totalTaxes) * 100) / 100);
}

export function vehiclePriceBreakdown(salePrice: number): { subtotal: number; itbis: number } {
  const subtotal = Math.round((salePrice / 1.18) * 100) / 100;
  return { subtotal, itbis: Math.round((subtotal * 0.18) * 100) / 100 };
}
